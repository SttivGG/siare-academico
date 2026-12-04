[CmdletBinding()]
param()

# This fixture renders real Compose configuration without starting any containers.
# Credentials, provider checks and preflight failures are simulated.
. (Join-Path $PSScriptRoot 'InstallerSupport.ps1')
. (Join-Path $PSScriptRoot 'ProviderSupport.ps1')
. (Join-Path $PSScriptRoot 'InstallStages.ps1')
$repo = $script:InstallRoot
$fixture = Join-Path (Join-Path $repo '.cache') ('installer-test-' + [Guid]::NewGuid().ToString('N'))
$script:InstallRoot = $fixture
$script:InstallPrivate = Join-Path $fixture '.local/installer'
$script:InstallJournal = Join-Path $script:InstallPrivate 'provision.json'
$script:InstallSettings = Join-Path $script:InstallPrivate 'settings.env'
$script:InstallGemini = Join-Path $script:InstallPrivate 'gemini.compose.json'

function Assert-Equal($Actual, $Expected, [string]$Description) {
    if ($Actual -cne $Expected) { throw $Description }
}

function Assert-Rejected([scriptblock]$Action, [string]$Message) {
    $rejected = $false
    try { & $Action }
    catch {
        if ($_.Exception.Message -notlike "*$Message*") { throw }
        $rejected = $true
    }
    if (!$rejected) { throw "Se esperaba rechazo: $Message" }
}

function Get-FixtureModel {
    . (Join-Path $PSScriptRoot 'Common.ps1') -InstallationRoot $fixture
    return Get-SiareInstallerModel
}

