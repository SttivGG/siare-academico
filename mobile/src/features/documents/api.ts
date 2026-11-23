/** Document operations on the direct SIARE API (never the web BFF). */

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

  upload: (subjectId: string, asset: DocumentPickerAsset) => {
    const form = new FormData();
    // React Native's fetch understands `{ uri, name, type }` file descriptors;
    // the DOM `Blob` type is only a TypeScript cast for the FormData signature.
    form.append('file', {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || mimeFor(asset.name),
    } as unknown as Blob);

    // Uploads travel through a public HTTPS tunnel on device; the default
    // 10s deadline is too short for a multipart body on mobile networks.
    return api.request<Document>(subjectPath(subjectId), {
      method: 'POST',
      body: form,
      timeoutMs: 60_000,
    });
  },
};
