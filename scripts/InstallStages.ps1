function Read-SiareProvisionJournal {
    if (!(Test-Path -LiteralPath $script:InstallJournal)) { return }
    $journal = [IO.File]::ReadAllText($script:InstallJournal) | ConvertFrom-Json
    if ($journal.project -cnotmatch '^[a-z0-9][a-z0-9_-]+$' -or $journal.instance -cnotmatch '^[a-f0-9]{32}$' -or
        $journal.phase -cnotin @('provisioning', 'provisioned', 'complete') -or $journal.managed -isnot [bool] -or
        ($journal.phase -eq 'provisioning' -and !$journal.managed)) {
        throw 'El registro de aprovisionamiento no es válido. Recupera la configuración original.'
    }
    return $journal
}

function Save-SiareProvisionJournal($Journal) {
    Write-SiareInstallerFile $script:InstallJournal (ConvertTo-Json -InputObject $Journal -Compress)
}

function Get-SiareNewMfaPath([string]$Instance) {
    return Join-Path $env:LOCALAPPDATA ("SIARE/instances/$Instance/identity/totp.key")
}

function Assert-SiareInstallerNetwork {
    $name = $script:SiareProject + '_data'
    $json = docker network inspect --format '{{json .}}' $name
    if ($LASTEXITCODE -ne 0 -or !$json) { throw "Falta la red privada $name. Revisa la instalación antes de crear recursos." }
    $network = ConvertFrom-Json -InputObject $json
    if (!$network.Internal -or $network.Driver -ne 'bridge' -or
        (Get-SiareProperty $network.Labels 'io.siare.instance') -cne $script:SiareInstance -or
        (Get-SiareProperty $network.Labels 'com.docker.compose.project') -cne $script:SiareProject) {
        throw "La red $name pertenece a otra instancia o no es privada."
    }
    if ($network.Containers) {
        $owned = @(Get-SiareContainers)
        foreach ($member in $network.Containers.PSObject.Properties) {
            if (!@($owned | Where-Object { $member.Name.StartsWith($_, [StringComparison]::Ordinal) }).Count) {
                throw "La red de datos $name tiene un contenedor ajeno. Revisa sus conexiones sin eliminar recursos."
            }
        }
    }
}

function Assert-SiareRequiredCredentials($Model) {
    $mysql = $Model.services.mysql.environment
    $mongo = $Model.services.mongo.environment
    $secrets = @($mysql.MYSQL_PASSWORD, $mysql.MYSQL_ROOT_PASSWORD, $mongo.MONGO_PASSWORD,
        $mongo.MONGO_INITDB_ROOT_PASSWORD, $Model.services.redis.environment.REDIS_PASSWORD,
        $Model.services.clickhouse.environment.CLICKHOUSE_PASSWORD, $Model.services.'core-api'.environment.CONTENT_SERVICE_TOKEN)
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($secret in $secrets) {
        if ($secret.Length -lt 32 -or !$seen.Add($secret)) {
            throw 'Hay credenciales de infraestructura cortas o repetidas. Recupera las credenciales originales o sigue el procedimiento de rotación de la instalación.'
        }
    }
}

function Assert-SiareDataContinuity($Model) {
    $keys = @{
        mysql = @('MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_ROOT_PASSWORD')
        mongo = @('MONGO_INITDB_ROOT_USERNAME', 'MONGO_INITDB_ROOT_PASSWORD', 'MONGO_DATABASE', 'MONGO_USER', 'MONGO_PASSWORD')
        redis = @('REDIS_PASSWORD')
        clickhouse = @('CLICKHOUSE_DB', 'CLICKHOUSE_USER', 'CLICKHOUSE_PASSWORD')
    }
    foreach ($service in $keys.Keys) {
        $ids = @(Invoke-SiareCompose ps --all --quiet $service)
        if (!$ids.Count) { continue }
        $running = Get-SiareRuntimeEnvironment $service
        foreach ($key in $keys[$service]) {
            if ($running[$key] -cne $Model.services.$service.environment.$key) {
                throw "$key difiere de la configuración registrada por $service. Restaura los valores originales antes de continuar."
            }
        }
    }
    $core = @(Invoke-SiareCompose ps --all --quiet core-api)
    if ($core.Count) {
        $mount = docker inspect --format '{{json .HostConfig.Mounts}}' $core[0]
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo verificar el montaje persistente de MFA.' }
        $old = @( (ConvertFrom-Json -InputObject $mount) | Where-Object { $_.Target -eq '/run/siare-mfa/totp.key' })
        $new = @($Model.services.'core-api'.volumes | Where-Object { $_.target -eq '/run/siare-mfa/totp.key' })
        if ($old.Count -ne 1 -or $new.Count -ne 1 -or
            (Convert-SiareBindPath $old[0].Source) -ine (Convert-SiareBindPath $new[0].source)) {
            throw 'El montaje MFA configurado difiere del contenedor existente. Restaura la ruta original antes de continuar.'
        }
    }
}

