import { ConfigurationError, DEFAULT_API_URL, parseApiUrl } from '../config';

describe('parseApiUrl', () => {
  it('uses the adb reverse loopback default when the variable is absent', () => {
    expect(parseApiUrl(undefined)).toEqual({ baseUrl: DEFAULT_API_URL, cleartext: true });
    expect(DEFAULT_API_URL).toBe('http://127.0.0.1:8180');
  });

  it('accepts HTTPS on any host and strips trailing slashes', () => {
    expect(parseApiUrl('https://api.example.edu/v1///')).toEqual({
      baseUrl: 'https://api.example.edu/v1',
      cleartext: false,
    });
  });

  it('accepts plain HTTP only on loopback hosts', () => {
    for (const url of ['http://localhost:8180', 'http://10.0.2.2:8180', 'http://[::1]:8180']) {
      expect(parseApiUrl(url).cleartext).toBe(true);
    }
  });

  it.each([
    ['http://api.example.edu', 'HTTP solo se permite'],
    ['https://user:pass@example.edu', 'credenciales'],
    ['https://example.edu?token=abc', 'parámetros'],
    ['https://example.edu/#x', 'fragmentos'],
    ['https://example .edu', 'espacios'],
    ['ftp://example.edu', 'https://'],
  ])('rejects %s', (url, message) => {
    expect(() => parseApiUrl(url)).toThrow(ConfigurationError);
    expect(() => parseApiUrl(url)).toThrow(message);
  });
});
