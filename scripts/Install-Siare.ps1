[CmdletBinding()]
param(
    [ValidatePattern('^[a-z0-9][a-z0-9_-]+$')][string]$ProjectName = 'siare-academico',
    [switch]$SkipProviders,
    [switch]$RetryGemini,
    [switch]$NoBrowser,
    [switch]$Update,
    [ValidateRange(120, 3600)][int]$WaitTimeout = 900
)

. (Join-Path $PSScriptRoot 'InstallerSupport.ps1')
. (Join-Path $PSScriptRoot 'ProviderSupport.ps1')
. (Join-Path $PSScriptRoot 'InstallStages.ps1')

$stages = @(
    'Comprobando requisitos', 'Preparando configuración', 'Inicializando seguridad',
    'Preparando infraestructura', 'Configurando persistencia', 'Activando aprendizaje y progreso',
    'Configurando inteligencia artificial y proveedores externos', 'Construyendo servicios',
    'Iniciando SIARE', 'Verificando instalación'
)
$stage = 0
function Enter-SiareStage([int]$Number) {
    if ($script:stage) { Write-SiareInstallerStatus ('[{0:00}/10] Completado' -f $script:stage) }
    $script:stage = $Number
    Write-SiareInstallerStatus ("[{0:00}/10] {1}. En ejecución" -f $Number, $stages[$Number - 1])
}