function Convert-SiareBindPath([string]$Path) {
    $normalized = $Path.Replace('\', '/')
    if ($normalized -match '^/(?:run/desktop/mnt/host|host_mnt|mnt)/([a-zA-Z])/(.+)$') {
        return $Matches[1] + ':/' + $Matches[2]
    }
    return $normalized
}

function Test-SiareDataAdministrators {
    try {
        Invoke-SiareCompose exec -T mysql sh -ec 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --user=root --batch --skip-column-names -e "SELECT 1"' | Out-Null
    } catch { throw 'MySQL rechazó la credencial de administración. Recupera el .env original sin reiniciar el volumen.' }
    try {
        Invoke-SiareCompose exec -T mongo mongosh --quiet --eval 'const d=db.getSiblingDB("admin"); d.auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD); if(d.runCommand({connectionStatus:1}).authInfo.authenticatedUsers.length!==1) quit(1)' | Out-Null
    } catch { throw 'MongoDB rechazó la credencial de administración. Recupera el .env original sin reiniciar el volumen.' }
}

function Get-SiareImageRevision([string]$Context) {
    $path = Join-Path $script:InstallRoot $Context
    $git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($git -and (Test-Path -LiteralPath (Join-Path $script:InstallRoot '.git'))) {
        # The updater consumes a committed release. Ignore developer-generated files in the build context.
        $revision = & $git.Source -C $script:InstallRoot rev-parse "HEAD:$Context" 2>$null
        if ($LASTEXITCODE -eq 0) { return $revision }
    }
    $hashes = @(Get-ChildItem -LiteralPath $path -File -Recurse | Where-Object {
        $_.FullName -notmatch '[\\/](?:node_modules|\.next|target|\.venv|__pycache__|dist|\.cache)[\\/]'
    } | Sort-Object FullName | ForEach-Object {
        $_.FullName.Substring($path.Length) + ':' + (Get-FileHash -LiteralPath $_.FullName).Hash
    })
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($script:InstallUtf8.GetBytes(($hashes -join '\n')))).Replace('-', '') }
    finally { $sha.Dispose() }
}

function Get-SiareBuildPlan($Model, [switch]$Update, [switch]$Provisioned) {
    $script:InstallerContexts = [ordered]@{
        'core-api' = 'services/core-api/siare-core'; 'content-ai' = 'services/content-ai'
        'progress-api' = 'services/progress-api'; frontend = 'frontend'
    }
    $script:InstallerImageFile = Join-Path $script:InstallPrivate 'images.json'
    $script:InstallerImages = @{}
    $script:InstallerRevisions = @{}
    if (Test-Path -LiteralPath $script:InstallerImageFile) {
        $record = [IO.File]::ReadAllText($script:InstallerImageFile) | ConvertFrom-Json
        foreach ($entry in $record.PSObject.Properties) { $script:InstallerImages[$entry.Name] = $entry.Value }
    }
    if ($script:SiareActiveDeployment) {
        if ($Update) { throw 'Esta instalación fija imágenes en un manifiesto activo. Usa el procedimiento selectivo de OPERACION_SIARE.md.' }
        return
    }
    foreach ($service in $script:InstallerContexts.Keys) {
        $revision = Get-SiareImageRevision $script:InstallerContexts[$service]
        $image = docker image inspect --format '{{.Id}}' $Model.services.$service.image
        $present = $LASTEXITCODE -eq 0
        $script:InstallerRevisions[$service] = $revision
        $previous = $script:InstallerImages[$service]
        if (!$present -or (($Update -or $Provisioned) -and
            (!$previous -or $previous.revision -cne $revision -or $previous.image -cne $image))) { $service }
    }
}

function Test-SiareInstallerNeedsPull($Model) {
    $images = @($script:SiareDataServices | ForEach-Object { $Model.services.$_.image })
    $images += 'node:24.22.2-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9'
    foreach ($image in $images) {
        docker image inspect --format '{{.Id}}' $image | Out-Null
        if ($LASTEXITCODE -ne 0) { return $true }
    }
    return $false
}

