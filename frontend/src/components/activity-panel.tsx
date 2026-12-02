"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { UUID } from '../lib/activity-policy';
import type { Activity, ActivitySummary, DocumentSource, Evaluation } from '../lib/activities';
import { ActivityBankEditor } from './activity-bank-editor';
import { ActivityPlayer } from './activity-player';
import { EvaluationView } from './study-results';
import { useAcademic } from './academic-provider';
import type { Tool } from '../lib/academic-state';
import { AdaptiveLearning } from './adaptive-learning';
import { AcademicReading } from './academic-reading';
import { GeminiDraftEditor } from './gemini-draft-editor';
import styles from './subject-notebook.module.css';

export function ActivityPanel({ subjectId, archived, document, focused, onShow, onFocusStudy }: {
  subjectId: string; archived: boolean; document: DocumentSource | null; focused: boolean;
  onShow: (tool: Tool) => void; onFocusStudy: (tool: Tool | null) => void;
}) {
  const { state, controller } = useAcademic(subjectId);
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
  const [error, setError] = useState('');
  const [attemptId, setAttemptId] = useState('');
  const [activityId, setActivityId] = useState('');
  const [history, setHistory] = useState<Evaluation[]>([]);
  const opening = useRef(0);
  const listBusy = useRef(false);
  const lookupBusy = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [invalidIds, setInvalidIds] = useState(false);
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
  useEffect(() => {
    const query = new URLSearchParams(window.location.search), id = query.get('activity'), attempt = query.get('attempt');
    if (id && UUID.test(id)) setActivityId(id);
    if (attempt && UUID.test(attempt)) { setAttemptId(attempt); controller.show('attempt'); }
  }, []);
  async function open(id: string) {
    const request = ++opening.current; setBusy(true); setError('');
    try { const value = await api<Activity>(`activities/${id}`); if (opening.current === request) { controller.open(value); setCatalogExpanded(false); setResult(null); setActivityId(id); focusPlayer(); } }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo abrir la actividad.'); }
    finally { if (opening.current === request) setBusy(false); }
  }
  async function lookup(e: React.FormEvent) {
    e.preventDefault(); if (lookupBusy.current) return; setError(''); setResult(null); setResultActivity(null); setInvalidIds(false);
    if (!UUID.test(activityId) || !UUID.test(attemptId)) {
      setInvalidIds(true); setError('Indica UUID válidos de actividad e intento.');
      requestAnimationFrame(() => panelRef.current?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus()); return;
    }
    lookupBusy.current = true;
    setBusy(true);
    try {
      const value = await api<Evaluation>(`activities/${activityId}/submissions/${attemptId}`);
      if (value.subjectId !== subjectId) throw new Error('El resultado pertenece a otra materia. Abre su espacio para consultarlo.');
      setResult(value);
      setHistory(current => [value, ...current.filter(item => item.attemptId !== value.attemptId)]);
      const detail = state.activities[value.activityId] ?? await api<Activity>(`activities/${value.activityId}`).catch(() => null);
      if (detail?.subjectId === subjectId && detail.activityId === value.activityId) setResultActivity(detail);
      onFocusStudy('attempt');
      requestAnimationFrame(() => resultHeading.current?.focus());
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo consultar el intento.'); requestAnimationFrame(() => errorRef.current?.focus()); }
    finally { lookupBusy.current = false; setBusy(false); }
  }
  return <div ref={panelRef} className={`activities-panel ${styles.activityContent}`}>
    {archived && <p className="notice">Materia archivada: puedes consultar actividades y resultados guardados.</p>}
    {error && <p ref={errorRef} tabIndex={-1} role="alert" className="notice error">{error}</p>}
    {tab === 'bank' && !archived && document &&
      <button type="button" className={`button subtle ${styles.clearSource}`} onClick={() => controller.selectSource(null)}>Trabajar sin documento</button>}
    {tab === 'bank' && !archived && <ActivityBankEditor subjectId={subjectId} document={document}
      onCreated={value => { controller.open(value); setCatalogExpanded(false); setActivityId(value.activityId); focusPlayer(); void load(); }} />}
    {!archived && (tab === 'generate' || openedGeneration) && <div hidden={tab !== 'generate'}>
      <GeminiDraftEditor subjectId={subjectId} userId={controller.userId} documentId={document?.documentId} onOpen={value => {
        controller.open(value); setCatalogExpanded(false); setActivityId(value.activityId); void load(); focusPlayer();
      }} />
    </div>}
    {tab === 'catalog' && <>
      <details className="catalog-picker" open={!activity || catalogExpanded} onToggle={event => setCatalogExpanded(event.currentTarget.open)}><summary>{activity ? 'Cambiar actividad' : 'Explorar catálogo'}</summary>
      <div className="document-toolbar"><h3>Tu catálogo</h3><button className="button subtle" disabled={busy} onClick={() => void load()}>Actualizar catálogo</button></div>
      {busy && <p role="status">Consultando actividades…</p>}
      {loaded && !items.length && <p className="notice">Todavía no hay actividades publicadas.</p>}
      <ul className="activity-catalog">{items.map(item => <li key={item.activityId}><button className="activity-card" data-activity-id={item.activityId} disabled={busy || !item.available} aria-pressed={activity?.activityId === item.activityId} onClick={() => void open(item.activityId)}><span className={`activity-kind ${item.type === 'QUIZ' ? 'rose' : 'mint'}`}>{item.type === 'QUIZ' ? 'Quiz' : 'Crucigrama'}</span><strong>{item.title}</strong></button></li>)}</ul>
      {cursor && <button className="button secondary full" disabled={busy} onClick={() => void load(cursor)}>Cargar más actividades</button>}
      </details>
      {activity && !focused && <button type="button" className="button secondary" onClick={focusPlayer}>Abrir vista de estudio</button>}
      {activity && <ActivityPlayer key={activity.activityId} activity={activity} archived={archived} />}
    </>}
    {tab === 'reading' && <AcademicReading key={document?.documentId} document={document} />}
    {tab === 'attempt' && <div className="form-stack"><div hidden={focused && !!result}><h3>Consultar resultado guardado</h3><p className="hint">Usa los IDs de un intento anterior. H3 permite consultar un intento propio por ID; el listado completo de intentos aún no está disponible.</p>
      <form className="form-stack" onSubmit={lookup} aria-busy={busy}><div className="field"><label htmlFor="lookup-activity">ID de actividad</label><input id="lookup-activity" aria-invalid={invalidIds && !UUID.test(activityId) || undefined} aria-describedby={invalidIds && !UUID.test(activityId) ? "lookup-activity-error" : undefined} required value={activityId} onChange={e => setActivityId(e.target.value.trim())} />{invalidIds && !UUID.test(activityId) && <span className="field-error" id="lookup-activity-error">Escribe el UUID de la actividad.</span>}</div><div className="field"><label htmlFor="lookup-attempt">ID de intento</label><input id="lookup-attempt" aria-invalid={invalidIds && !UUID.test(attemptId) || undefined} aria-describedby={invalidIds && !UUID.test(attemptId) ? "lookup-attempt-error" : undefined} required value={attemptId} onChange={e => setAttemptId(e.target.value.trim())} />{invalidIds && !UUID.test(attemptId) && <span className="field-error" id="lookup-attempt-error">Escribe el UUID del intento.</span>}</div><button className="button primary" disabled={busy}>Consultar evaluación</button></form>
      {history.length > 0 && <section><h3>Consultados en esta sesión de pantalla</h3><ul>{history.map(value => <li key={value.attemptId}><a className="text-link identity-id" href={`?activity=${value.activityId}&attempt=${value.attemptId}`}>{value.attemptId}</a></li>)}</ul></section>}
      </div>
      {result && <EvaluationView key={result.attemptId} result={result} activity={resultActivity} headingRef={resultHeading} />}
    </div>}
    {!archived && !focused && (tab === 'generate' || tab === 'catalog' || tab === 'bank') && <div className={styles.practiceLinks}>
      {tab !== 'generate' && <button type="button" className="button secondary" onClick={() => onShow('generate')}>Configurar práctica</button>}
      {tab !== 'catalog' && <button type="button" className="button secondary" onClick={() => onShow('catalog')}>Ver catálogo</button>}
      {tab !== 'bank' && <button type="button" className="button subtle" onClick={() => onShow('bank')}>Preparar banco manual</button>}
    </div>}
    <div hidden={focused}><AdaptiveLearning subjectId={subjectId} receipt={receipt} archived={archived} busy={busy}
      onOpen={id => void open(id)} onBrowse={() => { setCatalogExpanded(true); onShow('catalog');
        requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('.catalog-picker summary')?.focus());
      }} /></div>
  </div>;
}
