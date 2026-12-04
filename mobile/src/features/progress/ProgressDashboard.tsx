import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Body, Button, Divider, Eyebrow, Notice, Panel } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { activitiesApi } from '@/features/activities/api';
import { subjectsApi } from '@/features/subjects/api';
import { useTheme } from '@/hooks/use-theme';
import {
  ApiError,
  type IndicatorsResponse,
  type ProgressPage,
  type Subject,
} from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';

import {
  formatDuration,
  formatPercent,
  indicatorQuery,
  initialDateRange,
  progressApi,
  type DateRange,
} from './api';

export function ProgressDashboard() {
  const theme = useTheme();
  const router = useRouter();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectsError, setSubjectsError] = useState<string | null>(null);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [draftRange, setDraftRange] = useState<DateRange>(() => initialDateRange());
  const [appliedQuery, setAppliedQuery] = useState<string>(
    () => indicatorQuery(initialDateRange()) ?? '',
  );
  const [dateError, setDateError] = useState<string | null>(null);

  const [indicators, setIndicators] = useState<IndicatorsResponse | null>(null);
  const [indicatorsLoading, setIndicatorsLoading] = useState(false);
  const [indicatorsError, setIndicatorsError] = useState<string | null>(null);

  const [cursors, setCursors] = useState<string[]>([]);
  const [progressPage, setProgressPage] = useState<ProgressPage | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [activityTitles, setActivityTitles] = useState<Record<string, string>>({});

  const loadSubjects = useCallback(async () => {
    try {
      setSubjectsLoading(true);
      setSubjectsError(null);
      const list = await subjectsApi.list();
      setSubjects(list);
      if (list.length > 0) {
        setSelectedSubjectId((current) => {
          if (current && list.some((s) => s.id === current)) return current;
          return (list.find((s) => !s.archived) ?? list[0]).id;
        });
      }
    } catch (cause) {
      const unavailable = cause instanceof ApiError && cause.status === 503;
      setSubjectsError(
        unavailable
          ? 'Servicio de materias temporalmente no disponible.'
          : 'No se pudieron consultar materias.',
      );
    } finally {
      setSubjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSubjects();
  }, [loadSubjects]);

  const loadIndicators = useCallback(async () => {
    if (!selectedSubjectId || !appliedQuery) return;
    try {
      setIndicatorsLoading(true);
      setIndicatorsError(null);
      const data = await progressApi.getIndicators(selectedSubjectId, appliedQuery);
      setIndicators(data);
    } catch (cause) {
      const unavailable = cause instanceof ApiError && cause.status === 503;
      setIndicatorsError(
        unavailable
          ? 'Servicio de indicadores temporalmente no disponible.'
          : 'No se pudo consultar indicadores.',
      );
    } finally {
      setIndicatorsLoading(false);
    }
  }, [selectedSubjectId, appliedQuery]);

  const currentCursor = cursors.at(-1);

  const loadProgress = useCallback(async () => {
    if (!selectedSubjectId) return;
    try {
      setProgressLoading(true);
      setProgressError(null);
      const page = await progressApi.getProgress(selectedSubjectId, currentCursor);
      setProgressPage(page);

      if (page.items.length > 0) {
        void Promise.all(
          page.items.map(async (item) => {
            try {
              const detail = await activitiesApi.get(item.activityId);
              if (detail.title) {
                setActivityTitles((prev) => ({ ...prev, [item.activityId]: detail.title }));
              }
            } catch {
              // Keep fallback title if catalog lookup fails
            }
          }),
        );
      }
    } catch (cause) {
      const unavailable = cause instanceof ApiError && cause.status === 503;
      setProgressError(
        unavailable
          ? 'Servicio de progreso temporalmente no disponible.'
          : 'No se pudo consultar progreso.',
      );
    } finally {
      setProgressLoading(false);
    }
  }, [selectedSubjectId, currentCursor]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadIndicators();
  }, [loadIndicators]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadProgress();
  }, [loadProgress]);

  const applyPeriod = () => {
    const next = indicatorQuery(draftRange);
    if (!next) {
      setDateError(
        'Selecciona un intervalo de hasta 31 días (YYYY-MM-DD), con la fecha inicial antes de la final o el mismo día.',
      );
      return;
    }
    setDateError(null);
    setAppliedQuery(next);
  };

  const setQuickDays = (days: number) => {
    const now = Date.now();
    const nextRange: DateRange = {
      start: new Date(now - (days - 1) * 86_400_000).toISOString().slice(0, 10),
      end: new Date(now).toISOString().slice(0, 10),
    };
    setDraftRange(nextRange);
    const q = indicatorQuery(nextRange);
    if (q) {
      setDateError(null);
      setAppliedQuery(q);
    }
  };

  const metrics = indicators?.status === 'AVAILABLE' ? indicators.indicators : null;

  return (
    <Panel>
      <Eyebrow>Seguimiento</Eyebrow>
      <Text style={[styles.heading, { color: theme.text }]}>Progreso académico</Text>

      {subjectsLoading ? (
        <Body>Cargando materias…</Body>
      ) : subjectsError ? (
        <View style={styles.statusBox}>
          <Notice tone="error">{subjectsError}</Notice>
          <Button
            title="Volver a consultar materias"
            variant="secondary"
            onPress={() => void loadSubjects()}
          />
        </View>
      ) : subjects.length === 0 ? (
        <View style={styles.statusBox}>
          <Body>Crea una materia para registrar tus primeros intentos.</Body>
          <Button
            title="Crear materia"
            variant="secondary"
            onPress={() => router.push('/materias/nueva')}
          />
        </View>
      ) : (
        <View style={styles.content}>
          {/* Subject selector */}
          <Text style={[styles.label, { color: theme.muted }]}>Materia</Text>
          <View style={styles.chipRow}>
            {subjects.map((subj) => {
              const selected = subj.id === selectedSubjectId;
              return (
                <Pressable
                  key={subj.id}
                  onPress={() => {
                    setSelectedSubjectId(subj.id);
                    setCursors([]);
                  }}
                  style={[
                    styles.subjectChip,
                    {
                      backgroundColor: selected ? theme.brand : theme.surfaceRaised,
                      borderColor: selected ? theme.link : theme.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.subjectChipText,
                      { color: selected ? theme.onBrand : theme.text },
                    ]}>
                    {subj.name}
                    {subj.archived ? ' (archivada)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Date filters */}
          <View style={styles.quickDates}>
            <Button title="Últimos 7 días" variant="subtle" onPress={() => setQuickDays(7)} />
            <Button title="Últimos 30 días" variant="subtle" onPress={() => setQuickDays(30)} />
          </View>

          <View style={styles.dateRow}>
            <View style={styles.dateField}>
              <Text style={[styles.label, { color: theme.muted }]}>Desde (UTC)</Text>
              <TextInput
                style={[
                  styles.dateInput,
                  { color: theme.text, backgroundColor: theme.surfaceRaised, borderColor: theme.border },
                ]}
                value={draftRange.start}
                onChangeText={(text) => {
                  setDraftRange((prev) => ({ ...prev, start: text }));
                  setDateError(null);
                }}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.muted}
                autoCapitalize="none"
              />
            </View>
            <View style={styles.dateField}>
              <Text style={[styles.label, { color: theme.muted }]}>Hasta (UTC)</Text>
              <TextInput
                style={[
                  styles.dateInput,
                  { color: theme.text, backgroundColor: theme.surfaceRaised, borderColor: theme.border },
                ]}
                value={draftRange.end}
                onChangeText={(text) => {
                  setDraftRange((prev) => ({ ...prev, end: text }));
                  setDateError(null);
                }}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.muted}
                autoCapitalize="none"
              />
            </View>
          </View>
          <Button title="Aplicar período" variant="secondary" onPress={applyPeriod} />
          {dateError ? <Notice tone="error">{dateError}</Notice> : null}

          <Divider />

          {/* Indicadores del período */}
          <View style={styles.subSection}>
            <Text style={[styles.subHeading, { color: theme.text }]}>Indicadores del período</Text>
            {indicatorsLoading ? (
              <Body>Cargando indicadores…</Body>
            ) : indicatorsError ? (
              <View style={styles.statusBox}>
                <Notice tone="error">{indicatorsError}</Notice>
                <Button
                  title="Volver a consultar indicadores"
                  variant="secondary"
                  onPress={() => void loadIndicators()}
                />
              </View>
            ) : indicators?.status === 'NO_DATA' ? (
              <Body>No hay intentos en el período seleccionado.</Body>
            ) : indicators?.status === 'PENDING_INGESTION' ? (
              <View style={styles.statusBox}>
                <Body>
                  Actualización pendiente. Los indicadores aparecerán cuando se procesen los intentos del período.
                </Body>
                <Button
                  title="Consultar indicadores de nuevo"
                  variant="secondary"
                  onPress={() => void loadIndicators()}
                />
              </View>
            ) : metrics ? (
              <View style={styles.metricsGrid}>
                <View style={[styles.metricBox, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
                  <Text style={[styles.metricLabel, { color: theme.muted }]}>Intentos realizados</Text>
                  <Text style={[styles.metricValue, { color: theme.text }]}>{metrics.attemptCount}</Text>
                </View>
                {metrics.averageScore != null && (
                  <View style={[styles.metricBox, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
                    <Text style={[styles.metricLabel, { color: theme.muted }]}>Calificación promedio</Text>
                    <Text style={[styles.metricValue, { color: theme.link }]}>
                      {formatPercent(metrics.averageScore)}
                    </Text>
                  </View>
                )}
                <View style={[styles.metricBox, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
                  <Text style={[styles.metricLabel, { color: theme.muted }]}>Duración registrada</Text>
                  <Text style={[styles.metricValue, { color: theme.text }]}>
                    {formatDuration(metrics.totalDurationMs)}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          <Divider />

          {/* Actividades con progreso */}
          <View style={styles.subSection}>
            <Text style={[styles.subHeading, { color: theme.text }]}>Actividades con progreso</Text>
            <Text style={[styles.hint, { color: theme.muted }]}>Historial completo de la materia.</Text>

            {progressLoading ? (
              <Body>Cargando progreso…</Body>
            ) : progressError ? (
              <View style={styles.statusBox}>
                <Notice tone="error">{progressError}</Notice>
                <Button
                  title="Volver a consultar progreso"
                  variant="secondary"
                  onPress={() => void loadProgress()}
                />
              </View>
            ) : progressPage?.status === 'NO_DATA' ? (
              <Body>Aún no hay intentos en esta materia.</Body>
            ) : progressPage?.status === 'PENDING_INGESTION' ? (
              <View style={styles.statusBox}>
                <Body>Hay intentos registrados. El progreso está pendiente de actualización.</Body>
                <Button
                  title="Consultar progreso de nuevo"
                  variant="secondary"
                  onPress={() => void loadProgress()}
                />
              </View>
            ) : progressPage?.status === 'AVAILABLE' ? (
              <View style={styles.progressList}>
                {progressPage.items.length === 0 ? (
                  <Body>No hay más actividades con progreso.</Body>
                ) : (
                  progressPage.items.map((item) => (
                    <View
                      key={item.activityId}
                      style={[
                        styles.activityRow,
                        { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
                      ]}>
                      <View style={styles.activityHeader}>
                        <Text style={[styles.activityTitle, { color: theme.text }]}>
                          {activityTitles[item.activityId] ?? `Actividad ${item.activityId.slice(0, 8)}`}
                        </Text>
                        <Badge>{`${item.attemptCount} ${item.attemptCount === 1 ? 'intento' : 'intentos'}`}</Badge>
                      </View>
                      <View style={styles.activityMetrics}>
                        <Text style={[styles.hint, { color: theme.muted }]}>
                          Mejor: <Text style={{ color: theme.text, fontFamily: Fonts.semibold }}>{formatPercent(item.bestScore)}</Text>
                          {' · '}Última: <Text style={{ color: theme.text, fontFamily: Fonts.semibold }}>{formatPercent(item.lastScore)}</Text>
                        </Text>
                        <Text style={[styles.hint, { color: theme.muted }]}>
                          Último intento: {formatDateTime(item.lastAttemptAt)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}

                {(currentCursor || progressPage.nextCursor) && (
                  <View style={styles.paginationRow}>
                    <Button
                      title="Página anterior"
                      variant="secondary"
                      disabled={!currentCursor}
                      onPress={() => setCursors((prev) => prev.slice(0, -1))}
                    />
                    <Text style={[styles.hint, { color: theme.muted }]}>
                      Página {cursors.length + 1}
                    </Text>
                    <Button
                      title="Página siguiente"
                      variant="secondary"
                      disabled={!progressPage.nextCursor}
                      onPress={() => {
                        if (progressPage.nextCursor) {
                          setCursors((prev) => [...prev, progressPage.nextCursor!]);
                        }
                      }}
                    />
                  </View>
                )}
              </View>
            ) : null}
          </View>
        </View>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  heading: { fontFamily: Fonts.bold, fontSize: 20 },
  subHeading: { fontFamily: Fonts.semibold, fontSize: 16 },
  content: { gap: space[3] },
  statusBox: { gap: space[2] },
  label: { fontFamily: Fonts.medium, fontSize: 12 },
  hint: { fontFamily: Fonts.regular, fontSize: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  subjectChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  subjectChipText: { fontFamily: Fonts.semibold, fontSize: 13 },
  quickDates: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
  dateRow: { flexDirection: 'row', gap: space[2] },
  dateField: { flex: 1, gap: space[1] },
  dateInput: {
    height: 40,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[2],
    fontFamily: Fonts.mono,
    fontSize: 13,
  },
  subSection: { gap: space[2] },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  metricBox: {
    flexGrow: 1,
    minWidth: '45%',
    padding: space[3],
    borderRadius: 10,
    borderWidth: 1,
    gap: 4,
  },
  metricLabel: { fontFamily: Fonts.regular, fontSize: 12 },
  metricValue: { fontFamily: Fonts.bold, fontSize: 18 },
  progressList: { gap: space[2] },
  activityRow: {
    padding: space[3],
    borderRadius: 10,
    borderWidth: 1,
    gap: space[1],
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[2],
  },
  activityTitle: { fontFamily: Fonts.semibold, fontSize: 14, flex: 1 },
  activityMetrics: { gap: 2 },
  paginationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space[2],
    marginTop: space[1],
  },
});
