[CmdletBinding()]
param([switch]$RemoveContainers)

. (Join-Path $PSScriptRoot 'Common.ps1')
Assert-SiareDocker
Assert-SiareOwnership
Invoke-SiareCompose stop --timeout 90 @script:SiareAppServices
if ($script:SiareKidsServices.Count) {
    Invoke-SiareCompose stop --timeout 90 kids-game
    Invoke-SiareCompose stop --timeout 90 kids-mongo
}
Invoke-SiareCompose stop --timeout 90 @script:SiareDataServices
if ($RemoveContainers) { Invoke-SiareCompose rm --force @script:SiareAppServices @script:SiareKidsServices @script:SiareDataServices }
Write-Host 'SIARE detenido. Se conservaron los volumenes persistentes.'
