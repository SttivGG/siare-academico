#Requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Prepare','Flask','Core','Frontend','Persist','Rollback')][string]$Phase,
    [string]$InstallationRoot = (Join-Path $PSScriptRoot '../../..'),
    [string]$GeminiEnvFile,
    [ValidatePattern('^gemini-[a-z0-9][a-z0-9.-]{0,90}$')][string]$GeminiModel = 'gemini-3.5-flash-lite',
    [string]$FlaskRevision,
    [string]$SpringRevision,
    [string]$FrontendRevision,
    [string]$MigrationEvidence
)
. (Join-Path $PSScriptRoot 'Common.ps1') -InstallationRoot $InstallationRoot
$project = $script:SiareProject
$root = $script:SiareRoot
$worktree = Split-Path $PSScriptRoot -Parent
$relative = '.local/deployment-h7e'
$target = Join-Path $root $relative
$active = Join-Path $root '.local/active-deployment.json'
$previous = Join-Path $target 'previous.json'
$next = Join-Path $target 'next.json'
$beforePath = Join-Path $target 'before.json'
$changed = @('content-ai', 'core-api', 'frontend')
$allServices = @($script:SiareDataServices + $script:SiareAppServices)
$historyQuery = 'SELECT version,checksum,success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank;'
$outboxQuery = 'SELECT event_id,attempt_id,status FROM academic_attempt_outbox ORDER BY event_id;'

function Docker {
    if ($MyInvocation.ExpectingInput) { $input | & docker.exe @args }
    else { & docker.exe @args }
    if ($LASTEXITCODE -ne 0) { throw 'Falló un control de Docker.' }
}
function Write-Json($Value, [string]$Path) {
    $Value | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $Path -Encoding utf8
}
function Read-Json([string]$Path) { Get-Content -Raw -LiteralPath $Path | ConvertFrom-Json }
function Build-Model($Manifest) {
    $model = @('--project-name', $project, '--project-directory', $root, '--env-file', $script:SiareEnv,
        '--env-file', (Join-Path $root $Manifest.envFile), '-f', (Join-Path $root 'compose.datos.yml'),
        '-f', (Join-Path $root $Manifest.applicationCompose))
    foreach ($file in $Manifest.overrides) { $model += @('-f', (Join-Path $root $file)) }
    $model
}
function Read-Inventory {
    $services = [ordered]@{}
    foreach ($service in $allServices) {
        $values = (Docker inspect --format '{{.Id}}|{{.Image}}|{{.Config.Image}}|{{.State.Health.Status}}' "$project-$service-1").Split('|')
        $services[$service] = @{ id=$values[0]; image=$values[1]; ref=$values[2]; health=$values[3] }
    }
    $services
}
function Read-Sql([string]$Query) {
    $Query | Docker exec -i "$project-mysql-1" sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -u"$MYSQL_USER" -D"$MYSQL_DATABASE" --batch --raw --skip-column-names'
}
function Set-ActiveManifest([string]$Path) {
    $temporary = "$active.h7e-new"
    [IO.File]::Copy($Path, $temporary, $true)
    [IO.File]::Replace($temporary, $active, [NullString]::Value)
}
function Activate($Model, [string]$Service) {
    Docker compose @Model up -d --no-deps --no-build --pull never --wait --wait-timeout 180 $Service
}
function Confirm-Service($Manifest, [string]$Service) {
    $actual = Docker inspect --format '{{.Image}}|{{.State.Health.Status}}' "$project-$Service-1"
    if ($actual -cne ($Manifest.images.$Service + '|healthy')) { throw "Imagen o salud incorrecta en $Service." }
}

