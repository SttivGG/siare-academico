"use client";

import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api';

const evidenceLabel = {
  SATISFACTORY: 'Desempeño satisfactorio',
  OBSERVED_DIFFICULTY: 'Requiere refuerzo',
  INSUFFICIENT_EVIDENCE: 'Evidencia insuficiente',
};
const actionLabel = {
  PRACTICE_TOPIC: 'Practicar nuevamente',
  REVIEW_TOPIC: 'Repasar el tema',
  COLLECT_EVIDENCE: 'Recopilar más evidencia',
  MAINTAIN_LEVEL: 'Mantener el nivel alcanzado',
};
type Topic = {
  topicId: string;
  topic: string;
  activityId: string;
  status: keyof typeof evidenceLabel;
  observationCount: number;
  explanation: string;
};
type Report = {
  status: 'AVAILABLE' | 'INSUFFICIENT_EVIDENCE';
  observationCount: number;
  minimumObservations: number;
  windowDays: number;
  topics: Topic[];
  recommendations: { topicId: string; action: keyof typeof actionLabel; explanation: string }[];
};
type View = { key: string; report: Report | null };

function attempts(count: number) {
  return count === 1 ? '1 intento considerado' : `${count} intentos considerados`;
}

export function AdaptiveLearning({ subjectId, receipt, archived, busy, onOpen, onBrowse }: {
  subjectId: string;
  receipt: string;
  archived: boolean;
  busy: boolean;
  onOpen: (activityId: string) => void;
  onBrowse: () => void;
}) {
  const title = useId();
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<View>();
  const key = `${subjectId}:${receipt}:${retry}`;
  const current = view?.key === key ? view : undefined;

  useEffect(() => {
    let active = true;
    api<Report>(`subjects/${subjectId}/learning/recommendations`).then(
      report => { if (active) setView({ key, report }); },
      () => { if (active) setView({ key, report: null }); },
    );
    return () => { active = false; };
  }, [subjectId, key]);

  const report = current?.report;
  const topics = new Map(report?.topics.map(topic => [topic.topicId, topic]));
  const recommended = new Set(report?.recommendations.map(item => item.topicId));
  const ordered = [...(report?.recommendations.flatMap(item => {
    const topic = topics.get(item.topicId);
    return topic ? [{ topic, action: item.action }] : [];
  }) ?? []), ...(report?.topics.filter(topic => !recommended.has(topic.topicId)).map(topic => ({ topic, action: null })) ?? [])];
  const unavailable = !!current && !report;

  return <section className="adaptive-learning" aria-labelledby={title}>
    <h2 id={title}>Aprendizaje adaptativo</h2>
    <div aria-live="polite" aria-atomic="true">
      {unavailable && <p className="notice">El aprendizaje adaptativo no está disponible temporalmente.</p>}
      {report && <p className="hint">{attempts(report.observationCount)} en los últimos {report.windowDays} días.</p>}
    </div>
    {!current && <progress aria-label="Consultando recomendaciones" />}
    {unavailable && <button type="button" className="button secondary" onClick={() => setRetry(value => value + 1)}>Volver a intentar</button>}
    {report?.status === 'INSUFFICIENT_EVIDENCE' && <p className="notice">Evidencia insuficiente. Se necesitan al menos {report.minimumObservations} intentos por tema.</p>}
    {report && report.topics.length === 0 && <button type="button" className="button secondary" onClick={onBrowse}>Ver catálogo de actividades</button>}
    {ordered.length > 0 && <ul className="adaptive-learning-topics">
      {ordered.map(({ topic, action }) => <li key={topic.topicId}>
        <h3>{topic.topic}</h3>
        <p className="hint">{evidenceLabel[topic.status]} · {attempts(topic.observationCount)}</p>
        {action && <p><strong>{actionLabel[action]}</strong></p>}
        <p>{topic.explanation}</p>
        <button type="button" className="button secondary" disabled={busy}
          aria-label={`${archived ? 'Consultar actividad' : 'Abrir actividad'} de ${topic.topic}`}
          onClick={() => onOpen(topic.activityId)}>{archived ? 'Consultar actividad' : 'Abrir actividad'}</button>
      </li>)}
    </ul>}
  </section>;
}
