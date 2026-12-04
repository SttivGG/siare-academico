[CmdletBinding()]
param(
    [string]$InstallationRoot = (Split-Path -Parent $PSScriptRoot),
    [switch]$VerifyOnly
)

. (Join-Path $PSScriptRoot 'Common.ps1') -InstallationRoot $InstallationRoot
if (!$script:SiareKidsServices.Count) { throw 'El manifiesto activo no incluye Kids.' }

function Assert-KidsPrivatePath([string]$Path) {
    $item = Get-Item -Force -LiteralPath $Path -ErrorAction SilentlyContinue
    if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'La configuracion privada de Kids contiene un enlace.'
    }
}

function Write-KidsFile([string]$Path, [string]$Value) {
    $temporary = Join-Path (Split-Path -Parent $Path) ('.' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        $stream = [IO.File]::Open($temporary, 'CreateNew', 'Write', 'None')
        try {
            $bytes = [Text.Encoding]::ASCII.GetBytes($Value)
            try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) }
            finally { [Array]::Clear($bytes, 0, $bytes.Length) }
        } finally { $stream.Dispose() }
        [IO.File]::Move($temporary, $Path)
    } finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    }
}

$json = @(Invoke-SiareCompose config --format json)
$model = ConvertFrom-Json -InputObject ($json -join [Environment]::NewLine)
[void](Get-SiareKidsPort $model)
$mongo = $model.services.'kids-mongo'
if ($mongo.PSObject.Properties['ports'] -or @($mongo.networks.PSObject.Properties).Count -ne 1 -or
    !$mongo.networks.PSObject.Properties['kids-data'] -or !$model.networks.'kids-data'.internal) {
    throw 'MongoDB Kids debe usar solo la red interna kids-data, sin publicar puertos.'
}
$secretMounts = @{
    frontend = @('kids-partition-key')
    'kids-mongo' = @('kids-mongo-root', 'kids-mongo-password')
    'kids-game' = @('kids-jwt', 'kids-mongo-password')
}
foreach ($service in $secretMounts.Keys) {
    foreach ($name in $secretMounts[$service]) {
        $mount = @($model.services.$service.secrets | Where-Object {
            $_.source -ceq $name -and $_.target -cin @($name, "/run/secrets/$name")
        })
        if ($mount.Count -ne 1) { throw "El Compose efectivo no monta $name en $service." }
    }
}
$volumeTargets = @{ 'kids-mongo-data' = '/data/db'; 'kids-mongo-config' = '/data/configdb' }
$paths = [ordered]@{}
foreach ($name in @('kids-partition-key', 'kids-jwt', 'kids-mongo-root', 'kids-mongo-password')) {
    $paths[$name] = [IO.Path]::GetFullPath($model.secrets.$name.file)
}
$directories = @($paths.Values | ForEach-Object { Split-Path -Parent $_ } | Sort-Object -Unique)
if ($directories.Count -ne 1) { throw 'Los cuatro archivos de Kids deben compartir KIDS_SECRET_DIR.' }
$directory = $directories[0]
$state = Join-Path $script:SiareRoot '.local/h8-a-kids'
$identity = Join-Path $state 'identity.json'
$ready = Join-Path $state 'storage.ready'
$lockPath = Join-Path $state 'provision.lock'
foreach ($path in @((Split-Path -Parent $state), $state, $identity, $ready, $lockPath)) { Assert-KidsPrivatePath $path }
for ($path = $directory; $path; $path = Split-Path -Parent $path) { Assert-KidsPrivatePath $path }
foreach ($path in $paths.Values) { Assert-KidsPrivatePath $path }
if ($paths.Values | Where-Object { $_ -in @($identity, $ready, $lockPath) }) { throw 'Ruta de secreto Kids reservada.' }

