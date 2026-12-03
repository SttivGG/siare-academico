"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type Subject } from "../lib/api";
import type { ActivityDetail } from "../lib/activities";
import { displayDate } from "../lib/display-date";
import { Button, Field, Select } from "./ui/primitives";
import styles from "./progress-dashboard.module.css";

type Status = "NO_DATA" | "AVAILABLE" | "PENDING_INGESTION";
type ActivityProgress = { activityId: string; attemptCount: number; bestScore: number; lastScore: number; lastAttemptAt: string };
type ProgressPage = { status: Status; items: ActivityProgress[]; nextCursor: string | null; asOf: string };
type Metrics = { attemptCount: number; averageScore: number | null; totalDurationMs: number; asOf: string; ingestionLagMs: number | null };
type Indicators = { status: Status; indicators: Metrics | null };
type Dates = { start: string; end: string };
type Result<T> = { data: T; error?: never } | { data?: never; error: unknown };

const dayMs = 86_400_000;
const progressLimit = 10;
const dateMin = "1900-01-01";
const dateMax = "2299-12-30";
const integer = new Intl.NumberFormat("es-CO");
const percentage = new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 1 });

function initialDates(): Dates {
  const now = Date.now();
  return { start: new Date(now - 29 * dayMs).toISOString().slice(0, 10), end: new Date(now).toISOString().slice(0, 10) };
}

