[CmdletBinding()]
param(
    [ValidateSet('Google', 'GitLab', 'Gemini')][string[]]$Provider = @('Google', 'GitLab', 'Gemini'),
    [switch]$RetryGemini,
    [ValidateRange(120, 3600)][int]$WaitTimeout = 900
)

. (Join-Path $PSScriptRoot 'InstallerSupport.ps1')
. (Join-Path $PSScriptRoot 'ProviderSupport.ps1')
. (Join-Path $PSScriptRoot 'InstallStages.ps1')

try {
    Assert-SiareInstallerPlatform
    $null = Get-SiareInstallerEngine
    $script:InstallLock = Open-SiareInstallerLock
    . (Join-Path $PSScriptRoot 'Common.ps1')
    Assert-SiareInstallerShell
    Assert-SiareOwnership
    Assert-SiareReadyForSplit
    Assert-SiareExclusiveVolumes
    Assert-SiareDeploymentImages
    $model = Get-SiareInstallerModel
    Assert-SiareDataContinuity $model
    foreach ($service in @('core-api', 'content-ai')) {
        if ($service -eq 'content-ai' -and $Provider -notcontains 'Gemini') { continue }
        $id = Invoke-SiareCompose ps --status running --quiet $service
        if (!$id) { throw "Inicia SIARE antes de configurar proveedores. Falta $service." }
        $running = docker inspect --format '{{.Image}}|{{.State.Health.Status}}' $id
        if ($LASTEXITCODE -ne 0) { throw "No se pudo inspeccionar $service." }
        $expected = docker image inspect --format '{{.Id}}' $model.services.$service.image
        if ($LASTEXITCODE -ne 0 -or $running -cne "$expected|healthy") {
            throw "Se requiere $service saludable con su imagen actual. Ejecuta Install-Siare.ps1 para reanudar el arranque."
        }
        Assert-SiareProviderOnlyChanges $model $service
    }
    Set-SiareProviders $model -Names $Provider -RetryGemini:$RetryGemini
    . (Join-Path $PSScriptRoot 'Common.ps1')
    $model = Get-SiareInstallerModel
    Assert-SiareManagedProviderSettings $model
    if ($Provider -contains 'Gemini') {
        $state = Get-SiareProviderState $model 'Gemini'
        if ($state -ne 'inactive') {
            Assert-SiareGeminiNetwork $model
            if ($state -eq 'pending') {
                Start-SiareServices -Services @('content-ai') -WaitTimeout $WaitTimeout -Offline -NoDependencies | Out-Null
            }
            Test-SiareGemini -Generate:($state -eq 'pending')
        }
    }
    $model = Get-SiareInstallerModel
    $coreEnv = $model.services.'core-api'.environment
    $runtime = Get-SiareRuntimeEnvironment 'core-api'
    $changed = @()
    foreach ($name in $Provider) {
        $keys = if ($name -eq 'Gemini') { @('DRAFT_GENERATION_ENABLED', 'DRAFT_SERVICE_TOKEN') }
        else { @('OIDC_ENABLED', 'CLIENT_ID', 'CLIENT_SECRET', 'ISSUER', 'REDIRECT_URI') | ForEach-Object { $name.ToUpperInvariant() + '_' + $_ } }
        $changed += @($keys | Where-Object { [string](Get-SiareProperty $coreEnv $_) -cne [string]$runtime[$_] })
    }
    if ($changed.Count) {
        Start-SiareServices -Services @('core-api') -WaitTimeout $WaitTimeout -Offline -NoDependencies | Out-Null
    }
    Test-SiareOidcAvailability $model
    Write-SiareInstallerStatus 'Configuración de proveedores comprobada. Aplicación disponible en http://127.0.0.1:3100'
} catch {
    Write-SiareInstallerStatus ("Error de configuración. " + $_.Exception.Message)
    exit 1
} finally {
    if ($script:InstallLock) { $script:InstallLock.Dispose() }
}
