/** Document operations on the direct SIARE API (never the web BFF). */

import { Platform } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';

import { api, type Document, type DocumentText } from '@/lib/api';
import { mimeFor } from '@/lib/documents';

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

  upload: async (subjectId: string, asset: DocumentPickerAsset) => {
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

    // Uploads travel through a public HTTPS tunnel on device; the default
    // 10s deadline is too short for a multipart body on mobile networks.
    return api.request<Document>(subjectPath(subjectId), {
      method: 'POST',
      body: form,
      timeoutMs: 60_000,
    });
  },
};
