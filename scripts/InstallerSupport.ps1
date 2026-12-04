# Shared Windows installer and provider controls.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$script:InstallRoot = Split-Path -Parent $PSScriptRoot
$script:InstallPrivate = Join-Path $script:InstallRoot '.local/installer'
$script:InstallJournal = Join-Path $script:InstallPrivate 'provision.json'
$script:InstallSettings = Join-Path $script:InstallPrivate 'settings.env'
$script:InstallGemini = Join-Path $script:InstallPrivate 'gemini.compose.json'
$script:InstallUtf8 = [Text.UTF8Encoding]::new($false, $true)
$script:InstallLock = $null

function New-SiareInstallerSecret {
    $bytes = [byte[]]::new(32)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes); return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant() }
    finally { $rng.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Write-SiareInstallerFile([string]$Path, [string]$Content) {
    $temporary = Join-Path $script:InstallPrivate ([Guid]::NewGuid().ToString('N') + '.tmp')
    $backup = $temporary + '.previous'
    $stream = [IO.File]::Open($temporary, 'CreateNew', 'Write', 'None')
    try {
        $bytes = $script:InstallUtf8.GetBytes($Content)
        try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) }
        finally { [Array]::Clear($bytes, 0, $bytes.Length); $stream.Dispose() }
        if ([IO.File]::Exists($Path)) { [IO.File]::Replace($temporary, $Path, $backup) }
        else { [IO.File]::Move($temporary, $Path) }
    } finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
        if ([IO.File]::Exists($backup)) { [IO.File]::Delete($backup) }
    }
}