function Backup-MySql($Before) {
    $dump = Join-Path $target ('mysql-pre-v6-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sql')
    if (Test-Path -LiteralPath $dump) { throw 'Ya existe el respaldo para este instante.' }
    & docker.exe exec "$project-mysql-1" sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump --protocol=TCP -h127.0.0.1 -u"$MYSQL_USER" --single-transaction --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --databases "$MYSQL_DATABASE"' > $dump
    if ($LASTEXITCODE -or (Get-Item -LiteralPath $dump).Length -eq 0) { throw 'El respaldo MySQL quedó incompleto.' }
    $hash = (Get-FileHash -LiteralPath $dump).Hash
    $verify = 'siare-h7e-backup-check-' + [Guid]::NewGuid().ToString('N').Substring(0,12)
    $savedPassword = $env:MYSQL_ROOT_PASSWORD
    try {
        $env:MYSQL_ROOT_PASSWORD = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        $run = @('run','-d','--rm','--name',$verify,'--network','none','--memory','768m',
            '--tmpfs','/var/lib/mysql:rw,size=512m','-e','MYSQL_ROOT_PASSWORD',
            '--mount',"type=bind,source=$dump,target=/backup.sql,readonly",$Before.services.mysql.image)
        Docker @run | Out-Null
    } finally { $env:MYSQL_ROOT_PASSWORD = $savedPassword }
    try {
        $ready = $false
        $limit = (Get-Date).AddMinutes(3)
        do {
            & docker.exe exec $verify sh -ec 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -h127.0.0.1 -uroot --execute="SELECT 1"' *> $null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
            Start-Sleep -Seconds 2
        } while ((Get-Date) -lt $limit)
        if (!$ready) { throw 'El MySQL aislado para verificar el respaldo no inició.' }
        & docker.exe exec $verify sh -ec 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --binary-mode < /backup.sql' *> $null
        if ($LASTEXITCODE) { throw 'No se pudo restaurar el respaldo en MySQL sin red.' }
        $db = Get-SiareSetting 'MYSQL_DATABASE'
        if ($db -cnotmatch '^[A-Za-z0-9_]+$') { throw 'Identificador MySQL inválido.' }
        $restored = $historyQuery | Docker exec -i -e "H7E_VERIFY_DB=$db" $verify sh -ec 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -D"$H7E_VERIFY_DB" --batch --raw --skip-column-names'
        if (Compare-Object @($Before.flyway) @($restored)) { throw 'El historial restaurado difiere del V5 habitual.' }
        $counts = 'SELECT (SELECT COUNT(*) FROM users),(SELECT COUNT(*) FROM subjects),(SELECT COUNT(*) FROM academic_attempts),(SELECT COUNT(*) FROM academic_attempt_outbox);' |
            Docker exec -i -e "H7E_VERIFY_DB=$db" $verify sh -ec 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -D"$H7E_VERIFY_DB" --batch --raw --skip-column-names'
        if ($counts -cnotmatch '^[0-9]+(\t[0-9]+){3}$' -or $hash -cne (Get-FileHash -LiteralPath $dump).Hash) {
            throw 'El respaldo restaurado o su hash no es válido.'
        }
        Write-Json @{file=(Split-Path $dump -Leaf); sha256=$hash; bytes=(Get-Item -LiteralPath $dump).Length; restored=$true; flyway=$restored; counts=$counts} (Join-Path $target 'backup.json')
        'Respaldo MySQL restaurado y verificado en un contenedor sin red.'
    } finally {
        Docker stop $verify | Out-Null
    }
}