$cases = 0
try {
    New-Item -ItemType Directory -Path (Join-Path $fixture 'scripts') -Force | Out-Null
    foreach ($file in @('.env.example', 'compose.datos.yml', 'compose.apps.yml', 'compose.kids.yml', 'scripts/Initialize-Siare.ps1')) {
        Copy-Item -LiteralPath (Join-Path $repo $file) -Destination (Join-Path $fixture $file)
    }
    $script:InstallLock = Open-SiareInstallerLock
    Assert-Rejected { Open-SiareInstallerLock } 'Otro instalador'
    $cases++

    $journal = [pscustomobject]@{ project = 'siare-installer-fixture'; instance = [Guid]::NewGuid().ToString('N'); phase = 'provisioning'; managed = $true }
    Save-SiareProvisionJournal $journal
    Assert-Equal (Read-SiareProvisionJournal).instance $journal.instance 'Identidad del registro interrumpido'
    & (Join-Path $fixture 'scripts/Initialize-Siare.ps1') -ProjectName $journal.project -InstanceId $journal.instance
    $envFile = Join-Path $fixture '.env'
    $envHash = (Get-FileHash -LiteralPath $envFile).Hash
    & (Join-Path $fixture 'scripts/Initialize-Siare.ps1') -ProjectName $journal.project
    Assert-Equal (Get-FileHash -LiteralPath $envFile).Hash $envHash 'Reejecución cambió .env'
    . (Join-Path $PSScriptRoot 'Common.ps1') -InstallationRoot $fixture
    $model = Get-FixtureModel
    Assert-SiareRequiredCredentials $model
    Assert-Equal $model.services.'core-api'.labels.'io.siare.instance' $journal.instance 'Compose perdió la identidad'
    Assert-Equal @($model.services.PSObject.Properties).Count 11 'El modelo debe incluir once servicios'
    Assert-Equal (Get-SiareKidsPort $model) 3147 'Puerto local de Kids incorrecto'
    Assert-Equal $model.services.frontend.depends_on.'kids-game'.condition 'service_healthy' 'Frontend debe esperar TaskUP'
    Assert-Equal $model.services.'kids-game'.depends_on.'kids-mongo'.condition 'service_healthy' 'TaskUP debe esperar MongoDB'
    Assert-Equal $model.networks.'kids-data'.internal $true 'MongoDB Kids debe estar aislado'
    Assert-Equal $model.volumes.'kids-mongo-data'.name "$($journal.project)_kids-mongo-data" 'Falta el volumen de datos de Kids'
    Assert-Equal $model.volumes.'kids-mongo-config'.name "$($journal.project)_kids-mongo-config" 'Falta el volumen de configuración de Kids'
    $cases++

    & {
        $realDocker = ${function:docker}
        $fixtureVolumes = @()
        function docker {
            $global:LASTEXITCODE = 0
            if ($args[0] -eq 'volume' -and $args[1] -eq 'ls') { return $fixtureVolumes }
            if ($args[0] -eq 'volume' -and $args[1] -eq 'inspect') {
                if ($args[2] -notin $fixtureVolumes) { throw 'Volumen simulado no encontrado.' }
                return (@{ Labels = @{ 'io.siare.instance' = $journal.instance; 'com.docker.compose.project' = $journal.project } } | ConvertTo-Json -Compress)
            }
            if ($args[0] -eq 'compose' -and $args -contains 'ps') { return }
            & $realDocker @args
        }
        $initializeKids = Join-Path $PSScriptRoot 'Initialize-SiareKids.ps1'
        & $initializeKids -InstallationRoot $fixture
        $secrets = @($model.secrets.PSObject.Properties | Where-Object Name -Like 'kids-*')
        Assert-Equal $secrets.Count 4 'Kids requiere cuatro secretos'
        $hashes = @($secrets | ForEach-Object { (Get-FileHash -LiteralPath $_.Value.file).Hash })
        Assert-Equal @($hashes | Sort-Object -Unique).Count 4 'Los secretos de Kids deben ser independientes'
        $identityPath = Join-Path $fixture '.local/h8-a-kids/identity.json'
        [IO.File]::Delete($identityPath) # Simulate interruption after creating three of the files.
        $mongoRoot = $model.secrets.'kids-mongo-root'.file
        [IO.File]::Delete($mongoRoot)
        & $initializeKids -InstallationRoot $fixture
        foreach ($entry in @($secrets | Where-Object Name -NE 'kids-mongo-root')) {
            if ((Get-FileHash -LiteralPath $entry.Value.file).Hash -notin $hashes) { throw 'La reanudacion cambio un secreto existente.' }
        }
        $fixtureVolumes = @($model.volumes.'kids-mongo-data'.name)
        & $initializeKids -InstallationRoot $fixture # Interrupted before creating both volumes.
        $fixtureVolumes += $model.volumes.'kids-mongo-config'.name
        & $initializeKids -InstallationRoot $fixture
        & $initializeKids -InstallationRoot $fixture -VerifyOnly
        $fixtureVolumes = @($model.volumes.'kids-mongo-data'.name)
        Assert-Rejected { & $initializeKids -InstallationRoot $fixture } 'Falta un volumen persistente'
        $fixtureVolumes += $model.volumes.'kids-mongo-config'.name
        [IO.File]::WriteAllText($mongoRoot, (New-SiareInstallerSecret))
        Assert-Rejected { & $initializeKids -InstallationRoot $fixture } 'identidad de Kids cambio'
        [IO.File]::Delete($mongoRoot)
        Assert-Rejected { & $initializeKids -InstallationRoot $fixture } 'Restaura el secreto original'
    }
    $cases += 3

    $journal.phase = 'provisioned'
    Save-SiareProvisionJournal $journal
    Assert-Equal (Read-SiareProvisionJournal).phase 'provisioned' 'Se perdió el punto de recuperación'
    $journal.phase = 'complete'
    Save-SiareProvisionJournal $journal
    Assert-Equal (Read-SiareProvisionJournal).phase 'complete' 'Se perdió la marca de finalización'
    $cases++

    & {
        function docker {
            if ($args[0] -eq 'context') { $global:LASTEXITCODE = 0; 'npipe:////./pipe/dockerDesktopLinuxEngine' }
            else { $global:LASTEXITCODE = 1 }
        }
        Assert-Rejected { Get-SiareInstallerEngine } 'Docker Engine no responde'
    }
    & {
        function Get-CimInstance { [pscustomobject]@{ TotalVisibleMemorySize = 15GB / 1KB; FreePhysicalMemory = 1GB / 1KB } }
        Assert-Rejected { Assert-SiareInstallerCapacity 8GB -NeedsBuild } 'Memoria disponible insuficiente'
    }
    & {
        function docker {
            $global:LASTEXITCODE = 0
            if ($args[0] -eq 'ps' -and $args -contains '-aq') { 'foreign-container' }
        }
        Assert-Rejected { Assert-SiareProjectUnused 'siare-installer-fixture' } 'ya tiene recursos'
    }
    $cases += 3

    $portTest = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 3100)
    try {
        try { $portTest.Start() } catch [Net.Sockets.SocketException] { }
        Assert-Rejected { Assert-SiareInstallerPorts } '3100'
    } finally { $portTest.Stop() }
    $cases++

    Set-SiareProviders $model -Names @('Google', 'GitLab', 'Gemini') -SkipPrompts
    foreach ($name in @('Google', 'GitLab', 'Gemini')) {
        Assert-Equal (Get-SiareProviderState $model $name) 'inactive' "$name se habilitó sin consentimiento"
    }
    $cases++

    $oidcSecret = New-SiareInstallerSecret
    $geminiSecret = New-SiareInstallerSecret
    & {
        function Read-Host([string]$Prompt) { if ($Prompt -like '*ahora*') { 's' } else { 'fixture.apps.googleusercontent.com' } }
        function Read-SiareProviderSecret { return $oidcSecret }
        Set-SiareProviders $model -Names @('Google')
    }
    $model = Get-FixtureModel
    Assert-Equal (Get-SiareProviderState $model 'Google') 'active' 'Google quedó desactivado'
    Assert-Equal (Get-SiareProviderState $model 'GitLab') 'inactive' 'Google activó GitLab'
    Assert-Equal $model.services.'core-api'.environment.GOOGLE_REDIRECT_URI 'http://127.0.0.1:3100/api/oidc/callback/google' 'Callback Google incorrecto'
    $cases++

    & {
        function Read-Host([string]$Prompt) { if ($Prompt -like '*ahora*') { 's' } else { 'fixture-gitlab-client' } }
        function Read-SiareProviderSecret { return 'short' }
        Assert-Rejected { Set-SiareProviders $model -Names @('GitLab') } 'Credenciales de GitLab'
        Assert-Equal (Get-SiareProviderState (Get-FixtureModel) 'GitLab') 'inactive' 'GitLab quedó activo con credenciales inválidas'
        function Read-SiareProviderSecret { return $oidcSecret }
        Set-SiareProviders $model -Names @('GitLab')
    }
    $model = Get-FixtureModel
    Assert-Equal (Get-SiareProviderState $model 'GitLab') 'active' 'GitLab quedó desactivado'
    Assert-Equal (Get-SiareProviderState $model 'Google') 'active' 'Configurar GitLab desactivó Google'
    Assert-Equal $model.services.'core-api'.environment.GITLAB_REDIRECT_URI 'http://127.0.0.1:3100/api/oidc/callback/gitlab' 'Callback GitLab incorrecto'
    $cases += 2

    & {
        function Read-Host { 's' }
        function Read-SiareProviderSecret { return $geminiSecret }
        Set-SiareProviders $model -Names @('Gemini')
    }
    $model = Get-FixtureModel
    Assert-SiareGeminiNetwork $model
    Assert-Equal (Get-SiareProviderState $model 'Gemini') 'pending' 'Gemini se habilitó antes de la comprobación'
    Assert-Equal (Get-SiareProperty $model.services.'frontend'.environment 'GEMINI_API_KEY') $null 'La clave Gemini llegó a Next.js'
    & {
        function Invoke-SiareCompose { throw 'simulated network failure' }
        Assert-Rejected { Test-SiareGemini -Generate } 'no confirmó el modelo'
        Assert-Equal (Get-SiareProviderState (Get-FixtureModel) 'Gemini') 'pending' 'Gemini se habilitó tras fallar la prueba'
        function Invoke-SiareCompose { }
        Test-SiareGemini -Generate
    }
    $model = Get-FixtureModel
    Assert-SiareManagedProviderSettings $model
    Assert-Equal (Get-SiareProviderState $model 'Gemini') 'active' 'Gemini no se habilitó tras la prueba'
    $settingsHash = (Get-FileHash -LiteralPath $script:InstallSettings).Hash
    & {
        function Read-Host { throw 'Un proveedor ya configurado no debe volver a pedir credenciales.' }
        Set-SiareProviders $model -Names @('Google', 'GitLab', 'Gemini')
    }
    Assert-Equal (Get-FileHash -LiteralPath $script:InstallSettings).Hash $settingsHash 'Reejecución cambió los proveedores'
    Assert-Equal (Get-FileHash -LiteralPath $envFile).Hash $envHash 'Los proveedores cambiaron .env'
    $cases += 2

    $log = [IO.File]::ReadAllText((Join-Path $script:InstallPrivate 'install.log'))
    if ($log.Contains($oidcSecret) -or $log.Contains($geminiSecret)) { throw 'Un secreto llegó al log.' }
    $cases++
    Write-Host "OK: $cases grupos de comprobaciones del instalador y proveedores."
} finally {
    if ($script:InstallLock) { $script:InstallLock.Dispose() }
    $expectedRoot = [IO.Path]::GetFullPath((Join-Path $repo '.cache')) + [IO.Path]::DirectorySeparatorChar
    $resolved = [IO.Path]::GetFullPath($fixture)
    if ($resolved.StartsWith($expectedRoot, [StringComparison]::OrdinalIgnoreCase) -and [IO.Directory]::Exists($resolved)) {
        [IO.Directory]::Delete($resolved, $true)
    }
}
