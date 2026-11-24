import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { activitiesApi } from '@/features/activities/api';
import { documentsApi } from '@/features/documents/api';
import { subjectsApi } from '@/features/subjects/api';
import { useTheme } from '@/hooks/use-theme';
import {
  ApiError,
  errorMessage,
  type Activity,
  type ActivitySummary,
  type Document,
  type DocumentText,
  type Evaluation,
  type Subject,
} from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';
import { documentErrorMessage, newIdempotencyKey, STATUS_LABEL, validateDocument } from '@/lib/documents';

type TabType = 'sources' | 'reading' | 'catalog' | 'attempt';

export default function SubjectScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const subjectId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [activeTab, setActiveTab] = useState<TabType>('sources');
  const [subject, setSubject] = useState<Subject | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docText, setDocText] = useState<DocumentText | null>(null);

  // Activities state
  const [activities, setActivities] = useState<ActivitySummary[]>([]);
  const [activeActivity, setActiveActivity] = useState<Activity | null>(null);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);

  // Attempt lookup state
  const [lookupActivityId, setLookupActivityId] = useState('');
  const [lookupAttemptId, setLookupAttemptId] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [current, files, acts] = await Promise.all([
        subjectsApi.get(subjectId),
        documentsApi.list(subjectId),
        activitiesApi.list(subjectId).catch(() => []),
      ]);
      setSubject(current);
      setDocuments(files);
      setActivities(acts);
      if (files.length > 0 && !selectedDocId) {
        setSelectedDocId(files[0].documentId);
      }
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [subjectId, selectedDocId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Polling automático mientras algún documento se esté procesando, idéntico a la web
  useEffect(() => {
    if (!documents.some((d) => d.status === 'PROCESSING')) return;
    const interval = setInterval(() => {
      void load();
    }, 2500);
    return () => clearInterval(interval);
  }, [documents, load]);

  const handleProcessDoc = async (docId: string) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      const key = newIdempotencyKey();
      await documentsApi.process(docId, key);
      setMessage('Procesamiento solicitado. Extrayendo texto en segundo plano…');
      await load();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const loadDocumentText = useCallback(async (docId: string) => {
    try {
      setBusy(true);
      setError(null);
      const textData = await documentsApi.text(docId);
      setDocText(textData);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setError('El documento todavía se está procesando. Revisa su estado en la pestaña Fuentes.');
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  }, []);

  const openActivity = async (activityId: string) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      setEvaluation(null);
      setUserAnswers({});
      const act = await activitiesApi.get(activityId);
      setActiveActivity(act);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const submitQuiz = async () => {
    if (!activeActivity) return;
    try {
      setBusy(true);
      setError(null);
      const result = await activitiesApi.submit(activeActivity.activityId, userAnswers);
      setEvaluation(result);
      setMessage('¡Intento evaluado con éxito!');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleLookupAttempt = async () => {
    if (!lookupActivityId.trim() || !lookupAttemptId.trim()) {
      setError('Indica los identificadores de actividad e intento.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await activitiesApi.getAttempt(lookupActivityId.trim(), lookupAttemptId.trim());
      setEvaluation(res);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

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
      setMessage(`Documento “${asset.name}” subido correctamente. Pulsa "Procesar" para extraer el texto.`);
      await load();
    } catch (cause) {
      console.error('Error subiendo documento:', cause);
      setError(
        cause instanceof ApiError ? documentErrorMessage(cause.code) ?? cause.message : errorMessage(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.topBackRow}>
        <Button
          title="← Volver a mis materias"
          variant="subtle"
          onPress={() => router.replace('/materias')}
        />
      </View>

      <AppHeader
        title={subject?.name ?? 'Materia'}
        subtitle="Espacio de trabajo y cuaderno de estudio"
      />

      {error ? (
        <Notice tone="error">
          <Text style={{ color: theme.text }}>{error}</Text>
        </Notice>
      ) : null}

      {message ? (
        <Notice tone="success">
          <Text style={{ color: theme.text }}>{message}</Text>
        </Notice>
      ) : null}

      {/* Subject Overview Card */}
      {subject ? (
        <Panel>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: theme.link }]}>Espacio de trabajo</Text>
              <Text style={[styles.title, { color: theme.text }]}>{subject.name}</Text>
            </View>
            <Badge>{subject.archived ? 'Archivada' : 'Activa'}</Badge>
          </View>
          <Body>
            {subject.description || 'Añade una descripción para darle contexto a tu materia.'}
          </Body>

          <View style={styles.actions}>
            <Button
              title="Editar materia"
              variant="secondary"
              onPress={() => router.push({ pathname: '/materias/[id]/editar', params: { id: subject.id } })}
              disabled={subject.archived || busy}
            />
            {!subject.archived && (
              <Button
                title="Archivar"
                variant="danger"
                onPress={() => void archive()}
                disabled={busy}
              />
            )}
          </View>
        </Panel>
      ) : (
        <Body>Cargando materia…</Body>
      )}

      {/* Workspace Tabs */}
      <View style={styles.tabBar}>
        <Button
          title="Fuentes"
          variant={activeTab === 'sources' ? 'primary' : 'secondary'}
          onPress={() => setActiveTab('sources')}
        />
        <Button
          title="Lectura"
          variant={activeTab === 'reading' ? 'primary' : 'secondary'}
          onPress={() => {
            setActiveTab('reading');
            if (selectedDocId) void loadDocumentText(selectedDocId);
          }}
        />
        <Button
          title="Catálogo"
          variant={activeTab === 'catalog' ? 'primary' : 'secondary'}
          onPress={() => setActiveTab('catalog')}
        />
        <Button
          title="Intentos"
          variant={activeTab === 'attempt' ? 'primary' : 'secondary'}
          onPress={() => setActiveTab('attempt')}
        />
      </View>

      {/* TAB 1: Fuentes (Documentos) */}
      {activeTab === 'sources' && (
        <Panel>
          <Text style={[styles.panelTitle, { color: theme.text }]}>
            Documentos y Fuentes ({documents.length})
          </Text>
          <Body>Reúne tus lecturas para extraer fragmentos y generar actividades.</Body>

          <View style={styles.docList}>
            {documents.map((doc) => (
              <View
                key={doc.documentId}
                style={[
                  styles.docItem,
                  {
                    backgroundColor: theme.surfaceRaised,
                    borderColor: selectedDocId === doc.documentId ? theme.link : theme.border,
                  },
                ]}>
                <View style={styles.docHeader}>
                  <Text style={[styles.docName, { color: theme.text }]}>{doc.originalFilename}</Text>
                  <Badge>{STATUS_LABEL[doc.status]}</Badge>
                </View>
                <Text style={[styles.meta, { color: theme.muted }]}>
                  {(doc.sizeBytes / 1024 / 1024).toFixed(2)} MiB · {formatDateTime(doc.createdAt)}
                </Text>
                <View style={styles.docActions}>
                  {(doc.status === 'UPLOADED' || doc.status === 'FAILED') && !subject?.archived && (
                    <Button
                      title="Procesar"
                      variant="primary"
                      busy={busy}
                      onPress={() => void handleProcessDoc(doc.documentId)}
                    />
                  )}
                  <Button
                    title="Ver detalle"
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/materias/[id]/documento/[documentId]',
                        params: { id: subjectId, documentId: doc.documentId },
                      })
                    }
                  />
                  {doc.status === 'READY' && (
                    <Button
                      title="Lectura"
                      variant={selectedDocId === doc.documentId ? 'primary' : 'subtle'}
                      onPress={() => {
                        setSelectedDocId(doc.documentId);
                        setActiveTab('reading');
                        void loadDocumentText(doc.documentId);
                      }}
                    />
                  )}
                </View>
              </View>
            ))}
          </View>

          {documents.length === 0 ? <Body>Todavía no hay documentos en esta materia.</Body> : null}

          <View style={styles.sourcesBottomActions}>
            <Button
              title="Subir documento"
              variant="primary"
              onPress={() => void upload()}
              busy={busy}
              disabled={subject?.archived}
            />
            <Button title="Actualizar lista" onPress={() => void load()} variant="secondary" disabled={busy} />
          </View>
        </Panel>
      )}

      {/* TAB 2: Lectura Documental */}
      {activeTab === 'reading' && (
        <Panel>
          <Text style={[styles.panelTitle, { color: theme.text }]}>Lectura documental</Text>
          {selectedDocId ? (
            <>
              <Text style={[styles.hint, { color: theme.muted }]}>
                Fuente seleccionada: {documents.find((d) => d.documentId === selectedDocId)?.originalFilename}
              </Text>
              {docText ? (
                <View style={styles.readingContainer}>
                  <Text style={[styles.meta, { color: theme.link }]}>
                    {docText.unitCount} fragmentos procesados · Formato: {docText.fileType}
                  </Text>
                  {docText.fragments?.map((frag) => (
                    <View
                      key={frag.index}
                      style={[
                        styles.fragmentCard,
                        {
                          backgroundColor: theme.surfaceRaised,
                          borderColor: theme.border,
                        },
                      ]}>
                      <Text style={[styles.fragmentLabel, { color: theme.muted }]}>
                        {frag.unitType} #{frag.unitNumber}
                      </Text>
                      <Text style={[styles.fragmentText, { color: theme.text }]}>{frag.text}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={{ marginTop: space[3], gap: space[2] }}>
                  <Body>Cargando texto del documento…</Body>
                  <Button
                    title="Reintentar lectura"
                    variant="secondary"
                    busy={busy}
                    onPress={() => void loadDocumentText(selectedDocId)}
                  />
                </View>
              )}
            </>
          ) : (
            <Body>Selecciona un documento en la pestaña Fuentes para ver su lectura.</Body>
          )}
        </Panel>
      )}

      {/* TAB 3: Catálogo y Reproductor de Actividades */}
      {activeTab === 'catalog' && (
        <Panel>
          <Text style={[styles.panelTitle, { color: theme.text }]}>Catálogo de Actividades</Text>

          {activeActivity ? (
            <View style={styles.playerContainer}>
              <View style={styles.activityHeader}>
                <Text style={[styles.activityTitle, { color: theme.text }]}>{activeActivity.title}</Text>
                <Badge>{activeActivity.type}</Badge>
              </View>

              {activeActivity.type === 'QUIZ' ? (
                <View style={styles.quizQuestions}>
                  {activeActivity.content.questions.map((q, qIndex) => (
                    <View
                      key={q.id}
                      style={[
                        styles.questionCard,
                        {
                          backgroundColor: theme.surfaceRaised,
                          borderColor: theme.border,
                        },
                      ]}>
                      <Text style={[styles.questionPrompt, { color: theme.text }]}>
                        {qIndex + 1}. {q.prompt}
                      </Text>
                      <View style={styles.optionsList}>
                        {q.options.map((opt) => {
                          const isSelected = userAnswers[q.id] === opt.id;
                          return (
                            <Button
                              key={opt.id}
                              title={opt.text}
                              variant={isSelected ? 'primary' : 'secondary'}
                              onPress={() => {
                                setUserAnswers((prev) => ({ ...prev, [q.id]: opt.id }));
                              }}
                            />
                          );
                        })}
                      </View>
                    </View>
                  ))}

                  <View style={{ marginTop: space[2], gap: space[2] }}>
                    <Button
                      title="Enviar respuestas para evaluación"
                      variant="primary"
                      busy={busy}
                      onPress={submitQuiz}
                    />
                    <Button
                      title="Cerrar actividad"
                      variant="subtle"
                      onPress={() => {
                        setActiveActivity(null);
                        setEvaluation(null);
                      }}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.crosswordInfo}>
                  <Body>Crucigrama generado ({activeActivity.content.clues.length} pistas).</Body>
                  {activeActivity.content.clues.map((c) => (
                    <Text key={c.id} style={[styles.meta, { color: theme.text }]}>
                      {c.number}. {c.direction}: {c.clue}
                    </Text>
                  ))}
                  <Button
                    title="Cerrar crucigrama"
                    variant="subtle"
                    onPress={() => setActiveActivity(null)}
                  />
                </View>
              )}
            </View>
          ) : (
            <View style={styles.activityList}>
              <Body>Resuelve evaluaciones interactivas para reforzar tu aprendizaje.</Body>
              {activities.length === 0 ? (
                <Body>No hay actividades creadas en esta materia aún.</Body>
              ) : (
                activities.map((act) => (
                  <View
                    key={act.activityId}
                    style={[
                      styles.activityRow,
                      {
                        backgroundColor: theme.surfaceRaised,
                        borderColor: theme.border,
                      },
                    ]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.actName, { color: theme.text }]}>{act.title}</Text>
                      <Text style={[styles.meta, { color: theme.muted }]}>Tipo: {act.type}</Text>
                    </View>
                    <Button
                      title="Resolver"
                      variant="primary"
                      onPress={() => void openActivity(act.activityId)}
                    />
                  </View>
                ))
              )}
            </View>
          )}
        </Panel>
      )}

      {/* TAB 4: Intentos y Evaluaciones */}
      {activeTab === 'attempt' && (
        <Panel>
          <Text style={[styles.panelTitle, { color: theme.text }]}>Consultar Intentos</Text>
          <Body>Revisa la retroalimentación y puntuación de tus evaluaciones pasadas.</Body>

          <Text style={[styles.inputLabel, { color: theme.text }]}>ID de Actividad:</Text>
          <TextInput
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.surfaceRaised,
                borderColor: theme.border,
              },
            ]}
            placeholder="UUID de la actividad"
            placeholderTextColor={theme.muted}
            value={lookupActivityId}
            onChangeText={setLookupActivityId}
          />

          <Text style={[styles.inputLabel, { color: theme.text }]}>ID de Intento:</Text>
          <TextInput
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.surfaceRaised,
                borderColor: theme.border,
              },
            ]}
            placeholder="UUID del intento"
            placeholderTextColor={theme.muted}
            value={lookupAttemptId}
            onChangeText={setLookupAttemptId}
          />

          <View style={{ marginTop: space[2] }}>
            <Button
              title="Buscar intento"
              variant="primary"
              busy={busy}
              onPress={handleLookupAttempt}
            />
          </View>
        </Panel>
      )}

      {/* Evaluation Results Card (Shown when evaluation state exists) */}
      {evaluation && (
        <Panel>
          <View style={styles.titleRow}>
            <Text style={[styles.panelTitle, { color: theme.text }]}>Resultado de Evaluación</Text>
            <Badge>{`${evaluation.percentage}%`}</Badge>
          </View>
          <Body>
            Puntaje: {evaluation.points} / {evaluation.total} puntos
          </Body>
          <Text style={[styles.meta, { color: theme.muted }]}>
            Fecha: {formatDateTime(evaluation.occurredAt)}
          </Text>

          {evaluation.feedback ? (
            <Notice tone="info">
              <Text style={{ color: theme.text }}>{evaluation.feedback}</Text>
            </Notice>
          ) : null}

          <Divider />

          <Text style={[styles.eyebrow, { color: theme.link }]}>Desglose de respuestas</Text>
          {evaluation.items.map((item, idx) => (
            <View
              key={item.id || idx}
              style={[
                styles.evalItem,
                {
                  backgroundColor: theme.surfaceRaised,
                  borderLeftColor: item.correct ? '#22c55e' : '#ef4444',
                },
              ]}>
              <Text style={[styles.evalStatus, { color: item.correct ? '#22c55e' : '#ef4444' }]}>
                {item.correct ? '✓ Correcto' : '✗ Incorrecto'}
              </Text>
              <Text style={[styles.meta, { color: theme.text }]}>Esperado: {item.expected}</Text>
              {item.submitted && (
                <Text style={[styles.meta, { color: theme.muted }]}>Tu respuesta: {item.submitted}</Text>
              )}
              {item.feedback ? (
                <Text style={[styles.hint, { color: theme.muted }]}>{item.feedback}</Text>
              ) : null}
            </View>
          ))}
        </Panel>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBackRow: {
    marginBottom: space[1],
    alignItems: 'flex-start',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space[2],
  },
  eyebrow: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: Fonts.serif,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
  },
  panelTitle: {
    fontFamily: Fonts.serif,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: space[1],
  },
  meta: {
    fontFamily: Fonts.sans,
    fontSize: 13,
  },
  hint: {
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: space[2],
    flexWrap: 'wrap',
    marginTop: space[2],
  },
  tabBar: {
    flexDirection: 'row',
    gap: space[2],
    flexWrap: 'wrap',
  },
  docList: {
    gap: space[2],
    marginVertical: space[2],
  },
  docItem: {
    padding: space[3],
    borderRadius: 8,
    borderWidth: 1,
    gap: space[1],
  },
  docHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  docName: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  docActions: {
    flexDirection: 'row',
    gap: space[2],
    flexWrap: 'wrap',
    marginTop: space[1],
  },
  sourcesBottomActions: {
    gap: space[2],
    marginTop: space[3],
  },
  readingContainer: {
    gap: space[2],
    marginTop: space[2],
  },
  fragmentCard: {
    padding: space[3],
    borderRadius: 8,
    borderWidth: 1,
    gap: space[1],
  },
  fragmentLabel: {
    fontFamily: Fonts.mono,
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  fragmentText: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
  },
  playerContainer: {
    gap: space[3],
    marginTop: space[2],
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activityTitle: {
    fontFamily: Fonts.serif,
    fontSize: 17,
    fontWeight: '600',
    flex: 1,
  },
  quizQuestions: {
    gap: space[3],
  },
  questionCard: {
    padding: space[3],
    borderRadius: 8,
    borderWidth: 1,
    gap: space[2],
  },
  questionPrompt: {
    fontFamily: Fonts.sans,
    fontSize: 15,
    fontWeight: '600',
  },
  optionsList: {
    gap: space[2],
  },
  crosswordInfo: {
    gap: space[2],
  },
  activityList: {
    gap: space[2],
    marginTop: space[2],
  },
  activityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: space[3],
    borderRadius: 8,
    borderWidth: 1,
    gap: space[2],
  },
  actName: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    fontWeight: '600',
  },
  inputLabel: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: '500',
    marginTop: space[2],
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[3],
    fontFamily: Fonts.sans,
    fontSize: 14,
  },
  evalItem: {
    padding: space[3],
    borderRadius: 8,
    borderLeftWidth: 4,
    gap: space[1],
    marginTop: space[2],
  },
  evalStatus: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: '700',
  },
});