if ($Phase -eq 'Prepare') {
    Assert-SiareDocker
    Assert-SiareOwnership
    Assert-SiareExclusiveVolumes
    Assert-SiareDeploymentImages
    $old = $script:SiareActiveDeployment
    if (!$old -or $old.envFile -notlike '.local/deployment-h7d/*' -or (Test-Path -LiteralPath $target)) {
        throw 'Se requiere el manifiesto H7-D activo y una preparación H7-E nueva.'
    }
    $before = Read-Inventory
    if (@($before.Values | Where-Object { $_.health -ne 'healthy' }).Count) { throw 'Los nueve servicios previos deben estar saludables.' }
    $flyway = @(Read-Sql $historyQuery)
    if ($flyway.Count -ne 5 -or @($flyway -cnotmatch '^[1-5]\t-?[0-9]+\t1$').Count) { throw 'Flyway V1–V5 no está listo.' }
    $events = @(Read-Sql $outboxQuery)
    if (@($events -cnotmatch '\tDELIVERED$').Count) { throw 'Quedan eventos anteriores pendientes.' }
    $file = Get-Item -LiteralPath $GeminiEnvFile
    $entries = @(Get-Content -LiteralPath $file.FullName | Where-Object { $_ -match '^\s*(?:export\s+)?GEMINI_API_KEY\s*=' })
    if ($entries.Count -ne 1) { throw 'Se requiere una entrada GEMINI_API_KEY en el archivo privado.' }
    $key = ($entries[0] -replace '^\s*(?:export\s+)?GEMINI_API_KEY\s*=','').Trim().Trim([char]34,[char]39)
    if ($key -cnotmatch '^[\x21-\x7e]{20,200}$') { throw 'Entrada GEMINI_API_KEY inválida.' }

    $revisions = @($FlaskRevision, $SpringRevision, $FrontendRevision)
    $images = [ordered]@{ 'progress-api' = $before['progress-api'].image }
    $overlay = [ordered]@{}
    for ($i = 0; $i -lt $changed.Count; $i++) {
        $service = $changed[$i]
        $revision = $revisions[$i]
        if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw "Se necesita el commit completo de $service." }
        $ref = "siare-h7e-$($service):$revision"
        $actual = (Docker image inspect --format '{{.Id}}|{{index .Config.Labels "org.opencontainers.image.revision"}}' $ref).Split('|')
        if ($actual[1] -cne $revision -or $actual[0] -ceq $before[$service].image) { throw "Candidata incorrecta para $service." }
        $images[$service] = $actual[0]
        $overlay[$service] = @{ image=$ref }
        $rollbackTag = "siare-h7e-rollback-$service" + ':' + $before[$service].image.Substring(7,12)
        Docker image tag $before[$service].image $rollbackTag
        $before[$service].rollback = $rollbackTag
    }
    $acl = Get-Acl -LiteralPath (Join-Path $root '.local/deployment-h7d')
    if (!$acl.AreAccessRulesProtected) { throw 'El overlay anterior debe tener ACL privada.' }
    New-Item -Path $target -ItemType Directory | Out-Null
    Set-Acl -LiteralPath $target -AclObject $acl
    if ((Get-Acl -LiteralPath $target).Sddl -cne $acl.Sddl) { throw 'ACL privada divergente.' }
    Copy-Item -LiteralPath $active -Destination $previous
    [IO.File]::WriteAllText((Join-Path $target 'gemini.env'), "GEMINI_API_KEY=$key" + [Environment]::NewLine)
    $priorEnv = [IO.File]::ReadAllText((Join-Path $root $old.envFile))
    if ($priorEnv -match '(?m)^(?:DRAFT_|GEMINI_)') { throw 'El overlay previo ya define generación.' }
    $serviceToken = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
    $additions = @('DRAFT_GENERATION_ENABLED=true',"DRAFT_SERVICE_TOKEN=$serviceToken",'') -join [Environment]::NewLine
    [IO.File]::WriteAllText((Join-Path $target 'drafts.env'), $priorEnv.TrimEnd() + [Environment]::NewLine + $additions)
    $draftToken = '$' + '{DRAFT_SERVICE_TOKEN:?Required}'
    $overlay['content-ai'].environment = @{ DRAFT_SERVICE_TOKEN=$draftToken; GEMINI_MODEL=$GeminiModel }
    $overlay['content-ai'].env_file = @(@{ path=(Join-Path $target 'gemini.env'); format='raw' })
    $overlay['content-ai'].networks = @{ data=@{}; gemini_egress=@{ gw_priority=1 } }
    $overlay['core-api'].environment = @{
        DRAFT_GENERATION_ENABLED=('$' + '{DRAFT_GENERATION_ENABLED:?Required}'); DRAFT_SERVICE_TOKEN=$draftToken
    }
    Write-Json @{
        services=$overlay
        networks=@{ gemini_egress=@{ driver='bridge'; labels=@{ 'io.siare.instance'=('$' + '{SIARE_INSTANCE_ID:?Required}') } } }
    } (Join-Path $target 'drafts.compose.json')
    $new = @{ envFile="$relative/drafts.env"; applicationCompose=$old.applicationCompose
        overrides=@($old.overrides) + "$relative/drafts.compose.json"; images=$images }
    Write-Json $new $next
    Write-Json @{ services=$before; flyway=$flyway; envHash=(Get-FileHash -LiteralPath $script:SiareEnv).Hash; model=$GeminiModel } $beforePath
    $events | Set-Content -LiteralPath (Join-Path $target 'outbox-before.tsv') -Encoding utf8
    $oldModel = Build-Model $old
    $newModel = Build-Model $new
    Docker compose @newModel config --quiet
    $oldHashes = @(Docker compose @oldModel config '--hash=*' | Where-Object { ($_ -split '\s+')[0] -notin $changed })
    $newHashes = @(Docker compose @newModel config '--hash=*' | Where-Object { ($_ -split '\s+')[0] -notin $changed })
    if (Compare-Object $oldHashes $newHashes) { throw 'La candidata afectaría servicios ajenos a H7-E.' }
    'Manifiesto preparado. Referencias de reversión verificadas.'
    return
}

