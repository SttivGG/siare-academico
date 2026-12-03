"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { sessionFetch } from "../lib/renew-session";
import { DEFAULT_MAX_BYTES, DOCUMENT_ERROR_MESSAGES, documentErrorMessage, uploadError } from "../lib/document-policy";
import { Icon } from "./ui/icon";
import styles from "./subject-notebook.module.css";

export type Document = { documentId: string; originalFilename: string; contentType: string; sizeBytes: number; createdAt: string;
  status: "UPLOADED" | "PROCESSING" | "READY" | "FAILED"; errorCode: string | null; leaseUntil: string | null;
  aiPermission?: AiPermission };
type AiPermission = { authorized: boolean; grantedAt: string | null; revokedAt: string | null; noticeVersion: string | null; scope: string | null };
const aiNoticeVersion = "gemini-study-v1";

function PermissionNotice({ checked, disabled, onChange }: {
  checked: boolean; disabled: boolean; onChange: (checked: boolean) => void;
}) {
  return <div className={styles.permissionNotice}>
    <strong><Icon name="shield" /> Uso opcional con IA</strong>
    <p>Sorvo puede enviar fragmentos de este documento a Google Gemini para generar actividades de estudio. Puedes retirar el permiso para futuras generaciones desde Fuentes.</p>
    <label><input type="checkbox" checked={checked} disabled={disabled}
      onChange={event => onChange(event.target.checked)} />
      <span>Autorizo este uso. Tengo permiso para compartir el contenido y confirmo que los fragmentos pueden tratarse sin exponer información personal o confidencial.</span>
    </label>
  </div>;
}

function DocumentPermission({ document, archived, busy, onChange }: {
  document: Document; archived: boolean; busy: boolean; onChange: (authorized: boolean) => Promise<boolean>;
}) {
  const [checked, setChecked] = useState(false);
  const permission = document.aiPermission;
  const authorized = permission?.authorized ?? false;
  const date = permission?.revokedAt ?? permission?.grantedAt;
  return <details className={styles.permissionDetails}>
    <summary>Uso con IA · {authorized ? "Autorizado" : "Sin autorización"}</summary>
    {date && <p className="hint">{permission?.revokedAt ? "Retirado el" : "Registrado el"} {new Date(date).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}</p>}
    {authorized ? <>
      <p className="hint">Autorizaste compartir fragmentos con Google Gemini para generar actividades de estudio.</p>
      <button type="button" className="button secondary" disabled={busy} onClick={() => void onChange(false)}>Retirar autorización</button>
    </> : !archived && <>
      <PermissionNotice checked={checked} disabled={busy} onChange={setChecked} />
      <button type="button" className="button secondary" disabled={busy || !checked}
        onClick={() => void onChange(true).then(saved => { if (saved) setChecked(false); })}>Guardar autorización</button>
    </>}
  </details>;
}
const labels = { UPLOADED: "Cargado", PROCESSING: "Procesando", READY: "Texto disponible", FAILED: "Procesamiento fallido" };
const errors: Record<string, string> = { NO_EXTRACTABLE_TEXT: "No se encontró texto reconocible, incluso después del reconocimiento de las páginas escaneadas.",
  PROCESSOR_UNAVAILABLE: "El procesador no está disponible. El original se conserva; puedes reintentar.",
  EXTRACTION_TIMEOUT: "Se agotó el tiempo de extracción. Prueba con un documento más pequeño.",
  OCR_UNAVAILABLE: "El reconocimiento de imágenes no está disponible. Puedes reintentar más tarde.",
  ...DOCUMENT_ERROR_MESSAGES };
