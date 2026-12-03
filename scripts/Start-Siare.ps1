[CmdletBinding()]
param([ValidateRange(120, 3600)][int]$WaitTimeout = 900, [switch]$SkipBuild)

& (Join-Path $PSScriptRoot 'Initialize-Phase2.ps1')
. (Join-Path $PSScriptRoot 'Common.ps1')
Assert-SiareDocker
Assert-SiareOwnership
Assert-SiareReadyForSplit
Assert-SiareExclusiveVolumes
$installerJournal = Join-Path $script:SiareRoot '.local/installer/provision.json'
$installed = Test-Path -LiteralPath $installerJournal
if ($installed) {
    $journal = Get-Content -Raw -LiteralPath $installerJournal | ConvertFrom-Json
    if ($journal.phase -ne 'complete' -or $journal.instance -cne $script:SiareInstance -or $journal.project -cne $script:SiareProject) {
        throw 'Reanuda la instalación con Install-Siare.ps1 antes de usar Start-Siare.ps1.'
    }
    foreach ($suffix in @($script:SiareLegacyVolumes + 'clickhouse-data')) {
        Assert-SiareVolume ($script:SiareProject + '_' + $suffix)
    }
}
& (Join-Path $PSScriptRoot 'Initialize-H1.ps1')
& (Join-Path $PSScriptRoot 'Initialize-SiareInfrastructure.ps1')
& (Join-Path $PSScriptRoot 'Initialize-SiareKeys.ps1') -VerifyOnly:$installed
Test-SiareComposeFiles
Assert-SiareDeploymentImages

# Existing SIARE containers may already own these ports; unrelated listeners must not be stopped.
$existing = @(Invoke-SiareCompose ps --status running --quiet)
if ($existing.Count -eq 0) {
    foreach ($port in @(3100, 8180)) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        try { $listener.Start() } catch { throw "Puerto $port ocupado. Libera ese puerto manualmente; SIARE no detendra otros proyectos." }
        finally { $listener.Stop() }
    }
}

$previousLimit = $env:COMPOSE_PARALLEL_LIMIT
$env:COMPOSE_PARALLEL_LIMIT = '1'
try {
    if ($null -eq $script:SiareActiveDeployment -and !$SkipBuild) {
        # Build one service at a time, including when Compose delegates to Bake.
        foreach ($service in @('core-api', 'content-ai', 'progress-api', 'frontend')) {
            Invoke-SiareCompose build $service
        }
    }
    $offline = $null -ne $script:SiareActiveDeployment
    Start-SiareServices -Services $script:SiareDataServices -WaitTimeout $WaitTimeout -Offline:$offline
    Start-SiareServices -Services $script:SiareAppServices -WaitTimeout $WaitTimeout -Offline:$offline
} finally { $env:COMPOSE_PARALLEL_LIMIT = $previousLimit }
& (Join-Path $PSScriptRoot 'Test-Siare.ps1')