Write-Host 'SIARE ACADÉMICO'
Write-Host 'Instalador automatizado para Windows'
Write-Host 'Versión 1.0.1'
try {
    Assert-SiareInstallerPlatform
    $script:InstallLock = Open-SiareInstallerLock
    Enter-SiareStage 1
    $memory = Get-SiareInstallerEngine
    $envFile = Join-Path $script:InstallRoot '.env'
    $journal = Read-SiareProvisionJournal
    $fresh = !(Test-Path -LiteralPath $envFile)
    if ($fresh) {
        if ($journal -and $journal.phase -ne 'provisioning') { throw 'Falta .env de una instalación ya aprovisionada. Restaura su respaldo original.' }
        if ($journal) {
            if ($PSBoundParameters.ContainsKey('ProjectName') -and $ProjectName -cne $journal.project) { throw 'El nombre solicitado difiere del aprovisionamiento pendiente.' }
            $ProjectName = $journal.project
        }
        if (Test-Path -LiteralPath (Join-Path $script:InstallRoot '.local/active-deployment.json')) { throw 'Hay un despliegue activo registrado. Restaura su .env original.' }
        Assert-SiareProjectUnused $ProjectName
        Assert-SiareInstallerPorts
        Assert-SiareInstallerCapacity $memory -NeedsBuild
        Assert-SiareDownloadAccess @('core-api', 'content-ai', 'progress-api', 'kids-game', 'frontend') -Registry
    } else {
        . (Join-Path $PSScriptRoot 'Common.ps1')
        if ($PSBoundParameters.ContainsKey('ProjectName') -and $ProjectName -cne $script:SiareProject) { throw 'ProjectName no puede cambiar el proyecto de una instalación existente.' }
        Assert-SiareInstallerShell
        Assert-SiareOwnership
        Assert-SiareReadyForSplit
        Assert-SiareExclusiveVolumes
        Assert-SiareInstallerCapacity $memory -NeedsBuild:$Update
    }

    Enter-SiareStage 2
    if ($fresh) {
        if (!$journal) {
            $journal = [pscustomobject]@{ project = $ProjectName; instance = [Guid]::NewGuid().ToString('N'); phase = 'provisioning'; managed = $true }
            Save-SiareProvisionJournal $journal
        }
        $mfaPath = Get-SiareNewMfaPath $journal.instance
        if ($env:H2B1_MFA_KEY_FILE) { throw 'Quita H2B1_MFA_KEY_FILE de esta sesión para aprovisionar una clave exclusiva de la instancia.' }
        $candidate = Join-Path $script:InstallPrivate ([Guid]::NewGuid().ToString('N') + '.env.tmp')
        try {
            & (Join-Path $PSScriptRoot 'Initialize-Siare.ps1') -ProjectName $ProjectName -InstanceId $journal.instance -EnvPath $candidate -MfaKeyFile $mfaPath
            [IO.File]::Move($candidate, $envFile)
        } finally { if ([IO.File]::Exists($candidate)) { [IO.File]::Delete($candidate) } }
    }
    . (Join-Path $PSScriptRoot 'Common.ps1')
    Assert-SiareInstallerShell
    Assert-SiareOwnership
    $provisioning = $journal -and $journal.phase -eq 'provisioning'
    if ($journal -and ($journal.project -cne $script:SiareProject -or $journal.instance -cne $script:SiareInstance)) {
        throw 'La identidad de .env difiere del registro de instalación. Recupera los archivos originales.'
    }
    $ids = @(Get-SiareContainers)
    $volumes = @(docker volume ls -q --filter "label=com.docker.compose.project=$script:SiareProject")
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron comprobar los volúmenes antes de preparar la instalación.' }
    if ($provisioning -and $ids.Count) { throw 'El aprovisionamiento figura incompleto pero ya existen contenedores. Revisa sus datos antes de continuar.' }
    $kind = if ($fresh -and !$volumes.Count) { 'Instalación nueva' }
        elseif ($journal -and $journal.phase -ne 'complete') { 'Instalación interrumpida' }
        else { 'Instalación existente' }
    Write-SiareInstallerStatus "$kind. Proyecto $script:SiareProject."
    if (!$provisioning) {
        foreach ($suffix in @($script:SiareLegacyVolumes + 'clickhouse-data')) {
            Assert-SiareVolume ($script:SiareProject + '_' + $suffix)
        }
        Assert-SiareInstallerNetwork
    }
    Test-SiareComposeFiles
    if (!$script:SiareKidsServices.Count) {
        throw 'El manifiesto activo debe incorporar Kids con sus imágenes aprobadas. Sigue el despliegue selectivo de OPERACION_SIARE.md.'
    }
    $model = Get-SiareInstallerModel
    Assert-SiareInstallerPorts -OwnedContainers @(Get-SiareContainers) -KidsPort (Get-SiareKidsPort $model)
    Assert-SiareRequiredCredentials $model
    Assert-SiareDataContinuity $model
    $builds = @(Get-SiareBuildPlan $model -Update:$Update -Provisioned:($journal -and $journal.managed))
    if (!$fresh -and $builds.Count) { Assert-SiareInstallerCapacity $memory -NeedsBuild }
    $pull = Test-SiareInstallerNeedsPull $model
    if (!$fresh) { Assert-SiareDownloadAccess $builds -Registry:$pull }

    Enter-SiareStage 3
    & (Join-Path $PSScriptRoot 'Initialize-SiareKids.ps1')
    $mfaPath = @($model.services.'core-api'.volumes | Where-Object { $_.target -eq '/run/siare-mfa/totp.key' })[0].source
    if ($provisioning) {
        if ([IO.Path]::GetFullPath($mfaPath) -ine [IO.Path]::GetFullPath((Get-SiareNewMfaPath $journal.instance))) {
            throw 'La ruta MFA no pertenece al aprovisionamiento registrado.'
        }
        $firstMfa = !$volumes.Count -and !(Test-Path -LiteralPath $mfaPath)
        & (Join-Path $PSScriptRoot 'Initialize-H2B1.ps1') -KeyFile $mfaPath -FirstProvision:$firstMfa
    } else {
        & (Join-Path $PSScriptRoot 'Initialize-H2B1.ps1') -KeyFile $mfaPath
    }

    Enter-SiareStage 4
    if ($provisioning) {
        & (Join-Path $PSScriptRoot 'Initialize-SiareInfrastructure.ps1') -NewInstallation:(!$volumes.Count) -ResumeProvision:($volumes.Count -gt 0)
    }
    Assert-SiareInstallerNetwork
    & (Join-Path $PSScriptRoot 'Initialize-SiareKeys.ps1') -VerifyOnly:(!$provisioning) -RecoverPublicKey:$provisioning
    if ($provisioning) {
        $journal.phase = 'provisioned'
        Save-SiareProvisionJournal $journal
    } elseif (!$journal) {
        $journal = [pscustomobject]@{ project = $script:SiareProject; instance = $script:SiareInstance; phase = 'provisioned'; managed = $false }
        Save-SiareProvisionJournal $journal
    }
    Assert-SiareDeploymentImages

    Enter-SiareStage 5
    Start-SiareServices -Services $script:SiareDataServices -WaitTimeout $WaitTimeout -NoRecreate | Out-Null
    Start-SiareServices -Services @('kids-mongo') -WaitTimeout $WaitTimeout -NoRecreate -NoDependencies | Out-Null
    Test-SiareDataAdministrators
    & (Join-Path $PSScriptRoot 'Initialize-SiareProgressSchema.ps1') -EnvPath $script:SiareEnv -Apply -Confirm:$false

    Enter-SiareStage 6
    Initialize-SiareInstallerFeatures $model

    Enter-SiareStage 7
    . (Join-Path $PSScriptRoot 'Common.ps1')
    Set-SiareProviders (Get-SiareInstallerModel) -Names @('Google', 'GitLab', 'Gemini') -SkipPrompts:$SkipProviders -RetryGemini:$RetryGemini
    . (Join-Path $PSScriptRoot 'Common.ps1')
    $model = Get-SiareInstallerModel
    Assert-SiareManagedProviderSettings $model
    $gemini = Get-SiareProviderState $model 'Gemini'
    if ($gemini -ne 'inactive') { Assert-SiareGeminiNetwork $model }

    Enter-SiareStage 8
    if (!$builds.Count) { Write-SiareInstallerStatus '[08/10] Omitido. Imágenes disponibles.' }
    else { Build-SiareInstallerImages $model $builds }

    Enter-SiareStage 9
    Start-SiareServices -Services @('content-ai', 'progress-api') -WaitTimeout $WaitTimeout -Offline -NoDependencies | Out-Null
    Test-SiareInternalFeatures $model
    if ($gemini -ne 'inactive') { Test-SiareGemini -Generate:($gemini -eq 'pending') }
    Enable-SiareProgressDelivery $model
    . (Join-Path $PSScriptRoot 'Common.ps1')
    $model = Get-SiareInstallerModel
    Assert-SiareManagedProviderSettings $model
    if ($model.services.'core-api'.environment.PROGRESS_DELIVERY_ENABLED -cne 'true') {
        throw 'Un overlay impide activar el outbox. Revisa PROGRESS_DELIVERY_ENABLED en el Compose efectivo.'
    }
    Start-SiareServices -Services @('kids-game') -WaitTimeout $WaitTimeout -Offline -NoDependencies | Out-Null
    Start-SiareServices -Services @('core-api') -WaitTimeout $WaitTimeout -Offline -NoDependencies | Out-Null
    Start-SiareServices -Services @('frontend') -WaitTimeout $WaitTimeout -Offline -NoDependencies | Out-Null

    Enter-SiareStage 10
    & (Join-Path $PSScriptRoot 'Initialize-SiareKids.ps1')
    & (Join-Path $PSScriptRoot 'Test-Siare.ps1')
    Test-SiareFlyway
    Test-SiareRunningFeatures $model
    Test-SiareOidcAvailability $model
    Write-SiareInstallerInventory
    if ($journal -and $journal.phase -ne 'complete') { $journal.phase = 'complete'; Save-SiareProvisionJournal $journal }
    Write-SiareInstallerStatus '[10/10] Completado'
    Write-SiareInstallerStatus '¡SIARE Académico está listo!'
    Write-SiareInstallerStatus 'Aplicación: http://127.0.0.1:3100'
    if (!$NoBrowser) {
        try { Start-Process 'http://127.0.0.1:3100' }
        catch { Write-SiareInstallerStatus 'Advertencia. Abre http://127.0.0.1:3100 en tu navegador.' }
    }
} catch {
    Write-SiareInstallerStatus ('[{0:00}/10] Error. {1}' -f [Math]::Max(1, $stage), $_.Exception.Message)
    Write-SiareInstallerStatus 'Corrige la causa y vuelve a ejecutar Install-Siare.ps1 para reanudar.'
    exit 1
} finally {
    if ($script:InstallLock) { $script:InstallLock.Dispose() }
}