function Assert-SiarePrivatePath([string]$Path) {
    if ((Test-Path -LiteralPath $Path) -and ((Get-Item -Force -LiteralPath $Path).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Se encontró un enlace en la configuración privada de SIARE. Revisa la ruta antes de continuar.'
    }
}

function Open-SiareInstallerLock {
    $parent = Split-Path -Parent $script:InstallPrivate
    Assert-SiarePrivatePath $parent
    Assert-SiarePrivatePath $script:InstallPrivate
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    if (!(Test-Path -LiteralPath $script:InstallPrivate)) {
        $acl = [Security.AccessControl.DirectorySecurity]::new()
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
        New-Item -ItemType Directory -Force -Path $parent | Out-Null
        try {
            New-Item -ItemType Directory -Path $script:InstallPrivate | Out-Null
            Set-Acl -LiteralPath $script:InstallPrivate -AclObject $acl
        } catch { throw 'No se pudo crear la carpeta privada. Revisa los permisos de .local/installer en un disco NTFS.' }
    }
    $acl = Get-Acl -LiteralPath $script:InstallPrivate
    if (!$acl.AreAccessRulesProtected -or @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) |
            Where-Object { $_.IdentityReference -ne $sid -and $_.AccessControlType -eq 'Allow' }).Count) {
        throw 'La carpeta .local/installer debe tener acceso restringido a esta cuenta de Windows.'
    }
    foreach ($name in @('install.lock', 'install.log', 'provision.json', 'settings.env', 'gemini.compose.json', 'images.json')) {
        Assert-SiarePrivatePath (Join-Path $script:InstallPrivate $name)
    }
    Assert-SiarePrivatePath (Join-Path $script:InstallRoot '.env')
    $git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($git -and (Test-Path -LiteralPath (Join-Path $script:InstallRoot '.git'))) {
        $tracked = @(& $git.Source -C $script:InstallRoot ls-files -- .env .local/installer 2>$null)
        if ($LASTEXITCODE -ne 0 -or $tracked.Count) { throw 'Retira de Git los archivos privados de la instalación antes de continuar.' }
        & $git.Source -C $script:InstallRoot check-ignore --quiet -- .local/installer/settings.env 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'Git debe ignorar .local/installer antes de almacenar credenciales.' }
        & $git.Source -C $script:InstallRoot check-ignore --quiet -- .env 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'Git debe ignorar .env antes de almacenar credenciales.' }
    }
    try { return [IO.File]::Open((Join-Path $script:InstallPrivate 'install.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { throw 'Otro instalador o configurador está trabajando en este directorio.' }
}

function Write-SiareInstallerStatus([string]$Message) {
    Write-Host $Message
    if ($script:InstallLock) {
        $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz') + ' ' + $Message + [Environment]::NewLine
        [IO.File]::AppendAllText((Join-Path $script:InstallPrivate 'install.log'), $line, $script:InstallUtf8)
    }
}

# Windows PowerShell 5.1 drops embedded quotes from some native arguments.
# Docker stderr can contain credentials or derived provider URLs.
function docker {
    # Child provisioning scripts invoke this function from their own script scope.
    $binary = Get-Command docker.exe -CommandType Application | Select-Object -First 1
    $encoding = [Text.UTF8Encoding]::new($false)
    $command = [Diagnostics.ProcessStartInfo]::new($binary.Source)
    $command.UseShellExecute = $false
    $command.CreateNoWindow = $true
    $command.RedirectStandardOutput = $true
    $command.RedirectStandardError = $true
    $command.RedirectStandardInput = $true
    $command.StandardOutputEncoding = $encoding
    $command.Arguments = (@(foreach ($argument in $args) {
        '"' + ([string]$argument -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
    }) -join ' ')
    $process = [Diagnostics.Process]::Start($command)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        if ($MyInvocation.ExpectingInput) {
            $data = $encoding.GetBytes(($input -join [Environment]::NewLine))
            try { $process.StandardInput.BaseStream.Write($data, 0, $data.Length) }
            finally { [Array]::Clear($data, 0, $data.Length) }
        }
        $process.StandardInput.Close()
        $process.WaitForExit()
        $global:LASTEXITCODE = $process.ExitCode
        [void]$stderr.GetAwaiter().GetResult()
        $stdout.GetAwaiter().GetResult() -split '\r?\n' | Where-Object { $_ -ne '' }
    } finally { $process.Dispose() }
}

function Assert-SiareInstallerPlatform {
    $version = $PSVersionTable.PSVersion
    if ([Environment]::OSVersion.Platform -ne 'Win32NT' -or
        ($version.Major -ne 7 -and !($version.Major -eq 5 -and $version.Minor -eq 1))) {
        throw 'Ejecuta desde Windows PowerShell 5.1 o PowerShell 7 en Windows.'
    }
}

function Get-SiareInstallerEngine {
    $cli = Get-Command docker.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$cli) { throw 'Instala Docker Desktop para Windows con el backend WSL2 y vuelve a abrir PowerShell.' }
    if ($env:DOCKER_HOST -or $env:COMPOSE_FILE -or $env:COMPOSE_ENV_FILES -or $env:COMPOSE_PROFILES) {
        throw 'Abre una sesión sin DOCKER_HOST, COMPOSE_FILE, COMPOSE_ENV_FILES ni COMPOSE_PROFILES.'
    }
    $endpoint = docker context inspect --format '{{.Endpoints.docker.Host}}'
    if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:/{4}\./pipe/(dockerDesktopLinuxEngine|docker_engine)$') {
        throw 'Selecciona el contexto local de Docker Desktop (desktop-linux) y comprueba los permisos de tu cuenta.'
    }
    $info = docker info --format '{{.OSType}}|{{.OperatingSystem}}|{{.KernelVersion}}|{{.MemTotal}}'
    if ($LASTEXITCODE -ne 0 -or !$info) { throw 'Docker Engine no responde. Inicia Docker Desktop y espera a que el motor esté listo.' }
    $os, $engine, $kernel, $memory = $info -split '\|'
    if ($os -ne 'linux' -or $engine -notlike '*Docker Desktop*') { throw 'Cambia Docker Desktop a contenedores Linux.' }
    $wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
    if (!$wsl) { throw 'Instala WSL2 siguiendo la guía de Docker Desktop.' }
    $distros = ((& $wsl.Source --list --verbose 2>$null) -join [Environment]::NewLine).Replace([string][char]0, '')
    if ($LASTEXITCODE -ne 0 -or $kernel -notmatch 'WSL2' -or $distros -notmatch '(?m)^\s*\*?\s*docker-desktop\s+.*\s2\s*$') {
        throw 'Activa el motor basado en WSL2 en Docker Desktop y revisa wsl --list --verbose.'
    }
    $version = docker compose version --short
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v?(\d+\.\d+\.\d+)' -or [version]$Matches[1] -lt [version]'2.33.1') {
        throw 'Actualiza Docker Desktop. SIARE requiere Compose 2.33.1 o posterior para la salida de red de Gemini.'
    }
    return [long]$memory
}