function Build-SiareInstallerImages($Model, [string[]]$Services) {
    $previousLimit = $env:COMPOSE_PARALLEL_LIMIT
    $env:COMPOSE_PARALLEL_LIMIT = '1'
    try {
        foreach ($service in $Services) {
            Write-SiareInstallerStatus "Construyendo $service. En ejecución."
            $image = $Model.services.$service.image
            $old = docker image inspect --format '{{.Id}}' $image
            if ($LASTEXITCODE -eq 0) {
                $rollback = $image.Split(':')[0] + ':rollback-' + $old.Substring(7, 12)
                docker image tag $old $rollback
                if ($LASTEXITCODE -ne 0) { throw "No se pudo conservar la imagen de reversión de $service." }
                Write-SiareInstallerStatus "Reversión de $service conservada en $rollback."
            }
            try { Invoke-SiareCompose build $service | Out-Null }
            catch { throw "Falló la construcción de $service. Revisa el build con docker compose build $service al corregir conectividad o recursos." }
            $id = docker image inspect --format '{{.Id}}' $image
            if ($LASTEXITCODE -ne 0) { throw "No se encontró la imagen construida de $service." }
            $script:InstallerImages[$service] = @{ image = $id; revision = $script:InstallerRevisions[$service] }
            Write-SiareInstallerFile $script:InstallerImageFile (ConvertTo-Json -InputObject $script:InstallerImages -Depth 4)
            Write-SiareInstallerStatus "$service construido. $id"
        }
    } finally { $env:COMPOSE_PARALLEL_LIMIT = $previousLimit }
}

function Initialize-SiareInstallerFeatures($Model) {
    $core = $Model.services.'core-api'.environment
    $flask = $Model.services.'content-ai'.environment
    $progress = $Model.services.'progress-api'.environment
    $settings = Read-SiareInstallerSettings
    $token = [string]$core.PROGRESS_SERVICE_TOKEN
    if ($token -and $progress.PROGRESS_SERVICE_TOKEN -and $progress.PROGRESS_SERVICE_TOKEN -cne $token) {
        throw 'Los tokens de progreso de Spring y Express difieren. Restaura la configuración original.'
    }
    if (!$token -and $progress.PROGRESS_SERVICE_TOKEN) { $token = $progress.PROGRESS_SERVICE_TOKEN }
    if (!$token) {
        if ((Get-SiareProperty $core 'PROGRESS_DELIVERY_ENABLED') -ceq 'true') {
            throw 'La entrega de eventos estaba habilitada. Recupera el token de progreso original.'
        }
        if (![regex]::IsMatch([IO.File]::ReadAllText($script:SiareEnv), '(?m)^PROGRESS_SERVICE_TOKEN=\s*$')) {
            & (Join-Path $PSScriptRoot 'Initialize-SiareProgress.ps1') -EnvPath $script:SiareEnv
        } else {
            # Older .env templates explicitly left this slot empty.
            $settings['PROGRESS_SERVICE_TOKEN'] = New-SiareInstallerSecret
        }
    } elseif (!$core.PROGRESS_SERVICE_TOKEN -or !$progress.PROGRESS_SERVICE_TOKEN) {
        $settings['PROGRESS_SERVICE_TOKEN'] = $token
    }
    if ($progress.PROGRESS_REDIS_URL -cne 'redis://redis:6379' -or
        $progress.REDIS_PASSWORD -cne $Model.services.redis.environment.REDIS_PASSWORD) {
        throw 'Express debe usar el Redis privado y la credencial de esta instancia.'
    }
    if ((Get-SiareProperty $flask 'LEARNING_EXPERIMENTAL_MODEL')) {
        throw 'Flask tiene un modelo experimental seleccionado. Configura el baseline según H7-D.'
    }
    $learningToken = [string]$core.LEARNING_SERVICE_TOKEN
    $pseudonym = [string]$core.LEARNING_PSEUDONYM_KEY
    if ($learningToken -and $flask.LEARNING_SERVICE_TOKEN -and $learningToken -cne $flask.LEARNING_SERVICE_TOKEN) {
        throw 'Los tokens de aprendizaje de Spring y Flask difieren. Restaura la configuración original.'
    }
    if (!$learningToken -and $flask.LEARNING_SERVICE_TOKEN) { $learningToken = $flask.LEARNING_SERVICE_TOKEN }
    if ($core.LEARNING_ENABLED -ceq 'true' -and (!$learningToken -or !$pseudonym)) {
        throw 'Aprendizaje ya estaba habilitado. Recupera su token y su clave de seudonimización.'
    }
    if (!$core.LEARNING_SERVICE_TOKEN -or !$flask.LEARNING_SERVICE_TOKEN) {
        $settings['LEARNING_SERVICE_TOKEN'] = if ($learningToken) { $learningToken } else { New-SiareInstallerSecret }
    }
    if (!$pseudonym) { $settings['LEARNING_PSEUDONYM_KEY'] = New-SiareInstallerSecret }
    if ($core.LEARNING_ENABLED -cne 'true') { $settings['LEARNING_ENABLED'] = 'true' }
    Save-SiareInstallerSettings $settings
}