export function SubjectDocuments({ subjectId, archived, selectedId, onRead, onUpdated }: {
  subjectId: string; archived: boolean; selectedId?: string; onRead: (document: Document) => void; onUpdated: () => void;
}) {
  const [search, setSearch] = useState('');
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [authorizeUpload, setAuthorizeUpload] = useState(false);
  const [maximum, setMaximum] = useState(DEFAULT_MAX_BYTES);
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const availableForAi = documents.filter(document => document.status === "READY" && document.aiPermission?.authorized)
    .map(document => document.documentId).sort().join(",");
  const refresh = useCallback(async () => {
    try { setDocuments((await api<Document[]>(`subjects/${subjectId}/documents`)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo consultar la lista."); }
    finally { setLoading(false); }
  }, [subjectId]);
  useEffect(() => { void refresh(); sessionFetch("/api/files/limits", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(data => { if (data?.maxBytes > 0) setMaximum(data.maxBytes); }).catch(() => {}); }, [refresh]);
  useEffect(onUpdated, [availableForAi, onUpdated]);
  useEffect(() => {
    if (!documents.some(d => d.status === "PROCESSING")) return;
    const interval = setInterval(() => { void refresh(); }, 2500);
    return () => clearInterval(interval);
  }, [documents, refresh]);
  function fail(message: string) { setError(message); requestAnimationFrame(() => alert.current?.focus()); }
  function select(selected: File | null) {
    setNotice(""); setError(""); setAuthorizeUpload(false);
    if (!selected) { setFile(null); return; }
    const problem = uploadError(selected, maximum);
    if (problem) { setFile(null); if (input.current) input.current.value = ""; fail(problem); return; }
    setFile(selected);
  }
  async function upload(event: React.FormEvent) {
    event.preventDefault(); if (!file) { fail("Selecciona un archivo para continuar."); return; }
    const problem = uploadError(file, maximum); if (problem) { fail(problem); return; }
    setBusy("upload"); setError(""); setNotice(""); setProgress(0);
    try {
      // Reuse the serialized renewal boundary before a potentially long multipart upload.
      const check = await sessionFetch("/api/bff/users/me/identity", { cache: "no-store" });
      if (!check.ok) throw new Error("La sesión ha expirado. Inicia sesión de nuevo.");
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/files/subjects/${subjectId}/documents`); xhr.setRequestHeader("X-SIARE-CSRF", "1"); xhr.timeout = 60_000;
        xhr.upload.onprogress = e => { if (e.lengthComputable) setProgress(Math.round(e.loaded * 100 / e.total)); };
        xhr.onload = () => {
          if (xhr.status === 401) window.location.assign("/login?sesion=expirada");
          let data; try { data = JSON.parse(xhr.responseText); } catch { reject(new Error("No se pudo cargar el documento.")); return; }
          if (xhr.status >= 200 && xhr.status < 300) resolve(); else reject(new Error(documentErrorMessage(data?.code)));
        };
        xhr.onerror = () => reject(new Error("No se pudo conectar. Vuelve a intentarlo."));
        xhr.ontimeout = () => reject(new Error("La carga tardó demasiado. Vuelve a intentarlo."));
        const body = new FormData();
        body.append("file", file);
        if (authorizeUpload) body.append("aiNoticeVersion", aiNoticeVersion);
        xhr.send(body);
      });
      setFile(null); setAuthorizeUpload(false); if (input.current) input.current.value = "";
      setNotice("Archivo guardado. Pulsa Procesar para extraer su texto."); await refresh();
    } catch (err) { fail(err instanceof Error ? err.message : "No se pudo cargar el documento."); }
    finally { setBusy(""); setProgress(null); }
  }
  async function updatePermission(document: Document, authorized: boolean) {
    setBusy(document.documentId); setError(""); setNotice("");
    try {
      const aiPermission = await api<AiPermission>(`documents/${document.documentId}/ai-permission`, "PUT",
        authorized ? { authorized, noticeVersion: aiNoticeVersion } : { authorized });
      setDocuments(current => current.map(item => item.documentId === document.documentId ? { ...item, aiPermission } : item));
      setNotice(authorized ? "Autorización guardada." : "Autorización retirada. El documento sigue disponible en Fuentes.");
      return true;
    } catch (err) {
      fail(err instanceof Error ? err.message : "No se pudo actualizar el permiso.");
      return false;
    } finally { setBusy(""); }
  }
  async function download(document: Document) {
    setBusy(document.documentId); setError("");
    try {
      const response = await sessionFetch(`/api/files/documents/${document.documentId}/download`, { cache: "no-store" });
      if (!response.ok) throw new Error("No se pudo descargar el documento. Comprueba tu sesión e inténtalo de nuevo.");
      const url = URL.createObjectURL(await response.blob());
      const link = window.document.createElement("a"); link.href = url; link.download = document.originalFilename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { fail(e instanceof Error ? e.message : "No se pudo descargar."); }
    finally { setBusy(""); }
  }
  async function process(document: Document) {
    setBusy(document.documentId); setError(""); setNotice("");
    try { await api(`documents/${document.documentId}/process`, "POST"); await refresh(); }
    catch (err) { fail(err instanceof Error ? err.message : "No se pudo solicitar el procesamiento."); }
    finally { setBusy(""); }
  }
  const filtered = documents.filter(document => document.originalFilename.toLocaleLowerCase("es").includes(search.toLocaleLowerCase("es")));
  return <section className={`panel document-panel ${styles.sources}`} aria-labelledby="documents-title">
    <h2 id="documents-title" tabIndex={-1}><Icon name="file" /> Fuentes</h2>
    {error && <p className="notice error" role="alert" tabIndex={-1} ref={alert}>{error}</p>}
    {notice && <p className="notice success" role="status">{notice}</p>}
    {archived ? <p className="notice">La materia está archivada. Sus documentos y textos siguen disponibles para consulta y descarga.</p>
      : <details className="source-upload"><summary>Añadir documento</summary><form onSubmit={upload} className="document-upload" aria-busy={busy === "upload"}>
        <div className={`document-drop${dragging ? " dragging" : ""}`} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); if (busy) return; if (e.dataTransfer.files.length !== 1) { fail("Selecciona un solo archivo cada vez."); return; } select(e.dataTransfer.files[0]); }}>
          <label htmlFor="document-file">Seleccionar documento</label>
          <p className="hint" id="file-hint">PDF, DOCX, PPTX, JPG, JPEG o PNG · Máximo {Math.round(maximum / 1024 / 1024)} MiB. También puedes arrastrar un archivo aquí.</p>
          <input ref={input} id="document-file" type="file" accept=".pdf,.docx,.pptx,.jpg,.jpeg,.png" aria-describedby="file-hint" disabled={!!busy} onChange={e => select(e.target.files?.[0] ?? null)} />
          {file && <p className="preserve-lines">Seleccionado: {file.name}</p>}
        </div>
        <PermissionNotice checked={authorizeUpload} disabled={!!busy || !file} onChange={setAuthorizeUpload} />
        <div className="actions"><button className="button primary" type="submit" disabled={!!busy || !file}>{busy === "upload" ? "Guardando archivo…" : "Subir documento"}</button>
          {progress !== null && <span role="status">{progress < 100 ? `Cargando ${progress}%` : "Validando y guardando…"}</span>}</div>
        {progress !== null && <progress aria-label="Progreso de carga" max={100} value={progress} />}
      </form></details>}
    <div className="document-toolbar"><h3>Archivos ({documents.length})</h3><button className="button subtle" type="button" disabled={!!busy} onClick={() => { setError(""); void refresh(); }}>Actualizar lista</button></div>
    <div className="field"><label htmlFor="source-search">Buscar documentos</label><input id="source-search" type="search" value={search} onChange={e => setSearch(e.target.value)} /></div>
    {loading ? <p role="status">Cargando documentos…</p> : documents.length === 0 ? <p className="notice">Todavía no hay documentos en esta materia.</p> : <ul className="document-list">{filtered.map(document => {
      const expired = document.status === "PROCESSING" && document.leaseUntil && Date.parse(document.leaseUntil) <= Date.now();
      const selected = selectedId === document.documentId;
      return <li key={document.documentId} className={styles.sourceCard} data-selected={selected || undefined}>
        <h3>{document.originalFilename}</h3>
        <p className="hint">{document.originalFilename.split(".").at(-1)?.toUpperCase()} · {(document.sizeBytes / 1024).toLocaleString("es-CO", { maximumFractionDigits: 1 })} KiB · {new Date(document.createdAt).toLocaleDateString("es-CO")}</p>
        <p className={styles.sourceStatus} data-ready={document.status === "READY"} role="status">
          {selected ? "Documento seleccionado" : labels[document.status]}{expired ? " · El trabajo se interrumpió; puedes reintentar." : ""}
        </p>
        {document.status === "FAILED" && <p className="notice error">{errors[document.errorCode ?? ""] ?? "No se pudo extraer el texto. El original se conserva y puedes reintentar."}</p>}
        {document.status !== "READY" && <p className="hint">Original conservado en cuarentena. La descarga se habilita después del procesamiento seguro.</p>}
        <div className="actions">{document.status === "READY" && <>
          <button type="button" className={`button ${selected ? "secondary" : "primary"}`} disabled={!!busy} onClick={() => onRead(document)}>
            Ver documento<span className="sr-only"> {document.originalFilename}</span>
          </button>
          <button type="button" className="button subtle" disabled={!!busy} onClick={() => void download(document)}>
            Descargar<span className="sr-only"> {document.originalFilename}</span>
          </button>
        </>}
          {!archived && (document.status === "UPLOADED" || document.status === "FAILED" || expired) && <button className="button secondary" disabled={!!busy} onClick={() => void process(document)}>{busy === document.documentId ? "Solicitando…" : document.status === "UPLOADED" ? "Procesar" : "Reintentar procesamiento"}</button>}
        </div>
        <DocumentPermission document={document} archived={archived} busy={!!busy}
          onChange={authorized => updatePermission(document, authorized)} />
      </li>;
    })}</ul>}
    {!loading && documents.length > 0 && !filtered.length && <p role="status" className="hint">No hay documentos que coincidan con la búsqueda.</p>}
  </section>;
}
