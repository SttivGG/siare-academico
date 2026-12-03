"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';
import { UUID } from '../lib/activity-policy';
import type { Activity, ActivitySummary, DocumentSource, Evaluation } from '../lib/activities';
import { ActivityPlayer } from './activity-player';
import { EvaluationView } from './study-results';
import { useAcademic } from './academic-provider';
import type { Tool } from '../lib/academic-state';
import { AdaptiveLearning } from './adaptive-learning';
import { AcademicReading } from './academic-reading';
import { StudentActivityGeneration } from './student-activity-generation';
import styles from './subject-notebook.module.css';

export function ActivityPanel({ subjectId, documentRevision, archived, document, focused, onShow, onFocusStudy, onSources }: {
  subjectId: string; documentRevision: number; archived: boolean; document: DocumentSource | null; focused: boolean;
  onShow: (tool: Tool) => void; onFocusStudy: (tool: Tool | null) => void; onSources: () => void;
}) {
  const { state, controller, canGenerate } = useAcademic(subjectId);
  const tab = state.tool;
  const receipt = Object.values(state.attempts).flatMap(attempt => attempt.result ? [attempt.result.attemptId] : []).sort().join(',');
  const activity = state.selectedActivity ? state.activities[state.selectedActivity] : null;
  const [items, setItems] = useState<ActivitySummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [catalogExpanded, setCatalogExpanded] = useState(true);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [resultActivity, setResultActivity] = useState<Activity | null>(null);
  const [ready, setReady] = useState('');
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Record<string, Evaluation>>({});
  const opening = useRef(0);
  const listBusy = useRef(false);
  const lookupBusy = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [openedGeneration, setOpenedGeneration] = useState(false);
  useEffect(() => { if (tab === 'generate') setOpenedGeneration(true); }, [tab]);
  function focusPlayer() {
    onFocusStudy('catalog');
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('[data-study-title]')?.focus());
  }
  const load = useCallback(async (next?: string) => {
    if (listBusy.current) return;
    listBusy.current = true; setBusy(true); setError('');
    try {
      const page = await api<{ items: ActivitySummary[]; nextCursor: string | null }>(`subjects/${subjectId}/activities?limit=20${next ? `&cursor=${encodeURIComponent(next)}` : ''}`);
      setItems(current => [...new Map([...(next ? current : []), ...page.items].map(item => [item.activityId, item])).values()]); setCursor(page.nextCursor); setLoaded(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo consultar el catálogo.'); }
    finally { listBusy.current = false; setBusy(false); }
  }, [subjectId]);
  useEffect(() => { void load(); }, [load]);
  async function open(id: string) {
    const request = ++opening.current; setBusy(true); setError('');
    try { const value = await api<Activity>(`activities/${id}`); if (opening.current === request) { controller.open(value); setCatalogExpanded(false); setResult(null); focusPlayer(); } }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo abrir la actividad.'); }
    finally { if (opening.current === request) setBusy(false); }
  }
  const lookup = useCallback(async (activityId: string, attemptId: string) => {
    if (lookupBusy.current) return;
    lookupBusy.current = true;
    setBusy(true); setError(''); setResult(null); setResultActivity(null);
    try {
      const value = await api<Evaluation>(`activities/${activityId}/submissions/${attemptId}`);
      if (value.subjectId !== subjectId) throw new Error('El resultado pertenece a otra materia.');
      const detail = await api<Activity>(`activities/${value.activityId}`).catch(() => null);
      setResult(value);
      setResultActivity(detail?.subjectId === subjectId ? detail : null);
      setHistory(current => ({ ...current, [value.attemptId]: value }));
      onFocusStudy('attempt');
      requestAnimationFrame(() => resultHeading.current?.focus());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo consultar el intento.');
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally { lookupBusy.current = false; setBusy(false); }
  }, [onFocusStudy, subjectId]);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const id = query.get('activity'), saved = query.get('attempt');
    if (id && saved && UUID.test(id) && UUID.test(saved)) {
      controller.show('attempt');
      void lookup(id, saved);
    }
  }, [controller, lookup]);

  const attempts = new Map([...Object.values(history), ...Object.values(state.attempts).flatMap(item => item.result ? [item.result] : [])]
    .map(item => [item.attemptId, item] as const));
  const recentAttempts = [...attempts.values()].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  return <div ref={panelRef} className={`activities-panel ${styles.activityContent}`}>
    {archived && <p className="notice">Materia archivada: puedes consultar actividades y resultados guardados.</p>}
    {error && <p ref={errorRef} tabIndex={-1} role="alert" className="notice error">{error}</p>}
    <p role="status" className="sr-only">{ready}</p>
    {canGenerate && !archived && (tab === 'generate' || openedGeneration) && <div hidden={tab !== 'generate'}>
      <StudentActivityGeneration subjectId={subjectId} userId={controller.userId} documentId={document?.documentId}
        documentRevision={documentRevision} active={tab === 'generate' && state.panel === 'learning'} onSources={onSources} onOpen={value => {
        controller.open(value);
        setReady(`Tu actividad está lista. ${value.title}`);
        setCatalogExpanded(false);
        void load();
        focusPlayer();
      }} />
    </div>}
    {tab === 'catalog' && <>
      <details className="catalog-picker" open={!activity || catalogExpanded} onToggle={event => setCatalogExpanded(event.currentTarget.open)}><summary>{activity ? 'Cambiar actividad' : 'Explorar catálogo'}</summary>
      <div className="document-toolbar"><h3>Tu catálogo</h3><button className="button subtle" disabled={busy} onClick={() => void load()}>Actualizar catálogo</button></div>
      {busy && <p role="status">Consultando actividades…</p>}
      {loaded && !items.length && <p className="notice">Todavía no hay actividades publicadas.</p>}
      <ul className="activity-catalog">{items.map(item => <li key={item.activityId}><button className="activity-card" data-activity-id={item.activityId} disabled={busy || !item.available} aria-pressed={activity?.activityId === item.activityId} onClick={() => void open(item.activityId)}><span className={`activity-kind ${item.type === 'QUIZ' ? 'rose' : 'mint'}`}>{item.type === 'QUIZ' ? 'Quiz' : 'Crucigrama'}</span><strong>{item.title}</strong>{item.generatedWithAi && <span className="hint">Generada con IA</span>}</button></li>)}</ul>
      {cursor && <button className="button secondary full" disabled={busy} onClick={() => void load(cursor)}>Cargar más actividades</button>}
      </details>
      {activity && !focused && <button type="button" className="button secondary" onClick={focusPlayer}>Abrir vista de estudio</button>}
      {activity && <ActivityPlayer key={activity.activityId} activity={activity} archived={archived} />}
    </>}
    {tab === 'reading' && <AcademicReading key={document?.documentId} document={document} />}
    {tab === 'attempt' && <div className="form-stack">
      <div hidden={focused && !!result} className="form-stack">
        {recentAttempts.length ? <ul className="activity-catalog">{recentAttempts.map(value => <li key={value.attemptId}>
          <button type="button" className="activity-card" disabled={busy} onClick={() => void lookup(value.activityId, value.attemptId)}>
            <strong>{state.activities[value.activityId]?.title ?? (value.activityType === 'QUIZ' ? 'Quiz' : 'Crucigrama')}</strong>
            <span>{new Date(value.occurredAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</span>
          </button>
        </li>)}</ul> : !result && <p className="hint">Completa una actividad para revisar aquí tus respuestas.</p>}
        <Link className="button secondary" href="/inicio#progreso-academico">Ver progreso académico</Link>
      </div>
      {result && <EvaluationView key={result.attemptId} result={result} activity={resultActivity} headingRef={resultHeading} />}
    </div>}
    <div hidden={focused || tab === 'generate'}><AdaptiveLearning subjectId={subjectId} receipt={receipt} archived={archived} busy={busy}
      onOpen={id => void open(id)} onBrowse={() => { setCatalogExpanded(true); onShow('catalog');
        requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('.catalog-picker summary')?.focus());
      }} /></div>
  </div>;
}
