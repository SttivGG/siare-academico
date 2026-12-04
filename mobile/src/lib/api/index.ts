/**
 * Single application-wide API client.
 *
 * There must be exactly one instance: the access token and the single-flight
 * refresh promise live in memory, so a second client would break the one-refresh
 * guarantee and could reuse a consumed token.
 */

import { ApiClient } from './client';
import { secureTokenStorage } from './storage';
import type { SessionLostError } from './errors';

type SessionLostListener = (error: SessionLostError) => void;

let listener: SessionLostListener | null = null;

/** Registers the session provider as the single consumer of session loss. */
export function onSessionLost(next: SessionLostListener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

export const api = new ApiClient({
  storage: secureTokenStorage,
  onSessionLost: (error) => listener?.(error),
});

export { ApiClient } from './client';
export * from './errors';
export * from './types';
export {
  secureTokenStorage,
  createMemoryTokenStorage,
  secureEndpointStorage,
  createMemoryEndpointStorage,
  isVolatileStorage,
} from './storage';
export type { TokenStorage, EndpointStorage } from './storage';
