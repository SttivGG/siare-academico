import { createMemoryEndpointStorage } from '../api/storage';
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

  it('normalises the same way when the URL comes from the device settings', () => {
    expect(parseApiUrl('https://api.ejemplo.edu/v1/').baseUrl).toBe('https://api.ejemplo.edu/v1');
    expect(() => parseApiUrl('http://192.168.1.10:8180')).toThrow(ConfigurationError);
  });
});

describe('createMemoryEndpointStorage', () => {
  it('persists and clears the distributable URL', async () => {
    const storage = createMemoryEndpointStorage();
    expect(await storage.readApiUrl()).toBeNull();
    await storage.saveApiUrl('https://api.ejemplo.edu');
    expect(await storage.readApiUrl()).toBe('https://api.ejemplo.edu');
    await storage.clearApiUrl();
    expect(await storage.readApiUrl()).toBeNull();
  });
});

describe('parseApiUrl rejection cases', () => {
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
