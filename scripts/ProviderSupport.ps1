function Read-SiareProviderSecret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer); $secure.Dispose() }
}

function Get-SiareProviderState($Model, [string]$Name) {
    $core = $Model.services.'core-api'.environment
    if ($Name -eq 'Gemini') {
        $flask = $Model.services.'content-ai'.environment
        $token = Get-SiareProperty $flask 'DRAFT_SERVICE_TOKEN'
        $enabled = (Get-SiareProperty $core 'DRAFT_GENERATION_ENABLED') -ceq 'true'
        if ($enabled) {
            if (!(Get-SiareProperty $flask 'GEMINI_API_KEY') -or !$token -or $token -cne (Get-SiareProperty $core 'DRAFT_SERVICE_TOKEN')) {
                throw 'Gemini está marcado como activo pero su clave o token no coinciden. Revisa el overlay privado.'
            }
            return 'active'
        }
        if (Test-Path -LiteralPath $script:InstallGemini) {
            if (!(Get-SiareProperty $flask 'GEMINI_API_KEY') -or !$token -or $token -cne (Get-SiareProperty $core 'DRAFT_SERVICE_TOKEN')) {
                throw 'El overlay de Gemini está incompleto. Recupera sus archivos privados.'
            }
            return 'pending'
        }
        if ((Get-SiareProperty $flask 'GEMINI_API_KEY') -or $token) {
            throw 'Existe un overlay Gemini manual sin activar. Completa su configuración según OPERACION_SIARE.md.'
        }
        return 'inactive'
    }
    $prefix = $Name.ToUpperInvariant()
    if ((Get-SiareProperty $core ($prefix + '_OIDC_ENABLED')) -ceq 'true') {
        foreach ($suffix in @('CLIENT_ID', 'CLIENT_SECRET', 'ISSUER', 'REDIRECT_URI')) {
            if (!(Get-SiareProperty $core ($prefix + '_' + $suffix))) { throw "$Name está marcado como activo y su configuración es incompleta." }
        }
        return 'active'
    }
    return 'inactive'
}