$old = Read-Json $previous
$new = Read-Json $next
$before = Read-Json $beforePath
$oldModel = Build-Model $old
$model = Build-Model $new

if ($Phase -eq 'Rollback') {
    foreach ($svc in @('frontend', 'core-api', 'content-ai')) {
        if ((Docker inspect --format '{{.Image}}' "$project-$svc-1") -ceq $before.services.$svc.image) { continue }
        if ((Docker image inspect --format '{{.Id}}' $before.services.$svc.ref) -cne $before.services.$svc.image) {
            throw "Referencia de reversión divergente: $svc."
        }
        Activate $oldModel $svc
    }
    Set-ActiveManifest $previous
    'Reversión H7-D aplicada. Se conservaron las migraciones y sus datos.'
    return
}

if ($Phase -eq 'Flask') {
    if ($FlaskRevision -or $PSBoundParameters.ContainsKey('GeminiModel')) {
        $overlayPath = Join-Path $target 'drafts.compose.json'
        $overlay = Read-Json $overlayPath
        if ($FlaskRevision) {
            if ($FlaskRevision -cnotmatch '^[0-9a-f]{40}$') { throw 'Revisión Flask inválida.' }
            $reference = "siare-h7e-content-ai:$FlaskRevision"
            $image = (Docker image inspect --format '{{.Id}}|{{index .Config.Labels "org.opencontainers.image.revision"}}' $reference).Split('|')
            if ($image[1] -cne $FlaskRevision) { throw 'La revisión Flask no coincide con la imagen.' }
            $overlay.services.'content-ai'.image = $reference
            $new.images.'content-ai' = $image[0]
        }
        if ($PSBoundParameters.ContainsKey('GeminiModel')) {
            $overlay.services.'content-ai'.environment.GEMINI_MODEL = $GeminiModel
            $before.model = $GeminiModel
            Write-Json $before $beforePath
        }
        Write-Json $overlay $overlayPath
        Write-Json $new $next
        Docker compose @model config --quiet
    }
    try {
        Activate $model 'content-ai'
        Confirm-Service $new 'content-ai'
        Docker exec "$project-content-ai-1" python -c 'from app.generative.gemini_service import GeminiService; client=GeminiService.from_environment(); client.check_model(); print("Gemini disponible: " + client.model)'
        $probe = Join-Path $worktree '.cache/h7d/flask-probe.py'
        if (Test-Path -LiteralPath $probe) { Get-Content -Raw -LiteralPath $probe | Docker exec -i "$project-content-ai-1" python - }
        Write-Json @{ model=$before.model; status='available'; image=$new.images.'content-ai' } (Join-Path $target 'gemini-model.json')
    } catch {
        Activate $oldModel 'content-ai'
        throw
    }
    return
}

