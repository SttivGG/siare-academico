import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Body, Button, Eyebrow, Notice, Panel } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdaptiveAction, AdaptiveEvidenceStatus, AdaptiveLearningReport } from '@/lib/api';

import { activitiesApi } from './api';

const EVIDENCE_LABEL: Record<AdaptiveEvidenceStatus, string> = {
  SATISFACTORY: 'Desempeño satisfactorio',
  OBSERVED_DIFFICULTY: 'Requiere refuerzo',
  INSUFFICIENT_EVIDENCE: 'Evidencia insuficiente',
};

const ACTION_LABEL: Record<AdaptiveAction, string> = {
  PRACTICE_TOPIC: 'Practicar nuevamente',
  REVIEW_TOPIC: 'Repasar el tema',
  COLLECT_EVIDENCE: 'Evidencia insuficiente',
  MAINTAIN_LEVEL: 'Mantener el nivel',
};

export function AdaptiveLearning({
  subjectId,
  archived,
  busy,
  onOpenActivity,
  onBrowseCatalog,
}: {
  subjectId: string;
  archived: boolean;
  busy: boolean;
  onOpenActivity: (activityId: string) => void;
  onBrowseCatalog: () => void;
}) {
  const theme = useTheme();
  const [report, setReport] = useState<AdaptiveLearningReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setUnavailable(false);
      const data = await activitiesApi.getRecommendations(subjectId);
      if (data.status === 'UNAVAILABLE') {
        setReport(null);
        setUnavailable(true);
      } else {
        setReport(data);
      }
    } catch {
      setReport(null);
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const topicMap = new Map((report?.topics ?? []).map((t) => [t.topicId, t]));
  const recommendedSet = new Set((report?.recommendations ?? []).map((r) => r.topicId));
  const ordered = [
    ...(report?.recommendations.flatMap((rec) => {
      const topic = topicMap.get(rec.topicId);
      return topic ? [{ topic, action: rec.action, explanation: rec.explanation }] : [];
    }) ?? []),
    ...(report?.topics
      .filter((t) => !recommendedSet.has(t.topicId))
      .map((t) => ({ topic: t, action: null as AdaptiveAction | null, explanation: t.explanation })) ??
      []),
  ];

  return (
    <Panel>
      <Eyebrow>Aprendizaje adaptativo</Eyebrow>
      <Text style={[styles.title, { color: theme.text }]}>Recomendaciones de estudio</Text>
      <Body>Temas para seguir practicando según tus últimos intentos.</Body>

      {loading ? (
        <Body>Consultando recomendaciones…</Body>
      ) : unavailable ? (
        <View style={{ gap: space[2] }}>
          <Notice tone="error">El aprendizaje adaptativo no está disponible temporalmente.</Notice>
          <Button title="Volver a intentar" variant="secondary" onPress={() => void load()} />
        </View>
      ) : report ? (
        <View style={{ gap: space[3] }}>
          <View style={styles.statsRow}>
            <Badge>
              {report.observationCount === 1
                ? '1 intento considerado'
                : `${report.observationCount} intentos considerados`}
            </Badge>
            <Badge>
              {report.topics.length === 1
                ? '1 tema analizado'
                : `${report.topics.length} temas analizados`}
            </Badge>
            <Badge>{`Últimos ${report.windowDays} días`}</Badge>
          </View>

          {report.topics.length === 0 ? (
            <View style={[styles.box, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
              <Text style={[styles.subTitle, { color: theme.text }]}>Recopilar más evidencia</Text>
              <Body>Completa actividades para recibir recomendaciones sobre lo que puedes practicar.</Body>
              <Text style={[styles.hint, { color: theme.muted }]}>
                Evidencia recopilada: {report.observationCount} de {report.minimumObservations} intentos
              </Text>
              <Button title="Ver actividades" variant="secondary" onPress={onBrowseCatalog} />
            </View>
          ) : (
            <View style={{ gap: space[2] }}>
              {ordered.map(({ topic, action, explanation }) => (
                <View
                  key={topic.topicId}
                  style={[styles.box, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
                  <Badge>{action ? ACTION_LABEL[action] : EVIDENCE_LABEL[topic.status]}</Badge>
                  <Text style={[styles.subTitle, { color: theme.text }]}>{topic.topic}</Text>
                  <Text style={[styles.hint, { color: theme.text }]}>{explanation}</Text>
                  <Text style={[styles.hint, { color: theme.muted }]}>
                    Evidencia: {topic.observationCount} intentos (mínimo {report.minimumObservations})
                  </Text>
                  <Button
                    title={archived ? 'Consultar actividad →' : 'Practicar →'}
                    variant="primary"
                    disabled={busy}
                    onPress={() => onOpenActivity(topic.activityId)}
                  />
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: Fonts.bold, fontSize: 18 },
  subTitle: { fontFamily: Fonts.semibold, fontSize: 15 },
  hint: { fontFamily: Fonts.regular, fontSize: 13 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  box: {
    borderWidth: 1,
    borderRadius: 10,
    padding: space[3],
    gap: space[2],
  },
});
