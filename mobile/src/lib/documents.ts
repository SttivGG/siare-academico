/**
 * Client-side document rules, mirrored from frontend/src/lib/document-policy.ts.
 * These checks save a round trip; the server always revalidates type and size.
 */

import type { DocumentStatus } from './api';

export const DOCUMENT_EXTENSIONS = ['pdf', 'docx', 'pptx', 'jpg', 'jpeg', 'png'] as const;
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

/** Public, known server codes only. Never render arbitrary upstream diagnostics. */
const DOCUMENT_ERROR_MESSAGES: Record<string, string> = {
  ACTIVE_CONTENT: 'El PDF contiene acciones o scripts no permitidos. Exporta una copia sin contenido activo.',
  ATTACHMENTS_NOT_ALLOWED: 'El PDF contiene archivos adjuntos no admitidos. Usa una copia sin adjuntos.',
  DOCUMENT_QUARANTINED: 'El original está en cuarentena hasta completar su procesamiento seguro.',
  SANDBOX_UNAVAILABLE: 'El aislamiento del procesador no está disponible. El original permanece en cuarentena.',
  CHECKSUM_MISMATCH: 'La integridad del original no coincide con la carga. El documento permanece en cuarentena.',
  CORRUPT_DOCUMENT: 'El archivo está dañado o no corresponde al formato indicado. Vuelve a exportarlo.',
  FILE_TOO_LARGE: 'El archivo supera el límite de carga. Selecciona uno que respete el máximo indicado.',
  DOCUMENT_LIMIT_EXCEEDED: 'El documento supera los límites de procesamiento seguro. Usa una versión más pequeña o dividida.',
  PASSWORD_PROTECTED: 'El documento está cifrado o protegido con contraseña. Usa una copia sin protección.',
  UNSAFE_DOCUMENT: 'El documento contiene contenido no permitido o supera los límites de procesamiento seguro.',
  NOT_FOUND: 'No se encontró el documento. Recarga la materia y vuelve a intentarlo.',
  UNAUTHORIZED: 'La sesión expiró. Inicia sesión de nuevo.',
  FORBIDDEN: 'No tienes acceso a los documentos de esta materia.',
  SUBJECT_ARCHIVED: 'La materia está archivada: puedes consultar documentos, pero no cargar ni procesar archivos.',
  EMPTY_FILE: 'El archivo está vacío. Selecciona otro documento.',
  UNSAFE_FILENAME: 'Usa un nombre de archivo simple, sin rutas ni caracteres especiales y de hasta 180 caracteres.',
  MIME_MISMATCH: 'El contenido y la extensión del archivo no coinciden. Vuelve a exportarlo desde la aplicación de origen.',
  NO_EXTRACTABLE_TEXT: 'No se encontró texto reconocible, incluso después del reconocimiento de las páginas escaneadas.',
  PROCESSOR_UNAVAILABLE: 'El procesador no está disponible. El original se conserva; puedes reintentar.',
  EXTRACTION_TIMEOUT: 'Se agotó el tiempo de extracción. Prueba con un documento más pequeño.',
  OCR_UNAVAILABLE: 'El reconocimiento de imágenes no está disponible. Puedes reintentar más tarde.',
};

export function documentErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return DOCUMENT_ERROR_MESSAGES[code] ?? 'No se pudo procesar el documento. Vuelve a intentarlo.';
}

/** Returns a user-facing message, or null when the asset is acceptable. */
export function validateDocument(file: { name: string; size?: number | null }): string | null {
  const size = file.size ?? (file as { file?: File }).file?.size;
  if (size !== undefined && size !== null && size <= 0) {
    return 'El archivo está vacío. Selecciona otro documento.';
  }
  if (size && size > MAX_DOCUMENT_BYTES) {
    return `El archivo supera el límite de ${MAX_DOCUMENT_BYTES / 1024 / 1024} MiB.`;
  }
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  if (!DOCUMENT_EXTENSIONS.includes(extension as (typeof DOCUMENT_EXTENSIONS)[number])) {
    return 'Formato no soportado. Usa PDF, DOCX, PPTX, JPG, JPEG o PNG. Los formatos DOC y PPT antiguos no se admiten.';
  }
  return null;
}

const MIME_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export function mimeFor(filename: string): string {
  return MIME_TYPES[filename.split('.').at(-1)?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

export const STATUS_LABEL: Record<DocumentStatus, string> = {
  UPLOADED: 'Cargado',
  PROCESSING: 'Procesando',
  READY: 'Listo',
  FAILED: 'Falló',
};

/** RFC 4122 v4-shaped key; Hermes does not guarantee `crypto.randomUUID`. */
export function newIdempotencyKey(): string {
  const hex = '0123456789abcdef';
  let value = '';
  for (let index = 0; index < 36; index += 1) {
    if (index === 8 || index === 13 || index === 18 || index === 23) {
      value += '-';
    } else if (index === 14) {
      value += '4';
    } else if (index === 19) {
      value += hex[((Math.random() * 4) | 0) + 8];
    } else {
      value += hex[(Math.random() * 16) | 0];
    }
  }
  return value;
}
