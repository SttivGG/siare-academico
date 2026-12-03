import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Body, Button, Divider, Eyebrow, Notice, Panel } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, errorMessage, type Activity, type ActivityType, type Document } from '@/lib/api';
import { newIdempotencyKey } from '@/lib/documents';

import { activitiesApi, GENERATION_ERROR_MESSAGES, type GenerationPayload } from './api';

const ACTIVITY_OPTIONS = {
  QUIZ: {
    name: 'Quiz',
    unit: 'preguntas',
    counts: [5, 10, 15] as const,
    initialCount: 10,
    description: 'Pon a prueba tus conocimientos mediante preguntas de selección múltiple.',
  },
  CROSSWORD: {
    name: 'Crucigrama',
    unit: 'términos',
    counts: [4, 6, 8] as const,
    initialCount: 4,
    description: 'Refuerza conceptos y definiciones de manera interactiva.',
  },
} as const;

export function ActivityGeneration({
  subjectId,
  documents,
  onGoToSources,
  onRefreshDocuments,
  onReady,
}: {
  subjectId: string;
  documents: Document[];
  onGoToSources: () => void;
  onRefreshDocuments: () => void;
  onReady: (activity: Activity) => void;
}) {
  const theme = useTheme();
  const readyDocuments = documents.filter(
    (doc) => doc.status === 'READY' && doc.aiPermission?.authorized === true,
  );

  const [type, setType] = useState<ActivityType>('QUIZ');
  const [count, setCount] = useState<number>(ACTIVITY_OPTIONS.QUIZ.initialCount);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [customTitle, setCustomTitle] = useState<string | undefined>(undefined);
  const [suggestedTitle, setSuggestedTitle] = useState<string>('');
  const [nameError, setNameError] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef<GenerationPayload | null>(null);

  const loadSuggestedName = useCallback(async (nextType: ActivityType) => {
    try {
      setNameError(false);
      const title = await activitiesApi.suggestedName(subjectId, nextType);
      setSuggestedTitle(title);
    } catch {
      setNameError(true);
    }
  }, [subjectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSuggestedName(type);
  }, [type, loadSuggestedName]);

  const validSelectedIds = selectedDocIds.filter((id) =>
    readyDocuments.some((doc) => doc.documentId === id),
  );

  const toggleDoc = (docId: string) => {
    pendingRef.current = null;
    setError(null);
    setSelectedDocIds((prev) => {
      const valid = prev.filter((id) => readyDocuments.some((d) => d.documentId === id));
      if (valid.includes(docId)) {
        return valid.filter((id) => id !== docId);
      }
      if (valid.length >= 5) return valid;
      return [...valid, docId];
    });
  };

  const selectType = (nextType: ActivityType) => {
    pendingRef.current = null;
    setError(null);
    setType(nextType);
    setCount(ACTIVITY_OPTIONS[nextType].initialCount);
  };

  const handleGenerate = async () => {
    if (busy) return;
    const effectiveTitle = (customTitle ?? suggestedTitle).trim();
    if (!effectiveTitle) {
      setError('Escribe un nombre para la actividad.');
      return;
    }
    if (validSelectedIds.length === 0) {
      setError('Selecciona entre uno y cinco documentos autorizados y con texto disponible.');
      return;
    }

    const payload: GenerationPayload = pendingRef.current ?? {
      documentIds: validSelectedIds,
      type,
      count,
      ...(customTitle?.trim() ? { title: customTitle.trim() } : {}),
      requestId: newIdempotencyKey(),
    };
    pendingRef.current = payload;

    try {
      setBusy(true);
      setError(null);
      const created = await activitiesApi.generate(subjectId, payload);
      pendingRef.current = null;
      setCustomTitle(undefined);
      onReady(created);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        pendingRef.current = null;
      }
      if (
        cause instanceof ApiError &&
        ['GENERATION_RESTART_REQUIRED', 'DRAFT_EXPIRED', 'IDEMPOTENCY_CONFLICT'].includes(cause.code)
      ) {
        pendingRef.current = null;
        setError('La solicitud anterior ya no se puede recuperar. Pulsa Generar para iniciar otra.');
      } else if (cause instanceof ApiError && GENERATION_ERROR_MESSAGES[cause.code]) {
        setError(GENERATION_ERROR_MESSAGES[cause.code]);
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  };

  const choice = ACTIVITY_OPTIONS[type];
  const displayTitle = customTitle ?? suggestedTitle;

  return (
    <Panel>
      <Eyebrow>Generación con IA</Eyebrow>
      <Text style={[styles.title, { color: theme.text }]}>Generar actividad</Text>
      <Body>Convierte tus apuntes y lecturas en una práctica para estudiar a tu ritmo.</Body>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <Divider />

      {/* Paso 1 */}
      <Text style={[styles.stepTitle, { color: theme.text }]}>1. Elige una actividad</Text>
      <View style={styles.typeGrid}>
        {(['QUIZ', 'CROSSWORD'] as const).map((itemType) => {
          const item = ACTIVITY_OPTIONS[itemType];
          const active = type === itemType;
          return (
            <Pressable
              key={itemType}
              disabled={busy}
              onPress={() => selectType(itemType)}
              style={[
                styles.typeCard,
                {
                  backgroundColor: active ? theme.selected : theme.surfaceRaised,
                  borderColor: active ? theme.link : theme.border,
                },
              ]}>
              <Text style={[styles.typeName, { color: theme.text }]}>{item.name}</Text>
              <Text style={[styles.typeDesc, { color: theme.muted }]}>{item.description}</Text>
            </Pressable>
          );
        })}
      </View>

      <Divider />

      {/* Paso 2 */}
      <View style={styles.stepHeader}>
        <Text style={[styles.stepTitle, { color: theme.text }]}>2. Selecciona tu material</Text>
        <Badge>{`${validSelectedIds.length} de 5`}</Badge>
      </View>
      <Text style={[styles.hint, { color: theme.muted }]}>
        Elige documentos con texto disponible y autorizados para usar con IA.
      </Text>

      {readyDocuments.length === 0 ? (
        <View style={[styles.emptyBox, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Prepara tu primer documento</Text>
          <Body>
            En Fuentes puedes añadir material, procesarlo y autorizar su uso con Google Gemini.
          </Body>
        </View>
      ) : (
        <View style={styles.docList}>
          {readyDocuments.map((doc) => {
            const checked = validSelectedIds.includes(doc.documentId);
            const disabled = busy || (validSelectedIds.length >= 5 && !checked);
            return (
              <Pressable
                key={doc.documentId}
                disabled={disabled}
                onPress={() => toggleDoc(doc.documentId)}
                style={[
                  styles.docRow,
                  {
                    backgroundColor: checked ? theme.selected : theme.surfaceRaised,
                    borderColor: checked ? theme.link : theme.border,
                    opacity: disabled && !checked ? 0.5 : 1,
                  },
                ]}>
                <Text style={[styles.checkbox, { color: checked ? theme.link : theme.muted }]}>
                  {checked ? '☑' : '☐'}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.docName, { color: theme.text }]}>{doc.originalFilename}</Text>
                  <Text style={[styles.hint, { color: theme.muted }]}>Disponible · Autorizado IA</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.sourceActions}>
        <Button title="Ir a Fuentes" variant="secondary" onPress={onGoToSources} disabled={busy} />
        <Button title="Actualizar documentos" variant="subtle" onPress={onRefreshDocuments} disabled={busy} />
      </View>

      <Divider />

      {/* Paso 3 */}
      <Text style={[styles.stepTitle, { color: theme.text }]}>3. Personaliza tu actividad</Text>
      <Text style={[styles.label, { color: theme.muted }]}>Nombre de la actividad</Text>
      <TextInput
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.surfaceRaised, borderColor: theme.border },
        ]}
        value={displayTitle}
        onChangeText={(text) => {
          pendingRef.current = null;
          setCustomTitle(text);
        }}
        maxLength={160}
        editable={!busy}
        placeholder={nameError ? 'Escribe un nombre' : 'Consultando nombre sugerido…'}
        placeholderTextColor={theme.muted}
      />
      {customTitle !== undefined && suggestedTitle ? (
        <Button
          title="Usar nombre sugerido"
          variant="subtle"
          onPress={() => setCustomTitle(undefined)}
          disabled={busy}
        />
      ) : null}

      <Text style={[styles.label, { color: theme.muted }]}>Cantidad de {choice.unit}</Text>
      <View style={styles.countRow}>
        {choice.counts.map((optionCount) => (
          <Button
            key={optionCount}
            title={`${optionCount} ${choice.unit}`}
            variant={count === optionCount ? 'primary' : 'secondary'}
            disabled={busy}
            onPress={() => {
              pendingRef.current = null;
              setCount(optionCount);
            }}
          />
        ))}
      </View>

      <View style={{ marginTop: space[3] }}>
        <Button
          title={busy ? 'Generando actividad con IA…' : 'Generar actividad'}
          variant="primary"
          busy={busy}
          disabled={readyDocuments.length === 0 || validSelectedIds.length === 0}
          onPress={() => void handleGenerate()}
        />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: Fonts.bold, fontSize: 20 },
  stepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepTitle: { fontFamily: Fonts.semibold, fontSize: 16 },
  hint: { fontFamily: Fonts.regular, fontSize: 12 },
  label: { fontFamily: Fonts.medium, fontSize: 13, marginTop: space[1] },
  typeGrid: { gap: space[2] },
  typeCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: space[3],
    gap: 4,
  },
  typeName: { fontFamily: Fonts.bold, fontSize: 15 },
  typeDesc: { fontFamily: Fonts.regular, fontSize: 13 },
  emptyBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: space[3],
    gap: space[1],
  },
  emptyTitle: { fontFamily: Fonts.semibold, fontSize: 14 },
  docList: { gap: space[2] },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderWidth: 1,
    borderRadius: 10,
    padding: space[3],
  },
  checkbox: { fontSize: 20 },
  docName: { fontFamily: Fonts.semibold, fontSize: 14 },
  sourceActions: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[3],
    fontFamily: Fonts.regular,
    fontSize: 14,
  },
  countRow: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
});
