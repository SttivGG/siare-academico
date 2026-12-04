import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppHeader, Badge, Body, Button, Divider, Notice, Panel, Screen } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { ActivityGeneration } from '@/features/activities/ActivityGeneration';
import { ActivityPlayer, EvaluationView } from '@/features/activities/ActivityPlayer';
import { AdaptiveLearning } from '@/features/activities/AdaptiveLearning';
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

type TabType = 'sources' | 'reading' | 'generate' | 'catalog' | 'attempt';

const UNIT_LABELS: Record<string, string> = {
  page: 'Página',
  slide: 'Diapositiva',
  section: 'Sección',
  image: 'Imagen',
};

const WARNING_LABELS: Record<string, string> = {
  PROVENANCE_UNVERIFIED:
    'Este documento contiene credenciales C2PA. Su firma y procedencia no han sido verificadas.',
  OCR_APPLIED: 'Se aplicó reconocimiento OCR. El texto puede contener errores.',
  ASSOCIATED_FILES_IGNORED:
    'Los archivos asociados se conservan en el original y se omiten en la lectura.',
};

export default function SubjectScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const subjectId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [activeTab, setActiveTab] = useState<TabType>('sources');
  const [subject, setSubject] = useState<Subject | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [authorizeOnUpload, setAuthorizeOnUpload] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docText, setDocText] = useState<DocumentText | null>(null);

  // Activities & catalog state
  const [activities, setActivities] = useState<ActivitySummary[]>([]);
  const [catalogCursor, setCatalogCursor] = useState<string | null>(null);
  const [activeActivity, setActiveActivity] = useState<Activity | null>(null);

  // Attempts & evaluation lookup state
  const [recentEvaluations, setRecentEvaluations] = useState<Evaluation[]>([]);
  const [lookedUpEvaluation, setLookedUpEvaluation] = useState<Evaluation | null>(null);
  const [lookedUpActivity, setLookedUpActivity] = useState<Activity | null>(null);
  const [lookupActivityId, setLookupActivityId] = useState('');
  const [lookupAttemptId, setLookupAttemptId] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCatalog = useCallback(
    async (cursor?: string) => {
      const page = await activitiesApi.list(subjectId, cursor);
      setActivities((prev) => {
        const merged = cursor ? [...prev, ...page.items] : page.items;
        return [...new Map(merged.map((item) => [item.activityId, item])).values()];
      });
      setCatalogCursor(page.nextCursor);
    },
    [subjectId],
  );

  const load = useCallback(async () => {
    try {
      const [current, files] = await Promise.all([
        subjectsApi.get(subjectId),
        documentsApi.list(subjectId),
      ]);
      const sortedFiles = [...files].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
      setSubject(current);
      setDocuments(sortedFiles);
      if (sortedFiles.length > 0) {
        setSelectedDocId((prev) => prev ?? sortedFiles[0].documentId);
      }
      await loadCatalog().catch(() => undefined);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [subjectId, loadCatalog]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Polling automático mientras algún documento se esté procesando, igual que en la web
  useEffect(() => {
    if (!documents.some((d) => d.status === 'PROCESSING')) return;
    const interval = setInterval(() => {
      void load();
    }, 2500);
    return () => clearInterval(interval);
  }, [documents, load]);

  const loadDocumentText = useCallback(async (docId: string) => {
    try {
      setBusy(true);
      setError(null);
      setDocText(null);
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

  const handleProcessDoc = async (docId: string) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      await documentsApi.process(docId, newIdempotencyKey());
      setMessage('Procesamiento solicitado. Extrayendo texto en segundo plano…');
      await load();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAiPermission = async (doc: Document) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      const nextAuthorized = !(doc.aiPermission?.authorized ?? false);
      const aiPermission = await documentsApi.updateAiPermission(doc.documentId, nextAuthorized);
      setDocuments((prev) =>
        prev.map((item) => (item.documentId === doc.documentId ? { ...item, aiPermission } : item)),
      );
      setMessage(
        nextAuthorized
          ? 'Autorización de IA guardada.'
          : 'Autorización retirada. El documento sigue disponible en Fuentes.',
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const openActivity = async (activityId: string) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      const act = await activitiesApi.get(activityId);
      setActiveActivity(act);
      setActiveTab('catalog');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleActivityGenerated = (created: Activity) => {
    void loadCatalog();
    Alert.alert(
      'Tu actividad está lista',
      `Se publicó “${created.title}”. ¿Quieres empezar a resolverla ahora?`,
      [
        {
          text: 'Más tarde',
          style: 'cancel',
          onPress: () => setActiveTab('catalog'),
        },
        {
          text: 'Empezar a estudiar',
          onPress: () => {
            setActiveActivity(created);
            setActiveTab('catalog');
          },
        },
      ],
    );
  };

  const handleEvaluated = (evaluation: Evaluation) => {
    setRecentEvaluations((prev) => [
      evaluation,
      ...prev.filter((item) => item.attemptId !== evaluation.attemptId),
    ]);
  };

  const handleLookupAttempt = async (actId = lookupActivityId, attId = lookupAttemptId) => {
    if (!actId.trim() || !attId.trim()) {
      setError('Indica los identificadores de actividad e intento.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await activitiesApi.getAttempt(actId.trim(), attId.trim());
      if (res.subjectId !== subjectId) {
        throw new Error('El resultado pertenece a otra materia.');
      }
      const detail = await activitiesApi.get(res.activityId).catch(() => null);
      setLookedUpEvaluation(res);
      setLookedUpActivity(detail);
      handleEvaluated(res);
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
    setMessage(null);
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
      await documentsApi.upload(subject.id, asset, authorizeOnUpload);
      setAuthorizeOnUpload(false);
      setMessage(
        `Archivo “${asset.name}” guardado. Pulsa "Procesar" para extraer su texto.`,
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? documentErrorMessage(cause.code) ?? cause.message
          : errorMessage(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  const filteredDocuments = documents.filter((doc) =>
    doc.originalFilename.toLowerCase().includes(docSearch.trim().toLowerCase()),
  );
  const receiptKey = recentEvaluations.map((e) => e.attemptId).sort().join(',');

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

      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}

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
              onPress={() =>
                router.push({ pathname: '/materias/[id]/editar', params: { id: subject.id } })
              }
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
        {!subject?.archived && (
          <Button
            title="Generar ✨"
            variant={activeTab === 'generate' ? 'primary' : 'secondary'}
            onPress={() => setActiveTab('generate')}
          />
        )}
        <Button
          title="Actividades"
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
          <View style={styles.titleRow}>
            <Text style={[styles.panelTitle, { color: theme.text }]}>
              Fuentes ({documents.length})
            </Text>
            <Button title="Actualizar" variant="subtle" onPress={() => void load()} disabled={busy} />
          </View>
          <Body>Reúne tus lecturas para extraer fragmentos y generar actividades.</Body>

          {!subject?.archived && (
            <View
              style={[
                styles.uploadBox,
                { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
              ]}>
              <Text style={[styles.hint, { color: theme.muted }]}>
                PDF, DOCX, PPTX, JPG, JPEG o PNG · Máximo 15 MiB.
              </Text>
              <Pressable
                disabled={busy}
                onPress={() => setAuthorizeOnUpload((v) => !v)}
                style={styles.permissionToggle}>
                <Text style={[styles.checkbox, { color: authorizeOnUpload ? theme.link : theme.muted }]}>
                  {authorizeOnUpload ? '☑' : '☐'}
                </Text>
                <Text style={[styles.hint, { color: theme.text, flex: 1 }]}>
                  Autorizo uso opcional con Google Gemini para generar actividades de estudio.
                </Text>
              </Pressable>
              <Button
                title="Seleccionar y subir documento"
                variant="primary"
                onPress={() => void upload()}
                busy={busy}
              />
            </View>
          )}

          {documents.length > 0 && (
            <TextInput
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceRaised, borderColor: theme.border },
              ]}
              placeholder="Buscar documentos por nombre…"
              placeholderTextColor={theme.muted}
              value={docSearch}
              onChangeText={setDocSearch}
            />
          )}

          <View style={styles.docList}>
            {filteredDocuments.map((doc) => {
              const aiAuthorized = doc.aiPermission?.authorized === true;
              const failReason = documentErrorMessage(doc.errorCode);
              return (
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
                    {(doc.sizeBytes / 1024).toFixed(1)} KiB · {formatDateTime(doc.createdAt)}
                  </Text>
                  <Text style={[styles.hint, { color: aiAuthorized ? theme.link : theme.muted }]}>
                    Uso con IA: {aiAuthorized ? 'Autorizado (Google Gemini)' : 'Sin autorización'}
                  </Text>

                  {doc.status === 'FAILED' && failReason ? (
                    <Notice tone="error">{failReason}</Notice>
                  ) : null}

                  <View style={styles.docActions}>
                    {(doc.status === 'UPLOADED' || doc.status === 'FAILED') && !subject?.archived && (
                      <Button
                        title={doc.status === 'UPLOADED' ? 'Procesar' : 'Reintentar'}
                        variant="primary"
                        busy={busy}
                        onPress={() => void handleProcessDoc(doc.documentId)}
                      />
                    )}
                    {doc.status === 'READY' && (
                      <Button
                        title="Lectura"
                        variant={selectedDocId === doc.documentId ? 'primary' : 'secondary'}
                        onPress={() => {
                          setSelectedDocId(doc.documentId);
                          setActiveTab('reading');
                          void loadDocumentText(doc.documentId);
                        }}
                      />
                    )}
                    {!subject?.archived && (
                      <Button
                        title={aiAuthorized ? 'Retirar IA' : 'Autorizar IA'}
                        variant="secondary"
                        disabled={busy}
                        onPress={() => void handleToggleAiPermission(doc)}
                      />
                    )}
                    <Button
                      title="Detalle"
                      variant="subtle"
                      onPress={() =>
                        router.push({
                          pathname: '/materias/[id]/documento/[documentId]',
                          params: { id: subjectId, documentId: doc.documentId },
                        })
                      }
                    />
                  </View>
                </View>
              );
            })}
          </View>

          {documents.length === 0 ? (
            <Body>Todavía no hay documentos en esta materia.</Body>
          ) : filteredDocuments.length === 0 ? (
            <Body>No hay documentos que coincidan con tu búsqueda.</Body>
          ) : null}
        </Panel>
      )}

      {/* TAB 2: Lectura Documental */}
      {activeTab === 'reading' && (
        <Panel>
          <Text style={[styles.panelTitle, { color: theme.text }]}>Lectura académica</Text>
          {selectedDocId ? (
            <>
              <Text style={[styles.hint, { color: theme.muted }]}>
                Fuente seleccionada:{' '}
                {documents.find((d) => d.documentId === selectedDocId)?.originalFilename ?? 'Documento'}
              </Text>
              {docText ? (
                <View style={styles.readingContainer}>
                  <Text style={[styles.meta, { color: theme.link }]}>
                    {docText.unitCount} unidades · Formato: {docText.fileType}
                  </Text>
                  {docText.warnings.map((w, idx) => (
                    <Notice key={idx} tone="info">
                      {WARNING_LABELS[w] ?? 'El documento se procesó con advertencias.'}
                    </Notice>
                  ))}
                  {docText.fragments.map((frag) => (
                    <View
                      key={`${frag.index}-${frag.unitNumber}`}
                      style={[
                        styles.fragmentCard,
                        { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
                      ]}>
                      <Text style={[styles.fragmentLabel, { color: theme.muted }]}>
                        {UNIT_LABELS[frag.unitType] ?? 'Unidad'} {frag.unitNumber} · Fragmento{' '}
                        {frag.index}
                      </Text>
                      <Text style={[styles.fragmentText, { color: theme.text }]}>{frag.text}</Text>
                    </View>
                  ))}
                  {docText.fragments.length === 0 && docText.text ? (
                    <Text style={[styles.fragmentText, { color: theme.text }]}>{docText.text}</Text>
                  ) : null}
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
            <Body>Selecciona un documento listo en la pestaña Fuentes para leerlo aquí.</Body>
          )}
        </Panel>
      )}

      {/* TAB 3: Generación de Actividades con IA */}
      {activeTab === 'generate' && !subject?.archived && (
        <ActivityGeneration
          subjectId={subjectId}
          documents={documents}
          onGoToSources={() => setActiveTab('sources')}
          onRefreshDocuments={() => void load()}
          onReady={handleActivityGenerated}
        />
      )}

      {/* TAB 4: Catálogo y Reproductor de Actividades */}
      {activeTab === 'catalog' && (
        <>
          {activeActivity ? (
            <ActivityPlayer
              activity={activeActivity}
              archived={subject?.archived ?? false}
              onEvaluated={handleEvaluated}
              onClose={() => setActiveActivity(null)}
            />
          ) : (
            <Panel>
              <View style={styles.titleRow}>
                <Text style={[styles.panelTitle, { color: theme.text }]}>Mis actividades</Text>
                <Button
                  title="Actualizar"
                  variant="subtle"
                  disabled={busy}
                  onPress={() => void loadCatalog()}
                />
              </View>
              <Body>Resuelve evaluaciones interactivas para reforzar tu aprendizaje.</Body>

              <View style={styles.activityList}>
                {activities.length === 0 ? (
                  <Body>Todavía no hay actividades publicadas en esta materia.</Body>
                ) : (
                  activities.map((act) => (
                    <View
                      key={act.activityId}
                      style={[
                        styles.activityRow,
                        { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
                      ]}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.actBadges}>
                          <Badge>{act.type === 'QUIZ' ? 'Quiz' : 'Crucigrama'}</Badge>
                          {act.generatedWithAi ? <Badge>Generada con IA</Badge> : null}
                        </View>
                        <Text style={[styles.actName, { color: theme.text }]}>{act.title}</Text>
                      </View>
                      <Button
                        title="Resolver"
                        variant="primary"
                        disabled={busy || !act.available}
                        onPress={() => void openActivity(act.activityId)}
                      />
                    </View>
                  ))
                )}
              </View>

              {catalogCursor ? (
                <View style={{ marginTop: space[2] }}>
                  <Button
                    title="Cargar más actividades"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => void loadCatalog(catalogCursor)}
                  />
                </View>
              ) : null}
            </Panel>
          )}
        </>
      )}

      {/* TAB 5: Intentos y Evaluaciones */}
      {activeTab === 'attempt' && (
        <View style={{ gap: space[3] }}>
          <Panel>
            <Text style={[styles.panelTitle, { color: theme.text }]}>Tus intentos</Text>
            {recentEvaluations.length > 0 ? (
              <View style={styles.activityList}>
                {recentEvaluations.map((ev) => (
                  <View
                    key={ev.attemptId}
                    style={[
                      styles.activityRow,
                      { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
                    ]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.actName, { color: theme.text }]}>
                        {activities.find((a) => a.activityId === ev.activityId)?.title ??
                          (ev.activityType === 'QUIZ' ? 'Quiz' : 'Crucigrama')}
                      </Text>
                      <Text style={[styles.hint, { color: theme.muted }]}>
                        {ev.points}/{ev.total} ({ev.percentage}%) · {formatDateTime(ev.occurredAt)}
                      </Text>
                    </View>
                    <Button
                      title="Ver resultado"
                      variant="secondary"
                      disabled={busy}
                      onPress={() => void handleLookupAttempt(ev.activityId, ev.attemptId)}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <Body>Completa una actividad para revisar aquí tus respuestas.</Body>
            )}

            <Divider />

            <Button
              title="Ver progreso académico en Inicio →"
              variant="secondary"
              onPress={() => router.push('/inicio')}
            />

            <Divider />

            <Text style={[styles.hint, { color: theme.muted }]}>
              También puedes consultar un intento guardado por su identificador:
            </Text>
            <TextInput
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceRaised, borderColor: theme.border },
              ]}
              placeholder="UUID de la actividad"
              placeholderTextColor={theme.muted}
              value={lookupActivityId}
              onChangeText={setLookupActivityId}
              autoCapitalize="none"
            />
            <TextInput
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceRaised, borderColor: theme.border },
              ]}
              placeholder="UUID del intento"
              placeholderTextColor={theme.muted}
              value={lookupAttemptId}
              onChangeText={setLookupAttemptId}
              autoCapitalize="none"
            />
            <Button
              title="Buscar intento"
              variant="primary"
              busy={busy}
              onPress={() => void handleLookupAttempt()}
            />
          </Panel>

          {lookedUpEvaluation ? (
            <EvaluationView result={lookedUpEvaluation} activity={lookedUpActivity} />
          ) : null}
        </View>
      )}

      {/* Aprendizaje Adaptativo (visible cuando no se está generando o resolviendo) */}
      {activeTab !== 'generate' && !activeActivity && (
        <AdaptiveLearning
          key={receiptKey}
          subjectId={subjectId}
          archived={subject?.archived ?? false}
          busy={busy}
          onOpenActivity={(actId) => void openActivity(actId)}
          onBrowseCatalog={() => setActiveTab('catalog')}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBackRow: { marginBottom: space[1], alignItems: 'flex-start' },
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
  title: { fontFamily: Fonts.bold, fontSize: 20, lineHeight: 26 },
  panelTitle: { fontFamily: Fonts.semibold, fontSize: 18, marginBottom: space[1] },
  meta: { fontFamily: Fonts.regular, fontSize: 13 },
  hint: { fontFamily: Fonts.regular, fontSize: 12 },
  actions: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap', marginTop: space[2] },
  tabBar: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
  uploadBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: space[3],
    gap: space[2],
  },
  permissionToggle: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  checkbox: { fontSize: 20 },
  docList: { gap: space[2], marginVertical: space[2] },
  docItem: { padding: space[3], borderRadius: 10, borderWidth: 1, gap: space[1] },
  docHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[2],
  },
  docName: { fontFamily: Fonts.semibold, fontSize: 14, flex: 1 },
  docActions: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap', marginTop: space[1] },
  readingContainer: { gap: space[2], marginTop: space[2] },
  fragmentCard: { padding: space[3], borderRadius: 8, borderWidth: 1, gap: space[1] },
  fragmentLabel: {
    fontFamily: Fonts.mono,
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  fragmentText: { fontFamily: Fonts.regular, fontSize: 13, lineHeight: 19 },
  activityList: { gap: space[2], marginTop: space[2] },
  activityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: space[3],
    borderRadius: 10,
    borderWidth: 1,
    gap: space[2],
  },
  actBadges: { flexDirection: 'row', gap: space[1], flexWrap: 'wrap' },
  actName: { fontFamily: Fonts.semibold, fontSize: 14 },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[3],
    fontFamily: Fonts.regular,
    fontSize: 14,
  },
});
