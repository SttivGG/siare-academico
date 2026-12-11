param([ValidateSet('Data','Core','Snapshot','Stop')] [string]$Action,
      [ValidateRange(128,384)] [int]$Pids = 128)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$Lab = Join-Path $Root '.local/qa-audit-v100'
$Source = Join-Path $Lab 'src'
$Project = 'siare-qa-v100-20261203'
$EnvFile = Join-Path $Lab 'lab.env'
$NodeImage = '01d566e8d94d'
function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker devolvió $LASTEXITCODE." }
}
if ($Action -eq 'Data') {
    if (Test-Path $EnvFile) { throw 'Ya existe el laboratorio. Usa sus datos o elige otro identificador.' }
    $mfa = Join-Path $Lab 'totp.key'
    [IO.File]::WriteAllText($mfa, [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))
    $settings = @(
        "COMPOSE_PROJECT_NAME=$Project", "SIARE_INSTANCE_ID=$Project", 'MYSQL_DATABASE=qa_identity',
        'MYSQL_USER=qa_service', "MYSQL_PASSWORD=$([guid]::NewGuid().ToString('N'))",
        "MYSQL_ROOT_PASSWORD=$([guid]::NewGuid().ToString('N'))", 'MONGO_ROOT_USER=qa_root',
        "MONGO_ROOT_PASSWORD=$([guid]::NewGuid().ToString('N'))", 'MONGO_DATABASE=qa_content', 'MONGO_USER=qa_service',
        "MONGO_PASSWORD=$([guid]::NewGuid().ToString('N'))", "REDIS_PASSWORD=$([guid]::NewGuid().ToString('N'))",
        'CLICKHOUSE_DB=qa_analytics', 'CLICKHOUSE_USER=qa_service', "CLICKHOUSE_PASSWORD=$([guid]::NewGuid().ToString('N'))",
        "CONTENT_SERVICE_TOKEN=$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))",
        "H2B1_MFA_KEY_FILE=$($mfa.Replace('\','/'))", 'APP_ORIGIN=http://frontend:3000'
    )
    [IO.File]::WriteAllLines($EnvFile, [string[]]$settings)
    Invoke-Docker network create --internal --label "io.siare.instance=$Project" "${Project}_data"
    foreach ($volume in @('mysql-data','mongo-data','mongo-config','redis-data','jwt-keys')) {
        Invoke-Docker volume create --label "io.siare.instance=$Project" "${Project}_$volume"
    }
    $keyGenerator = @'
const {generateKeyPairSync}=require('node:crypto'), fs=require('node:fs');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:3072,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
for(const [name, key] of Object.entries({private:privateKey,public:publicKey})) {
  const path=`/keys/${name}.pem`; fs.writeFileSync(path,key,{mode:0o400,flag:'wx'}); fs.chownSync(path,10001,10001);
}
'@
    Invoke-Docker run --rm --pull never --network none --memory 128m --cpus .5 --pids-limit 32 --mount "type=volume,source=${Project}_jwt-keys,target=/keys" $NodeImage node -e $keyGenerator
    Invoke-Docker compose -p $Project --env-file $EnvFile -f (Join-Path $Source 'compose.datos.yml') up -d --no-build --pull never --wait --wait-timeout 200 mysql mongo redis
}
if ($Action -eq 'Core') {
    $Jar = Join-Path $Lab 'scratch/core/siare-core-0.0.1-SNAPSHOT.jar'
    if (!(Test-Path $Jar)) { throw 'Falta el JAR compilado desde la etiqueta.' }
    $override = Join-Path $Lab 'isolated.yml'
    @"
services:
  core-api:
    image: siare-direct-core:1452a83029aa3ef30abb6aa0c17e8e0a4f3f7b98
    ports: !reset []
    networks: !override [data]
    volumes:
      - type: bind
        source: '$($Jar.Replace('\','/'))'
        target: /app/app.jar
        read_only: true
    pids_limit: $Pids
    read_only: true
    tmpfs: [/tmp:size=100m]
"@ | Set-Content -LiteralPath $override -Encoding utf8
    Invoke-Docker compose -p $Project --env-file $EnvFile -f (Join-Path $Source 'compose.apps.yml') -f $override up -d --no-build --pull never --no-deps --wait --wait-timeout 200 core-api
}
if ($Action -in @('Snapshot','Stop')) {
    $ids = @(Invoke-Docker ps -aq --filter "label=com.docker.compose.project=$Project")
    if ($ids.Count) {
        if ($Action -eq 'Stop') { Invoke-Docker stop --time 30 @ids }
        else { Invoke-Docker inspect --format '{{.Name}} {{.Id}} {{.Image}} {{.RestartCount}} {{.State.Status}} {{.State.Health.Status}}' @ids }
    }
}