if ($Phase -eq 'Core') {
    Confirm-Service $new 'content-ai'
    if (!(Test-Path -LiteralPath (Join-Path $target 'gemini-model.json'))) { throw 'Falta la disponibilidad de Gemini desde content-ai.' }
    $migration = 'services/core-api/siare-core/src/main/resources/db/migration/V6__academic_drafts.sql'
    $test = Read-Json (Join-Path $MigrationEvidence 'run.json')
    $hashes = Read-Json (Join-Path $MigrationEvidence $test.sourceHashes)
    if (@($hashes | Where-Object { $_.path -ceq $migration -and $_.sha256 -ceq (Get-FileHash -LiteralPath (Join-Path $worktree $migration)).Hash }).Count -ne 1) {
        throw 'V6 difiere de la prueba MySQL aislada.'
    }
    $previousHistory = @(Read-Sql $historyQuery)
    if ($previousHistory.Count -lt 5 -or (Compare-Object $previousHistory[0..4] @($before.flyway))) {
        throw 'Flyway V1–V5 cambió desde la preparación.'
    }
    if ($previousHistory.Count -eq 5) {
        Backup-MySql $before
    } elseif ($previousHistory.Count -eq 6 -and $previousHistory[5] -cmatch '^6\t-?[0-9]+\t1$') {
        $backup = Read-Json (Join-Path $target 'backup.json')
        if (!$backup.restored -or (Get-FileHash -LiteralPath (Join-Path $target $backup.file)).Hash -cne $backup.sha256) {
            throw 'El respaldo verificado previo a V6 no está disponible.'
        }
    } else {
        throw 'Flyway tiene migraciones inesperadas.'
    }
    Activate $model 'core-api'
    Confirm-Service $new 'core-api'
    $history = @(Read-Sql $historyQuery)
    if ($history.Count -ne 6 -or $history[5] -cnotmatch '^6\t-?[0-9]+\t1$' -or (Compare-Object $history[0..4] @($before.flyway))) {
        throw 'Flyway V6 no quedó aplicado correctamente.'
    }
    $history
    return
}

if ($Phase -eq 'Frontend') {
    Confirm-Service $new 'content-ai'
    Confirm-Service $new 'core-api'
    Activate $model 'frontend'
    Confirm-Service $new 'frontend'
    return
}

$after = Read-Inventory
foreach ($svc in $allServices) {
    if ($after[$svc].health -ne 'healthy') { throw "$svc no está saludable." }
    if ($svc -in $changed) {
        Confirm-Service $new $svc
    } elseif ($after[$svc].id -cne $before.services.$svc.id -or $after[$svc].image -cne $before.services.$svc.image) {
        throw "Cambió un servicio ajeno a H7-E: $svc."
    }
}
$version = @(Read-Sql $historyQuery)
if ($version.Count -ne 6 -or $version[5] -cnotmatch '^6\t-?[0-9]+\t1$' -or (Compare-Object $version[0..4] @($before.flyway))) { throw 'Historial Flyway divergente.' }
$previousEvents = @(Get-Content -LiteralPath (Join-Path $target 'outbox-before.tsv'))
$events = @(Read-Sql $outboxQuery)
if (@($events -cnotmatch '\tDELIVERED$').Count -or @(Compare-Object $previousEvents $events | Where-Object SideIndicator -eq '<=').Count) {
    throw 'El outbox contiene un evento previo cambiado o una entrega pendiente.'
}
if ((Get-FileHash -LiteralPath $script:SiareEnv).Hash -cne $before.envHash) { throw 'Cambió el .env habitual.' }
if (@(Docker ps -q --filter 'label=com.docker.compose.project=siare-h7c-recovery').Count) { throw 'Recovery está activo.' }
Write-Json @{ services=$after; flyway=$version; previousEvents=$previousEvents.Count; delivered=$events.Count; model=$before.model } (Join-Path $target 'after.json')
Set-ActiveManifest $next
"Manifiesto persistido. Nueve servicios saludables, $($events.Count) eventos entregados."
