[CmdletBinding()]
param([string]$InstallationRoot = (Split-Path -Parent $PSScriptRoot))

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $InstallationRoot).Path
if (!(Test-Path -LiteralPath (Join-Path $root 'compose.apps.yml'))) {
    throw 'La ruta indicada no contiene una instalación de SIARE.'
}
$directory = Join-Path $root '.local/h8-a-kids/secrets'
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$generator = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach ($name in @('partition-key', 'jwt', 'mongo-root', 'mongo-password')) {
        $path = Join-Path $directory $name
        if (Test-Path -LiteralPath $path) {
            if ([IO.File]::ReadAllText($path) -cnotmatch '^[a-f0-9]{64}$') {
                throw "El secreto Kids $name no se puede reutilizar."
            }
            continue
        }
        $bytes = New-Object 'byte[]' 32
        $generator.GetBytes($bytes)
        $hex = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $file = [IO.File]::Open($path, [IO.FileMode]::CreateNew)
        try {
            $encoded = [Text.Encoding]::ASCII.GetBytes($hex)
            $file.Write($encoded, 0, $encoded.Length)
        } finally { $file.Dispose() }
    }
} finally { $generator.Dispose() }
Write-Host 'Secretos dedicados de SIARE Kids disponibles.'
