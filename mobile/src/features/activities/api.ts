import { api } from '@/lib/api';
import type {
  Activity,
  ActivitySummary,
  ActivityType,
  AdaptiveLearningReport,
  Clue,
  Evaluation,
} from '@/lib/api';
import { newIdempotencyKey } from '@/lib/documents';

export type GenerationPayload = {
  documentIds: string[];
  type: ActivityType;
  count: number;
  title?: string;
  requestId: string;
};

export const GENERATION_ERROR_MESSAGES: Record<string, string> = {
  GEMINI_QUOTA_EXHAUSTED: 'El servicio de generación alcanzó su límite. Intenta de nuevo más tarde.',
  GENERATOR_BUSY: 'El servicio de generación está ocupado. Espera unos segundos y vuelve a pulsar Generar.',
  GENERATOR_UNAVAILABLE: 'La generación está temporalmente fuera de servicio. Intenta de nuevo más tarde.',
  GENERATION_DISABLED: 'La generación todavía no está disponible.',
  GENERATOR_CONTRACT_INVALID: 'No pudimos preparar una actividad válida. Inténtalo de nuevo o elige otras fuentes.',
  GEMINI_INVALID_JSON: 'La actividad llegó incompleta. Puedes intentarlo de nuevo.',
  GEMINI_INVALID_CONTENT: 'No pudimos respaldar todas las respuestas con tu material. Elige otras fuentes o inténtalo de nuevo.',
  GEMINI_TRUNCATED: 'La actividad quedó incompleta. Elige una cantidad menor o inténtalo de nuevo.',
  GEMINI_RESPONSE_BLOCKED: 'No pudimos generar una actividad con este material. Prueba con otras fuentes.',
  GEMINI_CREDENTIALS: 'La generación no está disponible en este momento. Intenta más tarde.',
  INVALID_CROSSWORD: 'No pudimos cruzar los términos. Prueba con menos términos u otras fuentes.',
  GENERATION_TIMEOUT: 'La generación tardó demasiado. Pulsa Generar para reintentar la misma solicitud.',
  GENERATION_UNCONFIRMED: 'Se interrumpió la conexión. Pulsa Generar para recuperar la misma solicitud.',
  INSUFFICIENT_CONTENT: 'Tu material contiene poca información para esta práctica. Elige otras fuentes o una cantidad menor.',
  EXTRACTION_CHANGED: 'Una fuente cambió. Actualiza tus documentos y vuelve a generar la actividad.',
  TEXT_NOT_READY: 'Una fuente ya no tiene texto disponible. Actualiza la lista de documentos.',
  DOCUMENT_AI_PERMISSION_REQUIRED: 'Una fuente ya no tiene permiso de uso con IA. Revisa su autorización en Fuentes.',
  SUBJECT_ARCHIVED: 'La materia está archivada. Puedes consultar las actividades guardadas.',
  INVALID_DRAFT_REQUEST: 'Revisa el nombre, la cantidad y los documentos seleccionados.',
};

export function normalizeLetters(value: string): string {
  return value
    .trim()
    .normalize('NFC')
    .toUpperCase()
    .replaceAll('Ñ', '\uE000')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('\uE000', 'Ñ')
    .replace(/[\s-]/g, '');
}

export function clueCells(clue: Clue): string[] {
  return Array.from(
    { length: clue.length },
    (_, i) =>
      `${clue.row + (clue.direction === 'DOWN' ? i : 0)}:${clue.column + (clue.direction === 'ACROSS' ? i : 0)}`,
  );
}

export function crosswordAnswers(
  clues: Clue[],
  cells: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    clues.flatMap((clue) => {
      const letters = clueCells(clue).map((key) => cells[key] ?? '');
      return letters.every(Boolean) ? [[clue.id, letters.join('')]] : [];
    }),
  );
}

export const activitiesApi = {
  async list(subjectId: string, cursor?: string): Promise<{ items: ActivitySummary[]; nextCursor: string | null }> {
    const query = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    const page = await api.request<{ items: ActivitySummary[]; nextCursor: string | null }>(
      `subjects/${encodeURIComponent(subjectId)}/activities?limit=20${query}`,
    );
    return { items: page.items ?? [], nextCursor: page.nextCursor ?? null };
  },

  async get(activityId: string): Promise<Activity> {
    return api.request<Activity>(`activities/${encodeURIComponent(activityId)}`);
  },

  async submit(
    activityId: string,
    answers: Record<string, string>,
    durationMs: number = 30_000,
    idempotencyKey: string = newIdempotencyKey(),
  ): Promise<Evaluation> {
    return api.request<Evaluation>(`activities/${encodeURIComponent(activityId)}/submissions`, {
      method: 'POST',
      body: {
        idempotencyKey,
        answers,
        durationMs: Math.min(86_400_000, Math.max(0, Math.round(durationMs))),
      },
    });
  },

  async getAttempt(activityId: string, attemptId: string): Promise<Evaluation> {
    return api.request<Evaluation>(
      `activities/${encodeURIComponent(activityId)}/submissions/${encodeURIComponent(attemptId)}`,
    );
  },

  async suggestedName(subjectId: string, type: ActivityType): Promise<string> {
    const res = await api.request<{ title: string }>(
      `subjects/${encodeURIComponent(subjectId)}/activity-generation/name/${type}`,
    );
    return res.title ?? '';
  },

  async generate(subjectId: string, body: GenerationPayload): Promise<Activity> {
    return api.request<Activity>(
      `subjects/${encodeURIComponent(subjectId)}/activity-generation`,
      {
        method: 'POST',
        body,
        timeoutMs: 90_000,
      },
    );
  },

  async recoverGeneration(subjectId: string, requestId: string): Promise<Activity> {
    return api.request<Activity>(
      `subjects/${encodeURIComponent(subjectId)}/activity-generation/${encodeURIComponent(requestId)}`,
    );
  },

  async getRecommendations(subjectId: string): Promise<AdaptiveLearningReport> {
    return api.request<AdaptiveLearningReport>(
      `subjects/${encodeURIComponent(subjectId)}/learning/recommendations`,
    );
  },
};