function indicatorQuery({ start, end }: Dates) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`) + dayMs;
  if (!Number.isFinite(from) || !Number.isFinite(to) || start < dateMin || end > dateMax || from >= to || to - from > 31 * dayMs) return null;
  return new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
}

function formatDuration(ms: number) {
  if (ms === 0) return "0 s";
  if (ms < 1000) return `${integer.format(ms)} ms`;
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && `${integer.format(hours)} h`, minutes && `${minutes} min`, `${seconds % 60} s`].filter(Boolean).join(" ");
}

function useDashboardQuery<T>(path: string) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{ path: string; revision: number; result: Result<T> }>();
  useEffect(() => {
    let active = true;
    api<T>(path).then(
      data => { if (active) setResponse({ path, revision, result: { data } }); },
      error => { if (active) setResponse({ path, revision, result: { error } }); },
    );
    return () => { active = false; };
  }, [path, revision]);
  return {
    result: response?.path === path && response.revision === revision ? response.result : undefined,
    refresh: () => setRevision(value => value + 1),
  };
}

function updatedAt(value: string) {
  return <time dateTime={value}>{displayDate(value)}</time>;
}

function StatusMessage({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className={styles.status}><p className="muted" role="status">{children}</p>{action}</div>;
}

function QueryError({ error, label, retry }: { error: unknown; label: string; retry: () => void }) {
  const unavailable = error instanceof ApiError && error.status === 503;
  return <StatusMessage action={<Button variant="secondary" onClick={retry}>Volver a consultar {label}</Button>}>
    {unavailable ? `Servicio de ${label} temporalmente no disponible.` : `No se pudo consultar ${label}.`}
  </StatusMessage>;
}

function ActivityRows({ items }: { items: ActivityProgress[] }) {
  const [titles, setTitles] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    // Resolve titles for this page only. A catalog failure must leave the progress visible.
    for (const { activityId } of items) {
      api<Pick<ActivityDetail, "title">>(`activities/${encodeURIComponent(activityId)}`).then(
        ({ title }) => { if (active && title) setTitles(current => ({ ...current, [activityId]: title })); },
        () => {},
      );
    }
    return () => { active = false; };
  }, [items]);

  return <ul className={styles.activityList} role="list">
    {items.map(item => <li key={item.activityId} className={styles.activity}>
      <h4>{titles[item.activityId] ?? `Actividad ${item.activityId.slice(0, 8)}`}</h4>
      <dl className={styles.metrics}>
        <div><dt>Intentos realizados</dt><dd>{integer.format(item.attemptCount)}</dd></div>
        <div><dt>Mejor calificación</dt><dd>{percentage.format(item.bestScore)}</dd></div>
        <div><dt>Última calificación</dt><dd>{percentage.format(item.lastScore)}</dd></div>
        <div><dt>Último intento</dt><dd>{updatedAt(item.lastAttemptAt)}</dd></div>
      </dl>
    </li>)}
  </ul>;
}

function ProgressCard({ subjectPath }: { subjectPath: string }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const params = new URLSearchParams({ limit: String(progressLimit) });
  const cursor = cursors.at(-1);
  if (cursor) params.set("cursor", cursor);
  const { result, refresh } = useDashboardQuery<ProgressPage>(`${subjectPath}/progress?${params}`);
  const page = result?.data;
  return <section className={styles.card} aria-busy={!result}>
    <h3>Actividades con progreso</h3>
    <p className="muted">Historial completo de la materia.</p>
    {!result && <p className="muted">Cargando progreso…</p>}
    {result && !page && <QueryError error={result.error} label="progreso" retry={refresh} />}
    {page?.status === "NO_DATA" && <StatusMessage>Aún no hay intentos en esta materia.</StatusMessage>}
    {page?.status === "PENDING_INGESTION" && <StatusMessage action={<Button variant="secondary" onClick={refresh}>Consultar progreso de nuevo</Button>}>
      Hay intentos registrados. El progreso está pendiente de actualización.
    </StatusMessage>}
    {page?.status === "AVAILABLE" && <>
      {page.items.length > 0 ? <ActivityRows items={page.items} /> : <StatusMessage>No hay más actividades con progreso.</StatusMessage>}
      <p className="muted">Consultado el {updatedAt(page.asOf)}</p>
    </>}
    {(cursor || page?.nextCursor) && <div className={styles.actions}>
      <Button variant="secondary" disabled={!cursor} onClick={() => setCursors(cursors.slice(0, -1))}>Página anterior</Button>
      <span role="status">Página {cursors.length + 1}</span>
      <Button variant="secondary" disabled={!page?.nextCursor} onClick={() => {
        if (page?.nextCursor) setCursors([...cursors, page.nextCursor]);
      }}>Página siguiente</Button>
    </div>}
  </section>;
}

function AnalyticsCard({ subjectPath, query }: { subjectPath: string; query: string }) {
  const { result, refresh } = useDashboardQuery<Indicators>(`${subjectPath}/indicators?${query}`);
  const data = result?.data;
  const metrics = data?.status === "AVAILABLE" ? data.indicators : null;
  return <section className={styles.card} aria-busy={!result}>
    <h3>Indicadores del período</h3>
    {!result && <p className="muted">Cargando indicadores…</p>}
    {result && !data && <QueryError error={result.error} label="indicadores" retry={refresh} />}
    {data?.status === "NO_DATA" && <StatusMessage>No hay intentos en el período seleccionado.</StatusMessage>}
    {data?.status === "PENDING_INGESTION" && <StatusMessage action={<Button variant="secondary" onClick={refresh}>Consultar indicadores de nuevo</Button>}>
      Actualización pendiente. Los indicadores aparecerán cuando se procesen los intentos del período.
    </StatusMessage>}
    {metrics && <>
      <StatusMessage>Analítica actualizada al {updatedAt(metrics.asOf)}</StatusMessage>
      <dl className={styles.metrics}>
        <div><dt>Intentos realizados</dt><dd>{integer.format(metrics.attemptCount)}</dd></div>
        {metrics.averageScore != null && <div><dt>Calificación promedio</dt><dd>{percentage.format(metrics.averageScore)}</dd></div>}
        <div><dt>Duración registrada</dt><dd>{formatDuration(metrics.totalDurationMs)}</dd></div>
      </dl>
    </>}
  </section>;
}

function DashboardFilters({ subjects }: { subjects: Subject[] }) {
  const defaultSubject = (subjects.find(subject => !subject.archived) ?? subjects[0]).id;
  const [subject, setSubject] = useState(defaultSubject);
  const [draft, setDraft] = useState(initialDates);
  const [query, setQuery] = useState(() => indicatorQuery(draft)!.toString());
  const [dateError, setDateError] = useState("");
  const dateErrorId = useId();

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = indicatorQuery(draft);
    setDateError(next ? "" : "Selecciona un intervalo de hasta 31 días, con la fecha inicial antes de la final o el mismo día.");
    if (next) setQuery(next.toString());
  }

  const subjectPath = `subjects/${encodeURIComponent(subject)}`;
  return <>
    <Select label="Materia" value={subject} onChange={event => setSubject(event.target.value)}>
      {subjects.map(item => <option key={item.id} value={item.id}>{item.name}{item.archived ? " (archivada)" : ""}</option>)}
    </Select>
    <form className={styles.filters} onSubmit={applyDates}>
      <div className={styles.dateFields}>
        <Field label="Desde (UTC)" type="date" min={dateMin} max={dateMax} value={draft.start} required
          onChange={event => { setDraft({ ...draft, start: event.target.value }); setDateError(""); }} />
        <Field label="Hasta (UTC)" type="date" min={dateMin} max={dateMax} value={draft.end} required
          aria-invalid={!!dateError} aria-describedby={dateError ? dateErrorId : undefined}
          onChange={event => { setDraft({ ...draft, end: event.target.value }); setDateError(""); }} />
        <Button type="submit" variant="secondary">Aplicar período</Button>
      </div>
      <div>
        <p className="muted">El período de indicadores incluye ambas fechas. Máximo 31 días.</p>
        <p id={dateErrorId} role="status" className="field-error">{dateError}</p>
      </div>
    </form>
    <div className={styles.cards}>
      <AnalyticsCard subjectPath={subjectPath} query={query} />
      <ProgressCard key={subject} subjectPath={subjectPath} />
    </div>
  </>;
}

export function ProgressDashboard() {
  const { result, refresh } = useDashboardQuery<Subject[]>("subjects");
  return <section className={`panel ${styles.dashboard}`}>
    <h2 id="progreso-academico">Progreso académico</h2>
    {!result && <p className="muted">Cargando materias…</p>}
    {result && !result.data && <QueryError error={result.error} label="materias" retry={refresh} />}
    {result?.data?.length === 0 && <StatusMessage>Crea una <Link href="/materias/nueva">materia</Link> para registrar tus primeros intentos.</StatusMessage>}
    {!!result?.data?.length && <DashboardFilters subjects={result.data} />}
  </section>;
}
