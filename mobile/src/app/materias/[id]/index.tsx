import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { documentsApi } from '@/features/documents/api';
import { subjectsApi } from '@/features/subjects/api';
import { ApiError, errorMessage, type Document, type Subject } from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';
import { documentErrorMessage, STATUS_LABEL, validateDocument } from '@/lib/documents';

export default function SubjectScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const subjectId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [subject, setSubject] = useState<Subject | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [current, files] = await Promise.all([
        subjectsApi.get(subjectId),
        documentsApi.list(subjectId),
      ]);
      setSubject(current);
      setDocuments(files);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [subjectId]);

  useEffect(() => {
    // `load` only sets state after its `await`.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function archive() {
    if (!subject || busy) return;
    Alert.alert('Archivar materia', `¿Archivar “${subject.name}”? No se puede desarchivar.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Archivar',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await subjectsApi.archive(subject.id);
            await load();
          } catch (cause) {
            setError(errorMessage(cause));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  async function upload() {
    if (!subject || busy) return;
    setError(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      multiple: false,
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets?.length) return;

    const asset = picked.assets[0];
    const invalid = validateDocument(asset);
    if (invalid) {
      setError(invalid);
      return;
    }

    setBusy(true);
    try {
      await documentsApi.upload(subject.id, asset);
      await load();
    } catch (cause) {
      setError(
        cause instanceof ApiError ? documentErrorMessage(cause.code) ?? cause.message : errorMessage(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <AppHeader title={subject?.name ?? 'Materia'} subtitle="Detalle y documentos" />

      {error ? <Notice>{error}</Notice> : null}

      {subject ? (
        <Panel>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: theme.text }]}>{subject.name}</Text>
            <Badge>{subject.archived ? 'Archivada' : 'Activa'}</Badge>
          </View>
          {subject.description ? <Body>{subject.description}</Body> : null}
          <Divider />
          <Text style={[styles.meta, { color: theme.muted }]}>
            Creada {formatDateTime(subject.createdAt)}
          </Text>
          <Text style={[styles.meta, { color: theme.muted }]}>
            Actualizada {formatDateTime(subject.updatedAt)}
          </Text>
          <View style={styles.actions}>
            <Button
              title="Editar"
              variant="secondary"
              onPress={() => router.push({ pathname: '/materias/[id]/editar', params: { id: subject.id } })}
              disabled={subject.archived || busy}
            />
            <Button
              title="Archivar"
              variant="danger"
              onPress={() => void archive()}
              disabled={subject.archived || busy}
            />
          </View>
          {subject.archived ? (
            <Notice tone="info">Esta materia está archivada. Solo se pueden consultar sus documentos.</Notice>
          ) : null}
        </Panel>
      ) : (
        <Body>Cargando materia…</Body>
      )}

      <Panel>
        <Text style={[styles.panelTitle, { color: theme.text }]}>Documentos ({documents.length})</Text>
        {documents.map((document) => (
          <View key={document.documentId} style={[styles.row, { borderTopColor: theme.border }]}>
            <Button
              title={document.originalFilename}
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/materias/[id]/documento/[documentId]',
                  params: { id: subjectId, documentId: document.documentId },
                })
              }
            />
            <Text style={[styles.meta, { color: theme.muted }]}>
              {STATUS_LABEL[document.status]} · {(document.sizeBytes / 1024 / 1024).toFixed(2)} MiB ·{' '}
              {formatDateTime(document.createdAt)}
            </Text>
          </View>
        ))}
        {documents.length === 0 ? <Body>Todavía no hay documentos en esta materia.</Body> : null}
        <Button title="Subir documento" onPress={() => void upload()} busy={busy} disabled={subject?.archived} />
        <Button title="Actualizar lista" onPress={() => void load()} variant="secondary" disabled={busy} />
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2] },
  title: { flexShrink: 1, fontFamily: Fonts.bold, fontSize: 20, lineHeight: 26 },
  meta: { fontFamily: Fonts.regular, fontSize: 13 },
  panelTitle: { fontFamily: Fonts.semibold, fontSize: 18 },
  row: { borderTopWidth: 1, paddingTop: space[3], gap: space[2] },
  actions: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
});
