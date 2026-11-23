/**
 * API endpoint configuration.
 *
 * `EXPO_PUBLIC_*` variables are inlined into the JavaScript bundle: anything
 * placed here is public by definition. Never put secrets or tokens in this file
 * or in `mobile/.env`.
 *
 * The rules mirror the web deployment boundary (frontend/src/lib/public-origin.ts):
 * cleartext HTTP is only accepted towards a loopback host, which is what
 * `adb reverse tcp:8180 tcp:8180` exposes to the device.
 */

export type ApiConfig = {
  /** Normalised origin without a trailing slash, e.g. `http://127.0.0.1:8180`. */
  baseUrl: string;
  /** True when the resolved endpoint uses plain HTTP. */
  cleartext: boolean;
};

/** Default used by `adb reverse`: the device forwards 127.0.0.1:8180 to the PC. */
export const DEFAULT_API_URL = 'http://127.0.0.1:8180';

const CLEARTEXT_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '10.0.2.2']);

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

/**
 * Validates and normalises the API origin.
 * Rejects credentials in the URL, query strings, fragments, whitespace and
 * cleartext HTTP towards anything that is not a loopback host.
 */
export function parseApiUrl(raw: string | undefined | null): ApiConfig {
  const value = (raw ?? '').trim();
  if (!value) return { baseUrl: DEFAULT_API_URL, cleartext: true };

  if (/\s/.test(value)) throw new ConfigurationError('EXPO_PUBLIC_API_URL no puede contener espacios.');
  if (value.includes('?') || value.includes('#'))
    throw new ConfigurationError('EXPO_PUBLIC_API_URL no admite parámetros ni fragmentos.');
  if (value.includes('@'))
    throw new ConfigurationError('EXPO_PUBLIC_API_URL no admite credenciales en la URL.');

  const match = /^(https?):\/\/([^/]+)(\/.*)?$/i.exec(value);
  if (!match) throw new ConfigurationError('EXPO_PUBLIC_API_URL debe empezar por https:// o http://.');

  const protocol = match[1].toLowerCase();
  const authority = match[2];
  const path = (match[3] ?? '').replace(/\/+$/, '');

  const hostname = authority.startsWith('[')
    ? authority.slice(0, authority.indexOf(']') + 1)
    : authority.split(':')[0];

  const cleartext = protocol === 'http';
  if (cleartext && !CLEARTEXT_HOSTS.has(hostname))
    throw new ConfigurationError(
      'HTTP solo se permite hacia 127.0.0.1, localhost o 10.0.2.2. Usa HTTPS para cualquier otro host.',
    );

  return { baseUrl: `${protocol}://${authority}${path}`, cleartext };
}

export const API = parseApiUrl(process.env.EXPO_PUBLIC_API_URL);

/** Development warning when the bundled endpoint is plain HTTP. */
export const USING_CLEARTEXT = API.cleartext;