function Set-SiareProviders($Model, [string[]]$Names, [switch]$SkipPrompts, [switch]$RetryGemini) {
    $settings = Read-SiareInstallerSettings
    $core = $Model.services.'core-api'.environment
    foreach ($name in @('Google', 'GitLab', 'Gemini')) {
        $state = Get-SiareProviderState $Model $name
        if ($state -eq 'active') {
            Write-SiareInstallerStatus "$name configurado. Se conservó su configuración."
            continue
        }
        if ($name -notin $Names -or $SkipPrompts -or ($state -eq 'pending' -and !$RetryGemini)) {
            $description = if ($state -eq 'pending') { 'pendiente de verificación' } else { 'omitido. Puedes configurarlo después' }
            Write-SiareInstallerStatus "$name $description."
            continue
        }
        if ((Read-Host "¿Configurar $name ahora? [s/N]") -notin @('s', 'si', 'sí')) {
            Write-SiareInstallerStatus "$name omitido. Puedes configurarlo después."
            continue
        }
        if ($name -eq 'Gemini') {
            Write-Host 'Crea tu propia API Key en https://aistudio.google.com/apikey'
            $key = Read-SiareProviderSecret 'API Key de Gemini'
            if ($key -cnotmatch '^[A-Za-z0-9_-]{20,256}$') { throw 'Formato de API Key de Gemini inválido.' }
            $token = Get-SiareProperty $core 'DRAFT_SERVICE_TOKEN'
            if (!$token) { $token = New-SiareInstallerSecret }
            if ($token -cnotmatch '^[A-Za-z0-9_.-]{32,}$') { throw 'DRAFT_SERVICE_TOKEN no admite el formato del overlay automatizado. Conserva el overlay manual.' }
            $settings['DRAFT_SERVICE_TOKEN'] = $token
            $settings['DRAFT_GENERATION_ENABLED'] = 'false'
            Save-SiareInstallerSettings $settings
            $keyFile = '.local/installer/gemini-' + [Guid]::NewGuid().ToString('N') + '.env'
            $dollar = [char]36
            $overlay = @{
                services = @{
                    'core-api' = @{ environment = @{
                        DRAFT_GENERATION_ENABLED = $dollar + '{DRAFT_GENERATION_ENABLED:-false}'
                        DRAFT_SERVICE_TOKEN = $dollar + '{DRAFT_SERVICE_TOKEN:?Required}'
                    } }
                    'content-ai' = @{
                        environment = @{ DRAFT_SERVICE_TOKEN = $dollar + '{DRAFT_SERVICE_TOKEN:?Required}'; GEMINI_MODEL = 'gemini-3.5-flash-lite' }
                        env_file = @(@{ path = $keyFile; format = 'raw' })
                        networks = @{ data = @{}; gemini_egress = @{ gw_priority = 1 } }
                    }
                }
                networks = @{ gemini_egress = @{
                    driver = 'bridge'
                    labels = @{ 'io.siare.instance' = $dollar + '{SIARE_INSTANCE_ID:?Required}' }
                } }
            }
            Write-SiareInstallerFile (Join-Path $script:InstallRoot $keyFile) ("GEMINI_API_KEY=$key" + [Environment]::NewLine)
            Write-SiareInstallerFile $script:InstallGemini (ConvertTo-Json -InputObject $overlay -Depth 10)
            $key = $null
            Write-SiareInstallerStatus 'Gemini preparado. Se habilitará al confirmar la generación desde Flask.'
            continue
        }
        $provider = $name.ToLowerInvariant()
        $prefix = $name.ToUpperInvariant()
        $issuer = if ($name -eq 'Google') { 'https://accounts.google.com' } else { 'https://gitlab.com' }
        $origin = 'http://127.0.0.1:3100'
        $callback = "$origin/api/oidc/callback/$provider"
        if ($core.APP_ORIGIN -cne $origin) { throw 'El configurador automático OIDC usa el origen local 127.0.0.1:3100. Para HTTPS, sigue la guía H2B2.' }
        if ($name -eq 'Google') {
            Write-Host 'Registra una aplicación web en https://console.cloud.google.com/auth/clients y configura el consentimiento.'
        } else {
            Write-Host 'Registra una aplicación confidencial en https://gitlab.com/-/user_settings/applications con openid, email y profile.'
        }
        Write-Host "Registra exactamente este callback: $callback"
        $clientId = Get-SiareProperty $core ($prefix + '_CLIENT_ID')
        $secret = Get-SiareProperty $core ($prefix + '_CLIENT_SECRET')
        if (!$clientId) { $clientId = (Read-Host "Client ID de $name").Trim() }
        if (!$secret) { $secret = Read-SiareProviderSecret "Client Secret de $name" }
        if ($clientId -cnotmatch '^[A-Za-z0-9_.-]{8,512}$' -or $secret -cnotmatch '^[A-Za-z0-9_.-]{8,512}$') {
            throw "Credenciales de $name incompletas o incompatibles con el formato esperado."
        }
        foreach ($entry in @(@('ISSUER', $issuer), @('REDIRECT_URI', $callback))) {
            $current = Get-SiareProperty $core ($prefix + '_' + $entry[0])
            if ($current -and $current -cne $entry[1]) { throw "La configuración existente de $name tiene otro issuer o callback. Revísala según H2B2_OIDC.md." }
        }
        $settings[$prefix + '_CLIENT_ID'] = $clientId
        $settings[$prefix + '_CLIENT_SECRET'] = $secret
        $settings[$prefix + '_ISSUER'] = $issuer
        $settings[$prefix + '_REDIRECT_URI'] = $callback
        $settings[$prefix + '_OIDC_ENABLED'] = 'true'
        Save-SiareInstallerSettings $settings
        $secret = $null
        Write-SiareInstallerStatus "$name preparado para Spring."
    }
}

function Assert-SiareGeminiNetwork($Model) {
    $flask = $Model.services.'content-ai'
    $networks = @($flask.networks.PSObject.Properties.Name)
    $outbound = @($networks | Where-Object { $_ -ne 'data' })
    if ($networks -notcontains 'data' -or $outbound.Count -ne 1) { throw 'Gemini requiere una red privada data y una red de salida exclusiva de Flask.' }
    $network = $outbound[0]
    if ((Get-SiareProperty $Model.networks.$network 'internal') -eq $true -or
        (Get-SiareProperty $flask.networks.$network 'gw_priority') -lt 1) {
        throw 'La red Gemini debe permitir salida y tener prioridad como puerta de enlace de Flask.'
    }
    foreach ($service in $Model.services.PSObject.Properties) {
        if ($service.Name -ne 'content-ai' -and $service.Value.networks.PSObject.Properties[$network]) {
            throw 'La red Gemini está compartida con otro servicio. Conserva el aislamiento del overlay.'
        }
    }
}

