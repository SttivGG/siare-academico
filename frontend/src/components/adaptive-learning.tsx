"use client";

import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api';
import { Icon } from './ui/icon';
import styles from './subject-notebook.module.css';

const evidenceLabel = {
  SATISFACTORY: 'Desempeño satisfactorio',
  OBSERVED_DIFFICULTY: 'Requiere refuerzo',
  INSUFFICIENT_EVIDENCE: 'Evidencia insuficiente',
};
const actions = {
  PRACTICE_TOPIC: { label: 'Practicar nuevamente', icon: 'repeat' },
  REVIEW_TOPIC: { label: 'Repasar el tema', icon: 'book' },
  COLLECT_EVIDENCE: { label: 'Recopilar más evidencia', icon: 'evidence' },
  MAINTAIN_LEVEL: { label: 'Mantener el nivel', icon: 'check' },
} as const;
type Topic = {
  topicId: string;
  topic: string;
  activityId: string;
  status: keyof typeof evidenceLabel;
  observationCount: number;
  explanation: string;
};
type Report = {
  status: 'AVAILABLE' | 'INSUFFICIENT_EVIDENCE' | 'UNAVAILABLE';
  observationCount: number;
  minimumObservations: number;
  windowDays: number;
  topics: Topic[];
  recommendations: { topicId: string; action: keyof typeof actions; explanation: string }[];
};
type View = { key: string; report: Report | null };

function attempts(count: number) {
  return count === 1 ? '1 intento considerado' : `${count} intentos considerados`;
}
function EvidenceProgress({ count, minimum }: { count: number; minimum: number }) {
  const collected = count < minimum ? `${count} de ${minimum} intentos` : `${count} ${count === 1 ? 'intento' : 'intentos'} · mínimo ${minimum}`;
  return <div className={styles.evidenceProgress}>
    <span>Evidencia recopilada: <strong>{collected}</strong></span>
    <progress aria-label="Evidencia recopilada" aria-valuetext={collected} value={Math.min(count, minimum)} max={minimum} />
  </div>;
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

  const report = current?.report?.status === 'UNAVAILABLE' ? null : current?.report;
  const topics = new Map(report?.topics.map(topic => [topic.topicId, topic]));
  const recommended = new Set(report?.recommendations.map(item => item.topicId));
  const ordered = [...(report?.recommendations.flatMap(item => {
    const topic = topics.get(item.topicId);
    return topic ? [{ topic, action: item.action, explanation: item.explanation }] : [];
  }) ?? []), ...(report?.topics.filter(topic => !recommended.has(topic.topicId))
    .map(topic => ({ topic, action: null, explanation: topic.explanation })) ?? [])];
  const unavailable = !!current && !report;

  return <section className={`adaptive-learning ${styles.adaptive}`} aria-labelledby={title}>
    <header className={styles.adaptiveHeading}>
      <span className={styles.panelIcon}><Icon name="study" /></span>
      <div><h3 id={title}>Aprendizaje adaptativo</h3><p>Temas para seguir practicando según tus últimos intentos.</p></div>
    </header>
    {report && <ul className={styles.adaptiveStats} aria-label="Datos del análisis">
      <li>{attempts(report.observationCount)}</li>
      <li>{report.topics.length} {report.topics.length === 1 ? 'tema analizado' : 'temas analizados'}</li>
      <li>Últimos {report.windowDays} días</li>
    </ul>}
    {!current && <p className={styles.panelStatus} role="status">Consultando recomendaciones…</p>}
    {unavailable && <div className={styles.adaptiveNotice}>
      <p className="notice error" role="status">El aprendizaje adaptativo no está disponible temporalmente.</p>
      <button type="button" className="button secondary" onClick={() => setRetry(value => value + 1)}>Volver a intentar</button>
    </div>}
    {report && report.topics.length === 0 && <div className={styles.adaptiveNotice}>
      <strong><Icon name="evidence" /> Recopilar más evidencia</strong>
      <p>Completa actividades para recibir recomendaciones sobre lo que puedes practicar.</p>
      <EvidenceProgress count={report.observationCount} minimum={report.minimumObservations} />
      <button type="button" className="button secondary" onClick={onBrowse}>Ver actividades</button>
    </div>}
    {report && ordered.length > 0 && <ul className="adaptive-learning-topics">
      {ordered.map(({ topic, action, explanation }) => <li key={topic.topicId} className={styles.topic} data-evidence={topic.status} data-action={action}>
        <div className={styles.topicMeta}>
          <span className={styles.evidence}><Icon name={action ? actions[action].icon : 'evidence'} />
            {action ? actions[action].label : evidenceLabel[topic.status]}</span>
        </div>
        <h4>{topic.topic}</h4>
        <p>{explanation}</p>
        <div className={styles.topicActions}>
          <EvidenceProgress count={topic.observationCount} minimum={report.minimumObservations} />
          <button type="button" className="button primary" disabled={busy}
            aria-label={`${archived ? 'Consultar actividad' : 'Practicar'} de ${topic.topic}`}
            onClick={() => onOpen(topic.activityId)}>{archived ? 'Consultar actividad' : 'Practicar'} <Icon name="arrow" /></button>
        </div>
      </li>)}
    </ul>}
  </section>;
}
