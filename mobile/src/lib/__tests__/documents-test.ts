import {
  documentErrorMessage,
  DOCUMENT_EXTENSIONS,
  MAX_DOCUMENT_BYTES,
  mimeFor,
  newIdempotencyKey,
  validateDocument,
} from '../documents';

describe('validateDocument', () => {
  it('rejects empty files, oversized files and unknown formats', () => {
    expect(validateDocument({ name: 'a.pdf', size: 0 })).toMatch(/vacío/);
    expect(validateDocument({ name: 'a.pdf', size: MAX_DOCUMENT_BYTES + 1 })).toMatch(/15 MiB/);
    expect(validateDocument({ name: 'old.doc', size: 1024 })).toMatch(/Formato no soportado/);
  });

  it.each(DOCUMENT_EXTENSIONS)('accepts .%s', (extension) => {
    expect(validateDocument({ name: `APUNTE.${extension.toUpperCase()}`, size: 1024 })).toBeNull();
  });

  it('uses the server MIME so the SDK does not guess wrong', () => {
    expect(mimeFor('a.PPTX')).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    expect(mimeFor('image.png')).toBe('image/png');
  });
});

describe('documentErrorMessage', () => {
  it('maps known codes and never leaks unknown upstream text', () => {
    expect(documentErrorMessage('SUBJECT_ARCHIVED')).toMatch(/archivada/);
    expect(documentErrorMessage('SOMETHING_NEW')).toBe('No se pudo procesar el documento. Vuelve a intentarlo.');
    expect(documentErrorMessage(null)).toBeNull();
  });
});

describe('newIdempotencyKey', () => {
  it('produces unique RFC 4122 v4-shaped keys', () => {
    const keys = Array.from({ length: 50 }, newIdempotencyKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
});
