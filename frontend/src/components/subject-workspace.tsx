"use client";

import Link from "next/link";
import { WorkspaceColumns, WorkspaceShell } from "./layout/workspace-shell";
import { Dialog } from "./ui/dialog";
import { useCallback, useEffect, useState } from "react";
import { api, type Subject } from "../lib/api";
import { SubjectForm } from "./subject-form";
import { ActivityPanel } from "./activity-panel";
import { useAcademic } from './academic-provider';
import { AcademicRecovery } from './academic-recovery';
import { SubjectDocuments } from "./subject-documents";
import { Icon } from "./ui/icon";
import styles from "./subject-notebook.module.css";

const toolTitles = {
  reading: "Lectura académica",
  catalog: "Quiz y Crucigrama",
  generate: "Aprendizaje",
  attempt: "Consultar intentos",
};

export function SubjectWorkspace({ id }: { id: string }) {
  const { state, controller, canGenerate } = useAcademic(id);
  const document = state.source;
  useEffect(() => { if (!canGenerate && state.tool === "generate") controller.show("catalog"); }, [canGenerate, controller, state.tool]);
  const [focusedTool, setFocusedTool] = useState<typeof state.tool | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [documentRevision, setDocumentRevision] = useState(0);
  const updateAvailableDocuments = useCallback(() => setDocumentRevision(value => value + 1), []);
  const focused = state.panel === 'learning' && state.tool === focusedTool;
  function focusSection() {
    requestAnimationFrame(() => window.document.getElementById("learning-title")?.focus());
  }
  function show(tool: typeof state.tool) {
    controller.show(tool);
    setFocusedTool(null);
    focusSection();
  }
  function returnToNotebook() {
    setFocusedTool(null);
    focusSection();
  }
  useEffect(() => {
    let active = true;
    setError("");
    api<Subject>(`subjects/${id}`).then(data => { if (active) setSubject(data); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id, attempt]);
  async function archive() {
    setPending(true); setError("");
    try { setSubject(await api<Subject>(`subjects/${id}/archive`, "PATCH")); setConfirm(false); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo archivar."); }
    finally { setPending(false); }
  }
  if (!subject) return error ? <div className="notice error" role="alert"><p>{error}</p><button className="button secondary" onClick={() => setAttempt(attempt + 1)}>Volver a intentar</button><Link href="/materias">Volver a mis materias</Link></div> : <p className={styles.panelStatus} role="status">Cargando la materia…</p>;
  return <WorkspaceShell><div hidden={focused}><Link href="/materias" className="back-link">← Mis materias</Link><header className={`page-heading ${styles.subjectHeading}`}>
    <span className={styles.panelIcon}><Icon name="book" /></span>
    <div><h1>{subject.name}</h1><span className="badge">{subject.archived ? "Archivada" : "Activa"}</span><p className="muted preserve-lines">{subject.description || "Añade una descripción para darle contexto a tu materia."}</p></div></header>
    {error && <p className="notice error" role="alert">{error}</p>}
    <AcademicRecovery subjectId={id} /></div>
    <WorkspaceColumns panel={state.panel} focused={focused} onPanelChange={panel => controller.update({ panel })}
      sources={<SubjectDocuments subjectId={id} archived={subject.archived} openedId={document?.documentId}
        onUpdated={updateAvailableDocuments}
        onRead={value => { controller.selectSource(value); show("reading"); }} />}
      learning={<section className={`panel learning-panel ${styles.learning}`} aria-labelledby="learning-title">
        {focused && <button type="button" className="button subtle" onClick={returnToNotebook}>← Volver al Cuaderno</button>}
        <h2 id="learning-title" className={focused || state.tool === "generate" ? "sr-only" : styles.activeTitle} tabIndex={-1}>{toolTitles[state.tool]}</h2>
        <ActivityPanel subjectId={id} documentRevision={documentRevision} archived={subject.archived} document={document} focused={focused}
          onShow={show} onFocusStudy={setFocusedTool} onSources={() => {
            controller.update({ panel: "sources" });
            requestAnimationFrame(() => window.document.getElementById("documents-title")?.focus());
          }} />
        <div hidden={focused}><details className={`subject-settings ${styles.subjectSettings}`}><summary>Datos de la materia</summary>
      {subject.archived ? <p className="notice" role="status">Esta materia está archivada. Sus datos se conservan para que puedas consultarlos.</p> : <SubjectForm subject={subject} onSaved={setSubject} />}
        {!subject.archived && <div className="archive-area"><h3>Archivar materia</h3><p className="muted">Dejará de aparecer entre las activas. Sus datos no se eliminarán.</p>
          <button className="button secondary" onClick={() => { setError(""); setConfirm(true); }}>Archivar materia</button>
          <Dialog open={confirm} title="Archivar materia" busy={pending} onClose={() => setConfirm(false)} actions={<><button className="button danger" disabled={pending} onClick={archive}>{pending ? "Archivando…" : "Confirmar archivo"}</button><button className="button secondary" disabled={pending} onClick={() => setConfirm(false)}>Cancelar</button></>}><p>¿Quieres archivar «{subject.name}»? Sus datos se conservarán para consulta.</p>{error && <p className="notice error" role="alert">{error}</p>}</Dialog></div>}</details></div></section>}
      study={<aside className={`panel ${styles.practiceMenu}`} aria-labelledby="practice-title">
        <h2 id="practice-title"><Icon name="study" /> Practica a tu ritmo</h2>
        <p id="practice-hint" className="hint">{subject.archived ? "Consulta tus actividades guardadas." : "Elige el material para tu próxima práctica."}</p>
        <nav className={styles.practiceActions} aria-label="Herramientas de práctica">
          {canGenerate && !subject.archived && <button type="button" className={`button primary ${styles.practicePrimary}`} aria-pressed={state.tool === "generate"}
            aria-describedby="practice-hint" onClick={() => show("generate")}>
            Generar <Icon name="spark" />
          </button>}
          <button type="button" className="button secondary" aria-pressed={state.tool === "catalog"} onClick={() => show("catalog")}>
            Mis actividades
          </button>
          <button type="button" className="button subtle" aria-pressed={state.tool === "attempt"} onClick={() => show("attempt")}>
            Consultar intentos
          </button>
        </nav>
      </aside>}
    />
  </WorkspaceShell>;
}
