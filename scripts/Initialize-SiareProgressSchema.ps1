[CmdletBinding(SupportsShouldProcess, ConfirmImpact='High')]
param(
    [Parameter(Mandatory)][string]$EnvPath,
    [switch]$Apply
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$settings = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $EnvPath).Path)
$project = [regex]::Match($settings, '(?m)^COMPOSE_PROJECT_NAME=([a-z0-9][a-z0-9_-]+)\r?$').Groups[1].Value
$instance = [regex]::Match($settings, '(?m)^SIARE_INSTANCE_ID=([a-f0-9]{32})\r?$').Groups[1].Value
if (!$project -or !$instance) { throw 'Proyecto o identidad SIARE inválidos en el archivo indicado.' }

$repo = Split-Path -Parent $PSScriptRoot
$progress = Join-Path $repo 'services/progress-api'
$ddl = [ordered]@{
    cassandra = @('001-attempts.cql','002-progress.cql','003-analytics-delivery.cql',
        '004-cache-generations.cql','005-progress-confirmation.cql')
    clickhouse = @('001-attempt-ingestion.sql')
}
$containers = @{}
foreach ($service in $ddl.Keys) {
    $volumeName = "${project}_$service-data"
    $ids = @(& docker ps -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$service")
    if ($LASTEXITCODE -ne 0 -or $ids.Count -ne 1) { throw "No se pudo identificar un único contenedor activo para $service." }
    $format = '{{index .Config.Labels "io.siare.instance"}}|{{.State.Health.Status}}|{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}} {{end}}{{end}}'
    $meta = & docker inspect --format $format $ids[0]
    if ($LASTEXITCODE -ne 0 -or $meta.Trim() -cne "$instance|healthy|$volumeName") {
        throw "Identidad, salud o montaje inesperado para $service."
    }
    $labelFormat = '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "io.siare.instance"}}'
    $labels = & docker volume inspect --format $labelFormat $volumeName
    $labelExit = $LASTEXITCODE
    $owners = @(& docker ps -q --filter "volume=$volumeName")
    if ($labelExit -ne 0 -or $labels -cne "$project|$instance" -or $LASTEXITCODE -ne 0 -or
        $owners.Count -ne 1 -or $owners[0] -ne $ids[0]) {
        throw "El volumen de $service no coincide con la instancia o tiene otros consumidores."
    }
    $containers[$service] = $ids[0]
    foreach ($file in $ddl[$service]) {
        $path = Join-Path (Join-Path $progress $service) $file
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash
        Write-Host "$project / $service / $file / $hash"
    }
}
if (!$Apply -or !$PSCmdlet.ShouldProcess($project, 'Aplicar esquemas aditivos de Cassandra y ClickHouse')) { return }

foreach ($service in $ddl.Keys) {
    foreach ($file in $ddl[$service]) {
        $path = Join-Path (Join-Path $progress $service) $file
        if ($service -eq 'cassandra') {
            Get-Content -LiteralPath $path -Raw | & docker exec -i $containers[$service] sh -ec 'statement=$(tr -d "\015"); test -n "$statement"; exec cqlsh -e "$statement"'
        } else {
            Get-Content -LiteralPath $path -Raw | & docker exec -i $containers[$service] sh -ec 'clickhouse-client --host 127.0.0.1 --user "$CLICKHOUSE_USER" --password "$CLICKHOUSE_PASSWORD" --database "$CLICKHOUSE_DB" --multiquery'
        }
        if ($LASTEXITCODE -ne 0) { throw "Falló $service/$file. Conserva el estado para revisar antes de reanudar." }
        Write-Host "OK $service/$file"
    }
}