function Assert-SiareInstallerCapacity([long]$EngineMemory, [switch]$NeedsBuild) {
    $os = Get-CimInstance -ClassName Win32_OperatingSystem
    if ($os.TotalVisibleMemorySize * 1KB -lt 15GB -or ($NeedsBuild -and $EngineMemory -lt 7GB) -or $EngineMemory -lt 5500MB) {
        throw 'Memoria insuficiente. Usa un equipo de 16 GB y asigna aproximadamente 8 GiB a Docker/WSL2.'
    }
    if ($NeedsBuild -and $os.FreePhysicalMemory * 1KB -lt 4GB) {
        throw 'Memoria disponible insuficiente para construir. Cierra aplicaciones y conserva al menos 4 GiB libres en Windows con Docker iniciado.'
    }
    $dockerDir = Join-Path $env:LOCALAPPDATA 'Docker/wsl'
    foreach ($name in @('settings-store.json', 'settings.json')) {
        $settings = Join-Path $env:APPDATA "Docker/$name"
        if (Test-Path -LiteralPath $settings) {
            $desktop = [IO.File]::ReadAllText($settings) | ConvertFrom-Json
            if ($desktop.PSObject.Properties['diskImageLocation'] -and $desktop.diskImageLocation) {
                $dockerDir = $desktop.diskImageLocation
            }
            break
        }
    }
    foreach ($path in @($script:InstallRoot, $dockerDir)) {
        $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($path))
        if ($drive.AvailableFreeSpace -lt 15GB) { throw "Libera al menos 15 GiB en $($drive.Name) para imágenes, cachés y volúmenes." }
    }
}

function Assert-SiareDownloadAccess([string[]]$Services, [switch]$Registry) {
    $urls = @()
    if ($Registry -or $Services.Count) { $urls += 'https://registry-1.docker.io/v2/', 'https://auth.docker.io/token?service=registry.docker.io' }
    if ($Services -contains 'core-api') { $urls += 'https://repo.maven.apache.org/maven2/' }
    if ($Services -contains 'content-ai') { $urls += 'https://pypi.org/simple/', 'https://files.pythonhosted.org/', 'https://deb.debian.org/debian/' }
    if ($Services -contains 'frontend' -or $Services -contains 'progress-api' -or $Services -contains 'kids-game') { $urls += 'https://registry.npmjs.org/' }
    foreach ($url in $urls) {
        $hostName = ([uri]$url).Host
        $method = if ($hostName -eq 'auth.docker.io') { 'Get' } else { 'Head' }
        try { $status = [int](Invoke-WebRequest -Uri $url -Method $method -UseBasicParsing -TimeoutSec 12).StatusCode }
        catch {
            $response = $_.Exception.PSObject.Properties['Response']
            $status = if ($response -and $response.Value) { [int]$response.Value.StatusCode } else { 0 }
        }
        $reachable = ($status -ge 200 -and $status -lt 400) -or
            ($hostName -eq 'registry-1.docker.io' -and $status -eq 401) -or
            ($hostName -eq 'files.pythonhosted.org' -and $status -eq 404)
        if (!$reachable) {
            throw "No hay acceso HTTPS a $hostName. Revisa DNS, proxy y certificados de Windows y Docker Desktop."
        }
    }
}

function Read-SiareInstallerSettings {
    $settings = [ordered]@{}
    if (Test-Path -LiteralPath $script:InstallSettings) {
        foreach ($line in [IO.File]::ReadAllLines($script:InstallSettings)) {
            if ($line -cnotmatch '^([A-Z][A-Z0-9_]*)=([A-Za-z0-9_.:/-]+)$' -or $settings.Contains($Matches[1])) {
                throw 'settings.env contiene una línea inválida o duplicada. Recupera la configuración privada.'
            }
            $settings.Add($Matches[1], $Matches[2])
        }
    }
    return $settings
}

function Save-SiareInstallerSettings($Settings) {
    $lines = @(foreach ($name in $Settings.Keys) {
        if ($name -cnotmatch '^[A-Z][A-Z0-9_]*$' -or $Settings[$name] -cnotmatch '^[A-Za-z0-9_.:/-]+$') {
            throw 'Una variable privada tiene un nombre o formato incompatible con Compose.'
        }
        "$name=$($Settings[$name])"
    })
    if (!$lines.Count) { return }
    $content = ($lines -join [Environment]::NewLine) + [Environment]::NewLine
    if (!(Test-Path -LiteralPath $script:InstallSettings) -or [IO.File]::ReadAllText($script:InstallSettings) -cne $content) {
        Write-SiareInstallerFile $script:InstallSettings $content
    }
}

function Get-SiareInstallerModel {
    $json = @(Invoke-SiareCompose config --format json)
    return ConvertFrom-Json -InputObject ($json -join [Environment]::NewLine)
}

