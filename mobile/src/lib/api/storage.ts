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

export const secureTokenStorage: TokenStorage = {
  readRefreshToken: () => SecureStore.getItemAsync(REFRESH_KEY, OPTIONS),
  saveRefreshToken: (token) => SecureStore.setItemAsync(REFRESH_KEY, token, OPTIONS),
  clearRefreshToken: () => SecureStore.deleteItemAsync(REFRESH_KEY, OPTIONS),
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
  readApiUrl: () => SecureStore.getItemAsync(API_URL_KEY, OPTIONS),
  saveApiUrl: (url) => SecureStore.setItemAsync(API_URL_KEY, url, OPTIONS),
  clearApiUrl: () => SecureStore.deleteItemAsync(API_URL_KEY, OPTIONS),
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
