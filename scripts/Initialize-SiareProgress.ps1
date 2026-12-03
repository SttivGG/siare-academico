[CmdletBinding(SupportsShouldProcess)]
param([string]$EnvPath = (Join-Path (Split-Path -Parent $PSScriptRoot) '.env'))

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$path = (Resolve-Path -LiteralPath $EnvPath).Path
if (!$PSCmdlet.ShouldProcess($path, 'Configurar variables internas de progreso')) { return }

# Hold an exclusive lock so concurrent invocations cannot choose different credentials.
$stream = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
$encoding = New-Object Text.UTF8Encoding($false, $true)
try {
    $reader = [IO.StreamReader]::new($stream, $encoding, $true, 1024, $true)
    try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }

    $assignments = @{}
    foreach ($line in ($content -split '\r?\n')) {
        if ($line -cmatch '^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$') {
            $name = $Matches[1]
            $value = $Matches[2]
            if (!$assignments.ContainsKey($name)) { $assignments[$name] = @() }
            $assignments[$name] += $value
        }
    }

    $redis = @($assignments['REDIS_PASSWORD'])
    if ($redis.Count -ne 1 -or [string]::IsNullOrWhiteSpace($redis[0]) -or $redis[0] -in @("''", '""')) {
        throw 'Se requiere la credencial REDIS_PASSWORD existente y no ambigua.'
    }

    $defaults = [ordered]@{
        PROGRESS_SERVICE_TOKEN = ''
        PROGRESS_REDIS_URL = 'redis://redis:6379'
        PROGRESS_CACHE_TTL_SECONDS = '60'
        PROGRESS_DELIVERY_ENABLED = 'false'
    }
    $newLines = @()
    foreach ($name in $defaults.Keys) {
        if ($assignments.ContainsKey($name)) {
            $values = $assignments[$name]
            if ($values.Count -ne 1 -or [string]::IsNullOrWhiteSpace($values[0])) {
                throw "Variable existente vacía o ambigua: $name."
            }
            if ($name -eq 'PROGRESS_SERVICE_TOKEN') {
                # The initializer emits base16, but a preconfigured visible-ASCII token is also accepted.
                $token = $values[0].Trim('"', "'")
                if ($token -cnotmatch '^[!-~]{32,}$' -or $token.Contains('$')) { throw 'Credencial de progreso inválida.' }
                foreach ($other in $assignments.Keys) {
                    if ($other -eq $name -or $other -notmatch 'TOKEN|SECRET|PASSWORD|(?:JWT|MFA).*KEY') { continue }
                    foreach ($candidate in $assignments[$other]) {
                        if ($token -ceq $candidate.Trim('"', "'")) { throw 'La credencial de progreso debe ser independiente.' }
                    }
                }
            }
            continue
        }
        $value = $defaults[$name]
        if ($name -eq 'PROGRESS_SERVICE_TOKEN') {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            $value = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        }
        $newLines += "$name=$value"
    }
    if ($newLines.Count) {
        $newline = if ($content.Contains("`r`n")) { "`r`n" } else { "`n" }
        $prefix = if ($content.Length -gt 0 -and !$content.EndsWith("`n")) { $newline } else { '' }
        $append = $encoding.GetBytes($prefix + ($newLines -join $newline) + $newline)
        $originalLength = $stream.Length
        $stream.Position = $originalLength
        try {
            $stream.Write($append, 0, $append.Length)
            $stream.Flush($true)
        } catch {
            $stream.SetLength($originalLength)
            $stream.Flush($true)
            throw
        }
    }
} finally { $stream.Dispose() }
Write-Host 'Configuración interna de progreso comprobada.'