function Assert-SiareManagedProviderSettings($Model) {
    $settings = Read-SiareInstallerSettings
    foreach ($name in @($settings.Keys | Where-Object { $_ -match '^(GOOGLE_|GITLAB_|DRAFT_)' })) {
        if ($name -eq 'DRAFT_SERVICE_TOKEN' -and !(Test-Path -LiteralPath $script:InstallGemini)) { continue }
        if ($name -eq 'DRAFT_GENERATION_ENABLED' -and !(Test-Path -LiteralPath $script:InstallGemini)) { continue }
        if ((Get-SiareProperty $Model.services.'core-api'.environment $name) -cne $settings[$name]) {
            throw "Un overlay Compose prevalece sobre $name. Revisa su configuración privada según OPERACION_SIARE.md."
        }
    }
}

function Assert-SiareProviderOnlyChanges($Model, [string]$Service) {
    $runtime = Get-SiareRuntimeEnvironment $Service
    foreach ($entry in $Model.services.$Service.environment.PSObject.Properties) {
        if ($entry.Name -match '^(?:GOOGLE_|GITLAB_|GEMINI_|DRAFT_)') { continue }
        if ([string]$entry.Value -cne [string]$runtime[$entry.Name]) {
            throw "Hay un cambio ajeno a proveedores en $Service ($($entry.Name)). Aplícalo primero con el procedimiento de actualización."
        }
    }
}

function Test-SiareGemini([switch]$Generate) {
    $probe = 'from app.generative.gemini_service import GeminiService; service=GeminiService.from_environment(); service.check_model()'
    try { Invoke-SiareCompose exec -T content-ai python -c $probe | Out-Null }
    catch { throw 'Gemini no confirmó el modelo desde Flask. Revisa salida HTTPS, API Key y cuota. Si está pendiente, puedes usar -RetryGemini.' }
    Write-SiareInstallerStatus 'Gemini disponible. Flask verificó el acceso al modelo.'
    if (!$Generate) { return }
    $probe = @'
import json
from app.generative.gemini_service import GeminiService
schema = {"type":"object","properties":{"probe":{"type":"string"}},"required":["probe"]}
result = GeminiService.from_environment().generate_json(
    'Return only the requested JSON object.', 'Set probe to the exact string SIARE.', schema, validate=json.loads)
assert result.get("probe") == "SIARE"
'@
    try { Invoke-SiareCompose exec -T content-ai python -c $probe | Out-Null }
    catch { throw 'Gemini admitió el modelo, pero falló la generación de prueba. Revisa cuota y disponibilidad, y vuelve a ejecutar el configurador.' }
    Write-SiareInstallerStatus 'Gemini devolvió JSON en una prueba de generación sin datos académicos.'
    $settings = Read-SiareInstallerSettings
    $settings['DRAFT_GENERATION_ENABLED'] = 'true'
    Save-SiareInstallerSettings $settings
}

function Test-SiareOidcAvailability($Model) {
    try { $providers = @(Invoke-RestMethod -Uri 'http://127.0.0.1:8180/api/v1/auth/oidc/providers' -TimeoutSec 10) }
    catch { throw 'Spring no respondió al catálogo de proveedores OIDC.' }
    foreach ($name in @('Google', 'GitLab')) {
        $enabled = (Get-SiareProviderState $Model $name) -eq 'active'
        $provider = @($providers | Where-Object { $_.provider -ceq $name.ToLowerInvariant() })
        if ($provider.Count -ne 1 -or $provider[0].enabled -ne $enabled) { throw "Spring no confirmó el estado esperado de $name." }
        $description = if ($enabled) { 'habilitado en Spring. El inicio de sesión real requiere una cuenta del proveedor' } else { 'deshabilitado' }
        Write-SiareInstallerStatus "$name $description."
    }
}
