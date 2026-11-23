/**
 * Protected storage for the refresh credential.
 *
 * Only the refresh token is persisted. The access token lives in memory for the
 * lifetime of the process, as required by docs/CONTRATO_API_MOBILE.md.
 *
 * Android: encrypted SharedPreferences backed by the Keystore.
 * iOS: Keychain entry restricted to this device, so it is not restored elsewhere.
 */

import * as SecureStore from 'expo-secure-store';

export type TokenStorage = {
  readRefreshToken(): Promise<string | null>;
  saveRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
};

const REFRESH_KEY = 'siare.mobile.refresh.v1';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/**
 * Expo Go includes SecureStore, but a runtime older than this bundle can be
 * missing its native methods (`setValueWithKeyAsync is not a function`).
 * Probing first keeps the settings screen usable on those runtimes.
 *
 * The fallback lives only for the current process and is allowed in
 * development. Released builds keep the encrypted store as the only place for
 * the refresh credential, as required by docs/CONTRATO_API_MOBILE.md.
 */
const IS_DEV = (globalThis as typeof globalThis & { __DEV__?: boolean }).__DEV__ === true;

const memoryTokens = createMemoryTokenStorage();
const memoryEndpoints = createMemoryEndpointStorage();

async function secureStoreIsAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function throughStorage<T>(
  secure: () => Promise<T>,
  memory: () => Promise<T>,
  allowVolatileFallback: boolean,
): Promise<T> {
  if (await secureStoreIsAvailable()) {
    try {
      return await secure();
    } catch (error) {
      if (!allowVolatileFallback) throw error;
    }
  }
  if (!allowVolatileFallback) {
    throw new Error('El almacenamiento seguro no está disponible en este dispositivo.');
  }
  return memory();
}

/** Lets the settings screen explain that the URL will not survive a reload. */
export async function isVolatileStorage(): Promise<boolean> {
  return !(await secureStoreIsAvailable());
}

export const secureTokenStorage: TokenStorage = {
  readRefreshToken: () =>
    throughStorage(
      () => SecureStore.getItemAsync(REFRESH_KEY, OPTIONS),
      () => memoryTokens.readRefreshToken(),
      IS_DEV,
    ),
  saveRefreshToken: (token) =>
    throughStorage(
      () => SecureStore.setItemAsync(REFRESH_KEY, token, OPTIONS),
      () => memoryTokens.saveRefreshToken(token),
      IS_DEV,
    ),
  clearRefreshToken: () =>
    throughStorage(
      () => SecureStore.deleteItemAsync(REFRESH_KEY, OPTIONS),
      () => memoryTokens.clearRefreshToken(),
      IS_DEV,
    ),
};

/**
 * Distributable API origin. It is not a secret, but keeping it next to the
 * refresh credential makes the hand-off to other devices reproducible: the APK
 * ships a default and each installation can store the endpoint agreed by the
 * team without rebuilding.
 */
export type EndpointStorage = {
  readApiUrl(): Promise<string | null>;
  saveApiUrl(url: string): Promise<void>;
  clearApiUrl(): Promise<void>;
};

const API_URL_KEY = 'siare.mobile.api-url.v1';

export const secureEndpointStorage: EndpointStorage = {
  readApiUrl: () =>
    throughStorage(
      () => SecureStore.getItemAsync(API_URL_KEY, OPTIONS),
      () => memoryEndpoints.readApiUrl(),
      true,
    ),
  saveApiUrl: (url) =>
    throughStorage(
      () => SecureStore.setItemAsync(API_URL_KEY, url, OPTIONS),
      () => memoryEndpoints.saveApiUrl(url),
      true,
    ),
  clearApiUrl: () =>
    throughStorage(
      () => SecureStore.deleteItemAsync(API_URL_KEY, OPTIONS),
      () => memoryEndpoints.clearApiUrl(),
      true,
    ),
};

/** In-memory storage used by tests and by the web fallback of SecureStore. */
export function createMemoryTokenStorage(initial: string | null = null): TokenStorage {
  let value = initial;
  return {
    readRefreshToken: async () => value,
    saveRefreshToken: async (token) => {
      value = token;
    },
    clearRefreshToken: async () => {
      value = null;
    },
  };
}

export function createMemoryEndpointStorage(initial: string | null = null): EndpointStorage {
  let value = initial;
  return {
    readApiUrl: async () => value,
    saveApiUrl: async (url) => {
      value = url;
    },
    clearApiUrl: async () => {
      value = null;
    },
  };
}