if (!$VerifyOnly) {
    New-Item -ItemType Directory -Path $state -Force | Out-Null
    try { $lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { throw 'Otro proceso esta inicializando Kids.' }
}
try {
    $volumes = @(& docker volume ls --format '{{.Name}}')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron inventariar los volumenes de Kids.' }
    $existingVolumes = 0
    foreach ($name in $volumeTargets.Keys) {
        $expected = "${script:SiareProject}_$name"
        $mounts = @($model.services.'kids-mongo'.volumes | Where-Object { $_.target -ceq $volumeTargets[$name] })
        if ($model.volumes.$name.name -cne $expected -or $mounts.Count -ne 1 -or
            $mounts[0].type -cne 'volume' -or $mounts[0].source -cne $name) {
            throw 'El Compose efectivo cambia la ubicacion persistente de Kids.'
        }
        if ($volumes -contains $expected) { Assert-SiareVolume $expected; $existingVolumes++ }
    }
    $kidsContainers = @(Invoke-SiareCompose ps --all --quiet kids-mongo)
    $hasIdentity = Test-Path -LiteralPath $identity
    if ($existingVolumes -ne 2 -and ($VerifyOnly -or $kidsContainers.Count -or (Test-Path -LiteralPath $ready) -or
            ($existingVolumes -eq 1 -and !$hasIdentity))) {
        throw 'Falta un volumen persistente de Kids. Recupera ambos volumenes originales.'
    }
    $reuseOnly = $VerifyOnly -or $hasIdentity -or $existingVolumes -gt 0
    foreach ($service in $secretMounts.Keys) {
        $ids = @(Invoke-SiareCompose ps --all --quiet $service)
        if (!$ids.Count) { continue }
        $mountJson = & docker inspect --format '{{json .Mounts}}' $ids[0]
        if ($LASTEXITCODE -ne 0 -or $ids.Count -ne 1) { throw "No se pudieron verificar los montajes de $service." }
        $mounts = ConvertFrom-Json -InputObject $mountJson
        foreach ($name in $secretMounts[$service]) {
            $current = @($mounts | Where-Object { $_.Destination -ceq "/run/secrets/$name" })
            if ($service -eq 'frontend' -and !$current.Count -and !$VerifyOnly) { continue }
            $reuseOnly = $true
            if ($current.Count -ne 1 -or $current[0].RW -or
                (Convert-SiareBindPath $current[0].Source) -ine (Convert-SiareBindPath $paths[$name])) {
                throw "El montaje de $name difiere de la instalacion existente."
            }
        }
        if ($service -eq 'kids-mongo') {
            foreach ($name in $volumeTargets.Keys) {
                $current = @($mounts | Where-Object { $_.Destination -ceq $volumeTargets[$name] })
                if ($current.Count -ne 1 -or $current[0].Name -cne "${script:SiareProject}_$name") {
                    throw 'Kids MongoDB no usa los volumenes esperados.'
                }
            }
        }
    }
    $needsSecrets = !$reuseOnly -and @($paths.Values | Where-Object { !(Test-Path -LiteralPath $_) }).Count
    if ($needsSecrets) {
        if (!(Test-Path -LiteralPath $directory)) {
            New-Item -ItemType Directory -Path $directory -Force | Out-Null
        }
        if ([Environment]::OSVersion.Platform -eq 'Win32NT') {
            $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
            if (!(Get-ChildItem -LiteralPath $directory -Force | Select-Object -First 1)) {
                $acl = [Security.AccessControl.DirectorySecurity]::new()
                $acl.SetAccessRuleProtection($true, $false)
                $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
                Set-Acl -LiteralPath $directory -AclObject $acl
            }
            $acl = Get-Acl -LiteralPath $directory
            if (!$acl.AreAccessRulesProtected -or @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) |
                    Where-Object { $_.IdentityReference -ne $sid -and $_.AccessControlType -eq 'Allow' }).Count) {
                throw 'Restringe KIDS_SECRET_DIR a esta cuenta antes de generar credenciales.'
            }
        } else {
            & chmod 700 -- $directory
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo limitar el acceso a los secretos de Kids.' }
        }
    }
    $fingerprints = [ordered]@{}
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($name in $paths.Keys) {
        $path = $paths[$name]
        $rootPrefix = $script:SiareRoot.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
        if ($path.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase) -and
            (Test-Path -LiteralPath (Join-Path $script:SiareRoot '.git'))) {
            & git -C $script:SiareRoot check-ignore --quiet -- $path 2>$null
            if ($LASTEXITCODE -ne 0) { throw 'Git debe ignorar cada archivo privado de Kids.' }
        }
        if (!(Test-Path -LiteralPath $path)) {
            if ($reuseOnly) { throw "Falta $name. Restaura el secreto original de Kids." }
            $bytes = [byte[]]::new(32)
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try {
                $rng.GetBytes($bytes)
                Write-KidsFile $path ([BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())
            } finally { $rng.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
        }
        if ([IO.File]::ReadAllText($path) -cnotmatch '\A[a-f0-9]{64}\z') { throw "Secreto Kids invalido: $name." }
        $fingerprints[$name] = (Get-FileHash -LiteralPath $path).Hash
        if (!$seen.Add($fingerprints[$name])) { throw 'Los cuatro secretos de Kids deben ser independientes.' }
    }
    $record = [ordered]@{ instance = $script:SiareInstance; secrets = $fingerprints } | ConvertTo-Json -Compress
    if ($hasIdentity) {
        if ([IO.File]::ReadAllText($identity) -cne $record) { throw 'La identidad de Kids cambio. Recupera sus secretos originales.' }
    } elseif (!$VerifyOnly) {
        Write-KidsFile $identity $record
    }
    if (!$VerifyOnly -and $existingVolumes -eq 2 -and !(Test-Path -LiteralPath $ready)) {
        Write-KidsFile $ready 'ready'
    }
    Write-Host 'OK secretos y almacenamiento de SIARE Kids.'
} finally { if (!$VerifyOnly) { $lock.Dispose() } }