function Test-SiareInternalFeatures($Model) {
    $core = $Model.services.'core-api'.environment
    $secrets = @($core.PROGRESS_SERVICE_TOKEN, $core.LEARNING_SERVICE_TOKEN, $core.LEARNING_PSEUDONYM_KEY)
    $infra = @($Model.services.mysql.environment.MYSQL_PASSWORD, $Model.services.mysql.environment.MYSQL_ROOT_PASSWORD,
        $Model.services.mongo.environment.MONGO_PASSWORD, $Model.services.mongo.environment.MONGO_INITDB_ROOT_PASSWORD,
        $Model.services.redis.environment.REDIS_PASSWORD, $Model.services.clickhouse.environment.CLICKHOUSE_PASSWORD, $core.CONTENT_SERVICE_TOKEN)
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($value in $infra) { [void]$seen.Add($value) }
    foreach ($value in $secrets) {
        if ($value -cnotmatch '^[!-~]{32,}$' -or !$seen.Add($value)) { throw 'Progreso y aprendizaje requieren credenciales privadas e independientes.' }
    }
    $express = Get-SiareRuntimeEnvironment 'progress-api'
    $flask = Get-SiareRuntimeEnvironment 'content-ai'
    if ($core.PROGRESS_SERVICE_TOKEN -cne $express.PROGRESS_SERVICE_TOKEN -or
        $core.LEARNING_SERVICE_TOKEN -cne $flask.LEARNING_SERVICE_TOKEN -or $core.LEARNING_ENABLED -cne 'true') {
        throw 'Spring no comparte las credenciales correctas con Express y Flask. Revisa los overlays.'
    }
    $progressProbe = @'
const assert = require('node:assert/strict');
const id = require('node:crypto').randomUUID();
const base = 'http://127.0.0.1:3001/internal/v1';
const scoped = '/students/' + id;
const subject = '?subjectId=' + id;
(async () => {
  const req = async path => {
    const response = await fetch(base + path, { headers: { Authorization: 'Bearer ' + process.env.PROGRESS_SERVICE_TOKEN, 'X-Request-Id': id }, signal: AbortSignal.timeout(10000) });
    assert(response.ok);
    return response.json();
  };
  assert((await req('/cache/metrics')).redisReady);
  assert.equal((await req(scoped + '/progress' + subject)).schemaVersion, 1);
  assert.equal((await req(scoped + '/indicators' + subject + '&from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z')).schemaVersion, 1);
})().catch(() => process.exit(1));
'@
    try { Invoke-SiareCompose exec -T progress-api node -e $progressProbe | Out-Null }
    catch { throw 'Express no confirmó Redis autenticado y las consultas de progreso e indicadores. La instalación no activó el outbox.' }
    $learningProbe = @'
import json, os, urllib.request, urllib.error, uuid
identity = str(uuid.uuid4())
body = dict(requestId=identity, studentId=identity, subjectId=identity, schemaVersion=1,
            modelVersion='baseline-error-rate-v1', maxRecommendations=1, observations=[])
request = urllib.request.Request('http://127.0.0.1:5000/internal/v1/learning/analyses',
    json.dumps(body).encode(), {'Content-Type': 'application/json', 'X-Request-Id': identity,
                               'Authorization': 'Bearer ' + os.environ['LEARNING_SERVICE_TOKEN']})
try:
    urllib.request.urlopen(request, timeout=10)
    raise RuntimeError('Empty observations must produce insufficient evidence')
except urllib.error.HTTPError as error:
    result = json.load(error)
    assert error.code == 422 and result['requestId'] == identity
    assert result['modelVersion'] == body['modelVersion'] and result['insufficientEvidence']
    assert result['minimumObservations'] >= 1 and 0 < result['successThreshold'] <= 1
'@
    try { Invoke-SiareCompose exec -T content-ai python -c $learningProbe | Out-Null }
    catch { throw 'Flask no confirmó el contrato de aprendizaje con el baseline y una muestra vacía.' }
    Write-SiareInstallerStatus 'Express confirmó progreso, indicadores y Redis. Flask confirmó el baseline sin guardar intentos.'
}

