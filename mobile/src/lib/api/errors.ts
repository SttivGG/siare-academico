/**
 * Error model for the mobile API client.
 *
 * The contract (docs/CONTRATO_API_MOBILE.md) requires deciding behaviour from
 * `status`/`code`, never from the human-readable `message`.
 */

import type { ErrorBody } from './types';

export const STATUS_MESSAGES: Record<number, string> = {
  400: 'Revisa los datos ingresados.',
  401: 'Tu sesión venció. Inicia sesión de nuevo.',
  403: 'No tienes permisos para esta acción.',
  404: 'No encontramos ese recurso.',
  409: 'La operación entra en conflicto con el estado actual.',
  413: 'El archivo supera el tamaño permitido.',
  415: 'El tipo de archivo no está admitido.',
  429: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
  500: 'SIARE tuvo un problema interno. Inténtalo más tarde.',
  503: 'SIARE no está disponible. Inténtalo en unos segundos.',
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  /** True when the caller should send the user back to the login screen. */
  get requiresLogin(): boolean {
    return this.status === 401 || this.code === 'SESSION_REVOKED' || this.code === 'SESSION_EXPIRED';
  }
}

export class NetworkError extends Error {
  constructor(message = 'No se pudo conectar con SIARE. Revisa tu conexión e inténtalo de nuevo.') {
    super(message);
    this.name = 'NetworkError';
  }
}

/** The refresh credential was rejected or could not be persisted. */
export class SessionLostError extends Error {
  readonly reason: 'missing' | 'rejected' | 'storage' | 'expired';

  constructor(reason: 'missing' | 'rejected' | 'storage' | 'expired') {
    super(
      reason === 'storage'
        ? 'No se pudo guardar la sesión en este dispositivo. Inicia sesión de nuevo.'
        : 'Tu sesión venció. Inicia sesión de nuevo.',
    );
    this.name = 'SessionLostError';
    this.reason = reason;
  }
}

export function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    typeof body.status === 'number' &&
    typeof body.code === 'string' &&
    typeof body.message === 'string'
  );
}

/** Builds an ApiError from a non-2xx response body, with a safe fallback. */
export function toApiError(status: number, body: unknown): ApiError {
  if (isErrorBody(body)) {
    return new ApiError(status, body.code, body.message || STATUS_MESSAGES[status] || 'Error inesperado.', body.fields ?? {});
  }
  return new ApiError(status, 'UNEXPECTED_RESPONSE', STATUS_MESSAGES[status] ?? 'Error inesperado.');
}

/** First field-level validation message, used when the form has no inline slot. */
export function firstFieldMessage(fields: Record<string, string>): string | undefined {
  return Object.values(fields)[0];
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError || error instanceof SessionLostError) {
    return error.message;
  }
  return 'Ocurrió un error inesperado. Inténtalo de nuevo.';
}
