[CmdletBinding()]
param([string]$InstallationRoot)

if (!$InstallationRoot) { $InstallationRoot = Split-Path -Parent $PSScriptRoot }
$controls = Join-Path $InstallationRoot 'scripts'
. (Join-Path $controls 'Common.ps1')
Assert-SiareDocker
Assert-SiareOwnership
Test-SiareComposeFiles
Assert-SiareExclusiveVolumes

$expected = @($script:SiareDataServices + $script:SiareAppServices + $script:SiareKidsServices)
$kidsPort = $null
if ($script:SiareKidsServices.Count) {
    $json = @(Invoke-SiareCompose config --format json)
    $kidsPort = Get-SiareKidsPort (ConvertFrom-Json -InputObject ($json -join [Environment]::NewLine))
    & (Join-Path $PSScriptRoot 'Initialize-SiareKids.ps1') -InstallationRoot $InstallationRoot -VerifyOnly
}
foreach ($service in $expected) {
    $id = Invoke-SiareCompose ps --quiet $service
    if (!$id) { throw "Servicio ausente: $service" }
    $health = & docker inspect --format '{{.State.Health.Status}}' $id
    if ($LASTEXITCODE -ne 0 -or $health -ne 'healthy') { throw "$service no esta healthy: $health" }
    Write-Host "OK healthy: $service"
}

# Re-run each real DB healthcheck, without printing credentials.
$dataServices = $script:SiareDataServices
if ($kidsPort) { $dataServices += 'kids-mongo' }
foreach ($service in $dataServices) {
    $id = Invoke-SiareCompose ps --quiet $service
    $probeJson = & docker inspect --format '{{json .Config.Healthcheck.Test}}' $id
    if ($LASTEXITCODE -ne 0) { throw "No se pudo obtener el healthcheck: $service" }
    # PS 5.1 preserves a JSON array as one pipeline item; avoid wrapping it again.
    $probe = ConvertFrom-Json -InputObject $probeJson
    if ($probe[0] -eq 'CMD-SHELL') {
        # Pass shell text on stdin to preserve quotes in Windows PowerShell 5.1.
        $probe[1] | Invoke-SiareCompose exec -T $service sh -ec 'tr -d \\015 | sh -e'
    } elseif ($probe[0] -eq 'CMD') {
        if ($service -eq 'kids-mongo') {
            $probe[-1] | Invoke-SiareCompose exec -T kids-mongo mongosh --quiet --host kids-mongo taskup --file /dev/stdin
        } else {
            $probeCommand = @('exec', '-T', $service) + @($probe[1..($probe.Count - 1)])
            Invoke-SiareCompose @probeCommand
        }
    } else { throw "Healthcheck no soportado: $service" }
    Write-Host "OK conexion autenticada/consulta: $service"
}

$core = Invoke-RestMethod -Uri 'http://127.0.0.1:8180/health' -TimeoutSec 20
if ($core.status -ne 'UP') { throw 'Spring no responde UP.' }
Invoke-SiareCompose exec -T content-ai python -c "import json,urllib.request; r=json.load(urllib.request.urlopen('http://127.0.0.1:5000/health',timeout=8)); assert r['status']=='UP'; print('OK Flask y Mongo/Redis')"
Invoke-SiareCompose exec -T progress-api node -e "fetch('http://127.0.0.1:3001/health',{signal:AbortSignal.timeout(8000)}).then(async r=>{if(!r.ok||(await r.json()).status!=='UP')process.exit(1);console.log('OK Express y Cassandra')}).catch(()=>process.exit(1))"
$frontend = Invoke-RestMethod -Uri 'http://127.0.0.1:3100/api/health' -TimeoutSec 10
if ($frontend.status -ne 'UP') { throw 'Fallo frontend -> servidor Next.js -> Spring.' }
$page = Invoke-WebRequest -Uri 'http://127.0.0.1:3100/' -UseBasicParsing -TimeoutSec 15
if ($page.StatusCode -ne 200 -or $page.Content -cnotmatch '>[ \t]*(?:Servicio de acceso disponible|Spring disponible \u00b7 UP)[ \t]*<') {
    throw 'La pagina no confirma comunicacion con Spring.'
}

if ($kidsPort) {
    $kidsMongoAdminProbe = @'
const admin = db.getSiblingDB('admin');
admin.auth(process.env.MONGO_INITDB_ROOT_USERNAME, require('node:fs').readFileSync('/run/secrets/kids-mongo-root','utf8').trim());
quit(admin.runCommand({connectionStatus:1}).authInfo.authenticatedUsers.length === 1 ? 0 : 1);
'@
    $kidsMongoAdminProbe | Invoke-SiareCompose exec -T kids-mongo mongosh --quiet --host kids-mongo --file /dev/stdin
    $kids = Invoke-RestMethod -Uri "http://127.0.0.1:$kidsPort/api/health" -TimeoutSec 10
    if ($kids.status -cne 'ok' -or $kids.database -cne 'mongodb') { throw 'Kids no responde con MongoDB disponible.' }
    Write-Host 'OK Kids -> MongoDB.'
}

# Verify that only the approved host ports are published.
foreach ($service in $expected) {
    $id = Invoke-SiareCompose ps --quiet $service
    $bindings = & docker inspect --format '{{json .HostConfig.PortBindings}}' $id | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw "No se pudieron inspeccionar puertos: $service" }
    if ($null -eq $bindings) { continue }
    foreach ($property in $bindings.PSObject.Properties) {
        foreach ($binding in $property.Value) {
            $allowed = ($service -eq 'frontend' -and $binding.HostPort -eq '3100') -or
                ($service -eq 'core-api' -and $binding.HostPort -eq '8180') -or
                ($service -eq 'kids-game' -and $property.Name -eq '4173/tcp' -and $binding.HostPort -eq [string]$kidsPort)
            if (!$allowed -or $binding.HostIp -ne '127.0.0.1') { throw "Puerto no autorizado publicado por $service." }
        }
    }
}
& (Join-Path $controls 'Test-ClickHouse.ps1')
Write-Host "OK infraestructura: $($expected.Count) servicios, puertos y frontend -> Spring."
Write-Host 'La disponibilidad funcional de progreso e indicadores se valida con pruebas de integracion independientes.'