function Get-SiareProperty($Object, [string]$Name) {
    if ($null -ne $Object -and $Object.PSObject.Properties[$Name]) { return $Object.PSObject.Properties[$Name].Value }
}

function Get-SiareRuntimeEnvironment([string]$Service) {
    $id = Invoke-SiareCompose ps --all --quiet $Service
    if (@($id | Where-Object { $_ }).Count -ne 1) { throw "No se pudo identificar un único contenedor de $Service." }
    $json = docker inspect --format '{{json .Config.Env}}' $id
    if ($LASTEXITCODE -ne 0) { throw "No se pudo inspeccionar el entorno de $Service." }
    $settings = @{}
    foreach ($entry in (ConvertFrom-Json -InputObject $json)) {
        $name, $value = $entry -split '=', 2
        $settings[$name] = $value
    }
    return $settings
}

function Assert-SiareInstallerShell {
    $files = @('.env.example', '.env', '.local/installer/settings.env')
    if ($script:SiareActiveDeployment) { $files += $script:SiareActiveDeployment.envFile }
    foreach ($file in $files) {
        $path = Join-Path $script:InstallRoot $file
        if (!(Test-Path -LiteralPath $path)) { continue }
        $seen = @{}
        foreach ($line in [IO.File]::ReadAllLines($path)) {
            if ($line -match '^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=') {
                $name = $Matches[1]
                if ($seen.ContainsKey($name)) { throw "Variable duplicada: $name. Corrige el archivo de configuración." }
                $seen[$name] = $true
                if ($name -ne 'H2B1_MFA_KEY_FILE' -and $null -ne [Environment]::GetEnvironmentVariable($name)) {
                    throw "La variable $name está definida en la sesión y prevalece sobre los archivos. Abre una sesión sin esa variable."
                }
            }
        }
    }
}

function Assert-SiareProjectUnused([string]$Project) {
    $resources = @(docker ps -aq --filter "label=com.docker.compose.project=$Project")
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron inventariar los contenedores.' }
    $names = @(docker ps -a --format '{{.Names}}')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron comprobar nombres de contenedores.' }
    foreach ($kind in @('volume', 'network')) {
        $resources += @(docker $kind ls -q --filter "label=com.docker.compose.project=$Project")
        if ($LASTEXITCODE -ne 0) { throw 'No se pudieron inventariar los recursos.' }
        $names += @(docker $kind ls --format '{{.Name}}')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudieron comprobar nombres reservados.' }
    }
    if ($resources.Count -or @($names | Where-Object { $_ -like ($Project + '-*') -or $_ -like ($Project + '_*') }).Count) {
        throw 'El nombre Compose ya tiene recursos. Recupera su .env original o usa -ProjectName con otro nombre para una instalación nueva.'
    }
}

function Assert-SiareInstallerPorts([string[]]$OwnedContainers = @(), [int]$KidsPort = 3147) {
    if ($KidsPort -in @(3100, 8180)) { throw 'El puerto Kids debe ser independiente de frontend y core-api.' }
    $published = @{
        'core-api' = @{ binding = '8080/tcp'; port = 8180 }
        frontend = @{ binding = '3000/tcp'; port = 3100 }
        'kids-game' = @{ binding = '4173/tcp'; port = $KidsPort }
    }
    $owned = @()
    foreach ($id in $OwnedContainers) {
        $info = docker inspect --format '{{.State.Running}}|{{index .Config.Labels "com.docker.compose.service"}}|{{json .NetworkSettings.Ports}}' $id
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar a quién pertenecen los puertos.' }
        $running, $service, $ports = $info -split '\|', 3
        if ($running -ne 'true' -or !$published.ContainsKey($service)) { continue }
        $expected = $published[$service]
        foreach ($item in @(Get-SiareProperty (ConvertFrom-Json $ports) $expected.binding)) {
            if ($item -and $item.HostIp -eq '127.0.0.1' -and $item.HostPort -eq [string]$expected.port) { $owned += $expected.port }
        }
    }
    foreach ($port in @(3100, 8180, $KidsPort)) {
        if ($owned -contains $port) { continue }
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        $listener.ExclusiveAddressUse = $true
        try { $listener.Start() }
        catch { throw "El puerto $port está ocupado. Identifica al propietario con Get-NetTCPConnection y libera el puerto antes de reintentar." }
        finally { $listener.Stop() }
    }
}
