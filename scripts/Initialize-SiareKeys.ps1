[CmdletBinding()]
param([switch]$VerifyOnly, [switch]$RecoverPublicKey)

. (Join-Path $PSScriptRoot 'Common.ps1')
Assert-SiareDocker
Assert-SiareOwnership
if ($RecoverPublicKey) {
    $journal = Get-Content -Raw -LiteralPath (Join-Path $script:SiareRoot '.local/installer/provision.json') | ConvertFrom-Json
    if ($VerifyOnly -or $journal.instance -cne $script:SiareInstance -or $journal.project -cne $script:SiareProject -or
        $journal.phase -cne 'provisioning' -or @(Get-SiareContainers).Count -gt 0) {
        throw 'La recuperación de la clave pública se admite durante el aprovisionamiento registrado sin contenedores.'
    }
}
$volume = "${script:SiareProject}_jwt-keys"
Assert-SiareVolume $volume
# Only this project's dedicated key volume is mounted. Keys never enter the repository or image.
$generator = @'
const fs = require('node:fs');
const crypto = require('node:crypto');
const priv = '/keys/private.pem', pub = '/keys/public.pem';
const action = process.argv[1];
const verifyOnly = action === 'verify';
function publish(path, key) {
  const temporary = '/keys/.provision-' + crypto.randomUUID();
  try {
    fs.writeFileSync(temporary, key, {flag:'wx', mode:0o400});
    fs.linkSync(temporary, path);
  } finally {
    fs.rmSync(temporary, {force:true});
  }
}
if (fs.existsSync(pub) && !fs.existsSync(priv)) throw Error('Falta la clave privada; recupera el respaldo.');
if (fs.existsSync(priv) && !fs.existsSync(pub) && action !== 'recover') throw Error('Par de claves incompleto; recupera el respaldo.');
if (!fs.existsSync(priv)) {
  if (verifyOnly) throw Error('Faltan las claves RSA; recupera el respaldo.');
  const pair = crypto.generateKeyPairSync('rsa', {modulusLength:3072, publicKeyEncoding:{type:'spki',format:'pem'}, privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  publish(priv, pair.privateKey);
}
const derived = crypto.createPublicKey(fs.readFileSync(priv)).export({type:'spki',format:'pem'});
if (!fs.existsSync(pub)) publish(pub, derived);
const publicKey = crypto.createPublicKey(fs.readFileSync(pub)).export({type:'spki',format:'pem'});
if (derived !== publicKey) throw Error('Par de claves RSA inconsistente.');
if (!verifyOnly) for (const path of [priv,pub]) { fs.chownSync(path,10001,10001); fs.chmodSync(path,0o400); }
console.log('OK: claves RSA persistentes preparadas; no se expuso su contenido.');
'@
$mode = if ($VerifyOnly) { ',readonly' } else { '' }
$action = if ($VerifyOnly) { 'verify' } elseif ($RecoverPublicKey) { 'recover' } else { 'provision' }
& docker run --rm --network none --mount "type=volume,source=$volume,target=/keys$mode" node:24.22.2-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 node -e $generator $action
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron preparar las claves RSA.' }
