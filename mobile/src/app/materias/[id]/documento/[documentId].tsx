import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { documentsApi } from '@/features/documents/api';
import { ApiError, errorMessage, type Document, type DocumentText } from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';
import { documentErrorMessage, newIdempotencyKey, STATUS_LABEL } from '@/lib/documents';

export default function DocumentScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ documentId: string }>();
  const documentId = Array.isArray(params.documentId) ? params.documentId[0] : params.documentId;

  const [document, setDocument] = useState<Document | null>(null);
  const [text, setText] = useState<DocumentText | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** One key per document: a retry of the same operation must not extract twice. */
  const [keys, setKeys] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const current = await documentsApi.get(documentId);
      setDocument(current);
      setError(null);
      setText(null);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [documentId]);

  useEffect(() => {
    // `load` only sets state after its `await`.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function process() {
    if (!document || busy) return;
    setBusy(true);
    setError(null);
    try {
      const key = keys[documentId] ?? newIdempotencyKey();
      setKeys((previous) => ({ ...previous, [documentId]: key }));
      await documentsApi.process(documentId, key);
      await load();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function readText() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setText(await documentsApi.text(documentId));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setError('El texto todavía no está listo. Consulta el estado y vuelve a intentarlo.');
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  }

  const failure = documentErrorMessage(document?.errorCode ?? null);

  return (
    <Screen>
      <AppHeader title={document?.originalFilename ?? 'Documento'} subtitle="Estado y texto extraído" />

      {error ? <Notice>{error}</Notice> : null}
      {failure ? <Notice>{failure}</Notice> : null}

      {document ? (
        <Panel>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: theme.text }]}>{document.originalFilename}</Text>
            <Badge>{STATUS_LABEL[document.status]}</Badge>
          </View>
          <Text style={[styles.meta, { color: theme.muted }]}>
            {(document.sizeBytes / 1024 / 1024).toFixed(2)} MiB · {document.contentType}
          </Text>
          <Text style={[styles.meta, { color: theme.muted }]}>
            Cargado {formatDateTime(document.createdAt)}
          </Text>
          {document.processedAt ? (
            <Text style={[styles.meta, { color: theme.muted }]}>
              Procesado {formatDateTime(document.processedAt)}
            </Text>
          ) : null}
          <Divider />
          <View style={styles.actions}>
            <Button title="Consultar estado" onPress={() => void load()} variant="secondary" busy={busy} />
            {document.status === 'UPLOADED' || document.status === 'FAILED' ? (
              <Button title="Procesar" onPress={() => void process()} busy={busy} />
            ) : null}
            {document.status === 'READY' ? (
              <Button title="Ver texto" onPress={() => void readText()} busy={busy} />
            ) : null}
            <Button
              title={document.aiPermission?.authorized ? 'Retirar permiso IA' : 'Autorizar uso con IA'}
              variant="secondary"
              busy={busy}
              onPress={() => {
                void (async () => {
                  if (busy) return;
                  setBusy(true);
                  setError(null);
                  try {
                    const aiPermission = await documentsApi.updateAiPermission(
                      document.documentId,
                      !(document.aiPermission?.authorized ?? false),
                    );
                    setDocument((prev) => (prev ? { ...prev, aiPermission } : prev));
                  } catch (cause) {
                    setError(errorMessage(cause));
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            />
          </View>
          <Text style={[styles.meta, { color: theme.muted }]}>
            Uso con IA: {document.aiPermission?.authorized ? 'Autorizado (Google Gemini)' : 'Sin autorización'}
          </Text>
        </Panel>
      ) : (
        <Body>Cargando documento…</Body>
      )}

      {document?.status === 'PROCESSING' ? (
        <Notice tone="info">El procesamiento continúa en segundo plano. Vuelve a consultar en unos segundos.</Notice>
      ) : null}

      {text ? (
        <Panel>
          <Text style={[styles.panelTitle, { color: theme.text }]}>Texto extraído</Text>
          <Text style={[styles.meta, { color: theme.muted }]}>
            {text.fileType} · {text.unitCount} unidades · {text.extractionStatus}
          </Text>
          {text.warnings.length > 0 ? (
            <Notice tone="info">{text.warnings.join(' ')}</Notice>
          ) : null}
          {text.fragments.map((fragment) => (
            <View key={`${fragment.index}-${fragment.unitNumber}`} style={[styles.fragment, { borderTopColor: theme.border }]}>
              <Text style={[styles.fragmentLabel, { color: theme.muted }]}>
                {fragment.unitType} {fragment.unitNumber} · fragmento {fragment.index + 1}
              </Text>
              <Text style={[styles.fragmentText, { color: theme.text }]}>{fragment.text}</Text>
            </View>
          ))}
          {text.fragments.length === 0 && text.text ? (
            <Text style={[styles.fragmentText, { color: theme.text }]}>{text.text}</Text>
          ) : null}
        </Panel>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2] },
  title: { flexShrink: 1, fontFamily: Fonts.bold, fontSize: 18, lineHeight: 24 },
  meta: { fontFamily: Fonts.regular, fontSize: 13 },
  panelTitle: { fontFamily: Fonts.semibold, fontSize: 18 },
  actions: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
  fragment: { borderTopWidth: 1, paddingTop: space[3], gap: space[2] },
  fragmentLabel: { fontFamily: Fonts.semibold, fontSize: 12 },
  fragmentText: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 21 },
});