function Enable-SiareProgressDelivery($Model) {
    if ($Model.services.'core-api'.environment.PROGRESS_DELIVERY_ENABLED -ceq 'true') { return }
    $settings = Read-SiareInstallerSettings
    $settings['PROGRESS_DELIVERY_ENABLED'] = 'true'
    Save-SiareInstallerSettings $settings
}

function Test-SiareFlyway {
    $sql = "SELECT CONCAT(version,':',success) FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank;"
    try {
        $result = @(Invoke-SiareCompose exec -T mysql sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -u"$MYSQL_USER" -D"$MYSQL_DATABASE" --batch --skip-column-names -e "$1"' sh $sql)
    } catch { throw 'No se pudo consultar el historial Flyway de MySQL.' }
    if (($result -join ',') -cne '1:1,2:1,3:1,4:1,5:1,6:1,7:1,8:1') { throw 'El historial Flyway no confirma V1 a V8 aplicadas con éxito.' }
    Write-SiareInstallerStatus 'Flyway V1–V8 verificadas en MySQL.'
}

function Test-SiareRunningFeatures($Model) {
    $core = Get-SiareRuntimeEnvironment 'core-api'
    $names = @('PROGRESS_DELIVERY_ENABLED', 'PROGRESS_SERVICE_TOKEN', 'LEARNING_ENABLED', 'LEARNING_SERVICE_TOKEN', 'LEARNING_PSEUDONYM_KEY')
    if ((Get-SiareProviderState $Model 'Gemini') -eq 'active') { $names += 'DRAFT_GENERATION_ENABLED', 'DRAFT_SERVICE_TOKEN' }
    foreach ($name in $names) {
        if ($core[$name] -cne $Model.services.'core-api'.environment.$name) { throw "Spring no arrancó con la configuración esperada de $name." }
    }
    $request = [Guid]::NewGuid().ToString()
    $probe = @'
exec 3<>/dev/tcp/progress-api/3001
printf 'GET /internal/v1/cache/metrics HTTP/1.1\r\nHost: progress-api\r\nConnection: close\r\nX-Request-Id: %s\r\nAuthorization: Bearer %s\r\n\r\n' "$1" "$PROGRESS_SERVICE_TOKEN" >&3
IFS= read -r -t 8 status <&3
[[ "$status" == HTTP/*" 200 "* ]]
exec 4<>/dev/tcp/content-ai/5000
printf 'GET /health HTTP/1.1\r\nHost: content-ai\r\nConnection: close\r\n\r\n' >&4
IFS= read -r -t 8 status <&4
[[ "$status" == HTTP/*" 200 "* ]]
'@
    try { Invoke-SiareCompose exec -T core-api timeout 20 bash -ec $probe bash $request | Out-Null }
    catch { throw 'La red privada de Spring no confirmó el acceso autenticado a Express y la salud de Flask.' }
    Write-SiareInstallerStatus 'Spring utiliza la configuración verificada del outbox y del aprendizaje adaptativo.'
}

function Write-SiareInstallerInventory {
    $git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($git -and (Test-Path -LiteralPath (Join-Path $script:InstallRoot '.git'))) {
        $revision = & $git.Source -C $script:InstallRoot rev-parse --abbrev-ref HEAD 2>$null
        $commit = & $git.Source -C $script:InstallRoot rev-parse HEAD 2>$null
        if ($LASTEXITCODE -eq 0) { Write-SiareInstallerStatus "Rama $revision. Commit $commit." }
    }
    foreach ($service in @($script:SiareDataServices + $script:SiareAppServices)) {
        $id = Invoke-SiareCompose ps --quiet $service
        $record = docker inspect --format '{{.Id}} {{.Image}} {{.State.Health.Status}}' $id
        if ($LASTEXITCODE -ne 0) { throw "No se pudo registrar el inventario de $service." }
        Write-SiareInstallerStatus "$service $record"
    }
}
