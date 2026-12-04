/**
 * Response and payload types for the SIARE API.
 *
 * Hand-transcribed from docs/openapi.json (v0.5.0) and docs/CONTRATO_API_MOBILE.md.
 * Field names and nullability are intentionally identical to the server: a
 * missing field here means the server does not send it.
 */

/** `Tokens` — POST /auth/login, /auth/refresh, /auth/mfa/verify|recover, /auth/mfa/confirm session. */
export type Tokens = {
  accessToken: string | null;
  tokenType: string | null;
  expiresAt: string | null;
  refreshToken: string | null;
  refreshExpiresAt: string | null;
  sessionId: string | null;
  challengeToken: string | null;
  challengeExpiresAt: string | null;
  mfaRequired: boolean;
  enrollmentRequired: boolean;
};

/** A verified session: the nullable fields are guaranteed by the server. */
export type Session = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  refreshExpiresAt: string;
  sessionId: string;
};

/** A pending second factor: no tokens, only an opaque five-minute challenge. */
export type MfaChallenge = {
  challengeToken: string;
  challengeExpiresAt: string;
  enrollmentRequired: boolean;
};

export function isSession(tokens: Tokens): tokens is Tokens & Session {
  return (
    typeof tokens.accessToken === 'string' &&
    typeof tokens.refreshToken === 'string' &&
    typeof tokens.expiresAt === 'string' &&
    typeof tokens.refreshExpiresAt === 'string' &&
    typeof tokens.sessionId === 'string' &&
    tokens.mfaRequired !== true
  );
}

export function isMfaChallenge(tokens: Tokens): tokens is Tokens & MfaChallenge {
  return (
    tokens.mfaRequired === true &&
    typeof tokens.challengeToken === 'string' &&
    typeof tokens.challengeExpiresAt === 'string'
  );
}

export type User = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

/** GET /users/me/identity */
export type Identity = {
  userId: string;
  role: 'USER' | 'ADMIN' | 'SUPERADMIN';
  scopeId: string | null;
  enabled: boolean;
  version: number;
};

export type SessionSummary = {
  id: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  current: boolean;
};

export type Subject = {
  id: string;
  name: string;
  description: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SubjectInput = {
  name: string;
  description?: string | null;
};

export type SubjectPatch = {
  name?: string;
  description?: string | null;
};

export type DocumentStatus = 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';

export type AiPermission = {
  authorized: boolean;
  grantedAt: string | null;
  revokedAt: string | null;
  noticeVersion: string | null;
  scope: string | null;
};

export type Document = {
  documentId: string;
  subjectId: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  checksum: string;
  status: DocumentStatus;
  createdAt: string;
  processedAt: string | null;
  errorCode: string | null;
  operationId: string | null;
  leaseUntil: string | null;
  aiPermission?: AiPermission;
};

export type DocumentFragment = {
  text: string;
  index: number;
  unitNumber: number;
  unitType: string;
};

export type DocumentText = {
  fileType: string;
  text: string;
  fragments: DocumentFragment[];
  unitCount: number;
  warnings: string[];
  extractionStatus: string;
};

export type MfaEnrollment = {
  otpauthUri: string;
  expiresAt: string;
};

export type MfaConfirmation = {
  recoveryCodes: string[];
  session: Tokens;
};

export type MfaStatus = {
  state: string;
  pendingReplacement: boolean;
  recoveryCodesRemaining: number;
  required: boolean;
  localPassword: boolean;
};

/** Every non-2xx response from Spring uses this shape. */
export type ErrorBody = {
  timestamp: string;
  status: number;
  code: string;
  message: string;
  fields: Record<string, string>;
};

/** POST /auth/register does not open a session. */
export type RegisterInput = {
  name: string;
  email: string;
  password: string;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type SourceReferenceData = {
  reference: string;
  fragmentIndex?: number | null;
  quote?: string | null;
};

export type ActivityType = 'QUIZ' | 'CROSSWORD';

export type ActivitySummary = {
  activityId: string;
  subjectId: string;
  type: ActivityType;
  title: string;
  available: boolean;
  generatedWithAi?: boolean;
};

export type Option = {
  id: string;
  text: string;
};

export type Question = {
  id: string;
  prompt: string;
  options: Option[];
  topic?: string;
  explanation?: string;
  source?: SourceReferenceData | null;
};

export type Clue = {
  id: string;
  number: number;
  row: number;
  column: number;
  direction: 'ACROSS' | 'DOWN';
  length: number;
  clue: string;
  topic?: string;
  source?: SourceReferenceData | null;
};

export type QuizActivity = {
  activityId: string;
  subjectId: string;
  type: 'QUIZ';
  title: string;
  status: string;
  createdAt: string;
  content: {
    questions: Question[];
  };
};

export type CrosswordActivity = {
  activityId: string;
  subjectId: string;
  type: 'CROSSWORD';
  title: string;
  status: string;
  createdAt: string;
  content: {
    rows: number;
    columns: number;
    cells: { row: number; column: number }[];
    clues: Clue[];
  };
};

export type Activity = QuizActivity | CrosswordActivity;

export type EvaluationItem = {
  id: string;
  correct: boolean;
  submitted: string | null;
  expected: string;
  rationale: string;
  feedback: string;
};

export type Evaluation = {
  attemptId: string;
  activityId: string;
  subjectId: string;
  activityType: ActivityType;
  percentage: number;
  points: number;
  total: number;
  durationMs?: number;
  occurredAt: string;
  feedback: string;
  items: EvaluationItem[];
};

export type ProgressStatus = 'NO_DATA' | 'AVAILABLE' | 'PENDING_INGESTION';

export type ActivityProgress = {
  activityId: string;
  attemptCount: number;
  bestScore: number;
  lastScore: number;
  lastAttemptAt: string;
};

export type ProgressPage = {
  status: ProgressStatus;
  items: ActivityProgress[];
  nextCursor: string | null;
  asOf: string;
};

export type PeriodMetrics = {
  attemptCount: number;
  averageScore: number | null;
  totalDurationMs: number;
  asOf: string;
  ingestionLagMs: number | null;
};

export type IndicatorsResponse = {
  status: ProgressStatus;
  indicators: PeriodMetrics | null;
};

export type AdaptiveEvidenceStatus =
  | 'SATISFACTORY'
  | 'OBSERVED_DIFFICULTY'
  | 'INSUFFICIENT_EVIDENCE';

export type AdaptiveAction =
  | 'PRACTICE_TOPIC'
  | 'REVIEW_TOPIC'
  | 'COLLECT_EVIDENCE'
  | 'MAINTAIN_LEVEL';

export type AdaptiveTopic = {
  topicId: string;
  topic: string;
  activityId: string;
  status: AdaptiveEvidenceStatus;
  observationCount: number;
  explanation: string;
};

export type AdaptiveRecommendation = {
  topicId: string;
  action: AdaptiveAction;
  explanation: string;
};

export type AdaptiveLearningReport = {
  status: 'AVAILABLE' | 'INSUFFICIENT_EVIDENCE' | 'UNAVAILABLE';
  observationCount: number;
  minimumObservations: number;
  windowDays: number;
  topics: AdaptiveTopic[];
  recommendations: AdaptiveRecommendation[];
};

