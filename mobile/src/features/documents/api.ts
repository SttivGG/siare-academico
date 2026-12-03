/** Document operations on the direct SIARE API (never the web BFF). */

import { Platform } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';

import { api, type AiPermission, type Document, type DocumentText } from '@/lib/api';
import { mimeFor } from '@/lib/documents';

export const AI_NOTICE_VERSION = 'gemini-study-v1';

const subjectPath = (id: string) => `subjects/${encodeURIComponent(id)}/documents`;
const documentPath = (id: string) => `documents/${encodeURIComponent(id)}`;

export const documentsApi = {
  list: (subjectId: string) => api.request<Document[]>(subjectPath(subjectId)),
  get: (documentId: string) => api.request<Document>(documentPath(documentId)),
  text: (documentId: string) => api.request<DocumentText>(`${documentPath(documentId)}/text`),

  process: (documentId: string, idempotencyKey: string) =>
    api.request<Document>(`${documentPath(documentId)}/process`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  updateAiPermission: (documentId: string, authorized: boolean) =>
    api.request<AiPermission>(`${documentPath(documentId)}/ai-permission`, {
      method: 'PUT',
      body: authorized ? { authorized: true, noticeVersion: AI_NOTICE_VERSION } : { authorized: false },
    }),

  upload: async (subjectId: string, asset: DocumentPickerAsset, authorizeAi = false) => {
    const form = new FormData();
    let filePayload: unknown = (asset as { file?: File }).file;

    if (!filePayload && Platform.OS === 'web') {
      try {
        const res = await fetch(asset.uri);
        const blob = await res.blob();
        filePayload = new File([blob], asset.name, {
          type: asset.mimeType || mimeFor(asset.name),
        });
      } catch {
        filePayload = {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType || mimeFor(asset.name),
        };
      }
    } else if (!filePayload) {
      filePayload = {
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType || mimeFor(asset.name),
      };
    }

    form.append('file', filePayload as Blob);
    if (authorizeAi) {
      form.append('aiNoticeVersion', AI_NOTICE_VERSION);
    }

    // Uploads travel through a public HTTPS tunnel on device; the default
    // 10s deadline is too short for a multipart body on mobile networks.
    return api.request<Document>(subjectPath(subjectId), {
      method: 'POST',
      body: form,
      timeoutMs: 60_000,
    });
  },
};
