param([ValidateSet('Load','Stats','Original','Persistence')] [string]$Action,
      [ValidatePattern('^[a-f0-9]{10}$')] [string]$Run = '0000000000',
      [ValidateSet('before','after')] [string]$Point = 'before',
      [ValidateSet('full','followup')] [string]$Mode = 'full')
$ErrorActionPreference = 'Stop'
$Artifact = Split-Path $PSScriptRoot
$Project = 'siare-qa-v100-20261203'
$Raw = Join-Path $Artifact 'raw'
function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker devolvió $LASTEXITCODE" }
}
if ($Action -eq 'Original') {
    $format = '{{json .Name}} {{json .Id}} {{json .Config.Image}} {{json .Image}} {{.RestartCount}} {{.State.Health.Status}} {{.State.StartedAt}}'
    $original = @(Invoke-Docker ps -q --filter 'label=com.docker.compose.project=siare-academico')
    if (!$original.Count) { throw 'No se encontró el proyecto original.' }
    $content = @(Invoke-Docker inspect --format $format @original)
    $urls = @('http://127.0.0.1:3100/','http://127.0.0.1:3100/api/health','http://127.0.0.1:8180/health')
    $http = @($urls | ForEach-Object { curl.exe -sS --max-time 8 -o NUL -w '%{http_code} %{url_effective}\n' $_ })
    $demo = Invoke-Docker info --format '{{.ServerVersion}} {{.NCPU}} {{.MemTotal}} {{.OperatingSystem}}'
    @{ utc=[DateTime]::UtcNow.ToString('o'); docker=$demo; containers=$content; http=$http } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $Raw "original-$Point.json") -Encoding utf8
}
if ($Action -eq 'Load') {
    $script = (Resolve-Path (Join-Path $PSScriptRoot 'load.mjs')).Path
    $out = Join-Path $Raw "http-$Run.ndjson"
    if (Test-Path $out) { throw 'La evidencia de esta corrida ya existe.' }
    Invoke-Docker run --rm --pull never --name "$Project-client-$Run" --network "${Project}_data" `
        --read-only --cap-drop ALL --security-opt no-new-privileges --cpus .75 --memory 192m --pids-limit 48 `
        --mount "type=bind,source=$script,target=/audit.mjs,readonly" 01d566e8d94d node /audit.mjs $Run $Mode |
        Set-Content -LiteralPath $out -Encoding utf8
}
if ($Action -eq 'Stats') {
    $out = Join-Path $Raw "docker-stats-$Run.ndjson"
    if (Test-Path $out) { throw 'La telemetría de esta corrida ya existe.' }
    $deadline = [DateTime]::UtcNow.AddMinutes(17)
    $previous = [DateTime]::MinValue
    $writer = [IO.StreamWriter]::new($out, $false, [Text.UTF8Encoding]::new($false))
    $writer.AutoFlush = $true
    try {
        do {
            $stamp = [DateTime]::UtcNow
            if (($stamp - $previous) -gt [TimeSpan]::FromSeconds(15)) {
                $ids = @(Invoke-Docker ps -q --filter "label=com.docker.compose.project=$Project")
                $previous = $stamp
            }
            if (!$ids.Count) { throw 'No se encontraron contenedores del laboratorio.' }
            $values = @(Invoke-Docker stats --no-stream --format '{{json .}}' @ids | ForEach-Object { ConvertFrom-Json $_ })
            $entry = @{ start_utc=$stamp.ToString('o'); end_utc=[DateTime]::UtcNow.ToString('o'); samples=$values }
            $writer.WriteLine((ConvertTo-Json -InputObject $entry -Depth 4 -Compress))
        } while (([DateTime]::UtcNow -lt $deadline) -and !(Test-Path (Join-Path $Raw "persistence-$Run.tsv")))
    } finally { $writer.Dispose() }
}
if ($Action -eq 'Persistence') {
    $sql = @"
SELECT 'scope','row_count','distinct_email','distinct_id','argon2id','distinct_hash';
SELECT 'functional',COUNT(*),COUNT(DISTINCT email),COUNT(DISTINCT id),SUM(LEFT(password_hash,10)=CONCAT(CHAR(36),'argon2id',CHAR(36))),COUNT(DISTINCT password_hash)
FROM users WHERE email LIKE 'qa-$Run-f-%@example.test';
SELECT 'all_synthetic',COUNT(*),COUNT(DISTINCT email),COUNT(DISTINCT id),SUM(LEFT(password_hash,10)=CONCAT(CHAR(36),'argon2id',CHAR(36))),COUNT(DISTINCT password_hash)
FROM users WHERE email LIKE 'qa-$Run-%@example.test';
"@
    $sql | docker exec -i "$Project-mysql-1" sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -u "$MYSQL_USER" -D "$MYSQL_DATABASE" --batch --skip-column-names' |
        Set-Content -LiteralPath (Join-Path $Raw "persistence-$Run.tsv") -Encoding utf8
    if ($LASTEXITCODE) { throw 'Falló la consulta agregada de persistencia.' }
}
