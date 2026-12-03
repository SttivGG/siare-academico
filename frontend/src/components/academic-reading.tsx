"use client";

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { DocumentSource, Fragment } from "../lib/activities";
import { PdfViewer } from "./pdf-viewer";
import { Icon } from "./ui/icon";
import styles from "./subject-notebook.module.css";

const warningLabels: Record<string, string> = {
  PROVENANCE_UNVERIFIED: "Este documento contiene credenciales C2PA. Su firma y procedencia no han sido verificadas.",
  OCR_APPLIED: "Se aplicó reconocimiento OCR. El texto puede contener errores.",
  ASSOCIATED_FILES_IGNORED: "Los archivos asociados se conservan en el original y se omiten en la lectura.",
};
const unitLabels: Record<string, string> = { page: "Página", slide: "Diapositiva", section: "Sección", image: "Imagen" };
type ExtractedText = { fragments: Fragment[]; warnings: string[] };

function DocumentText({ documentId }: { documentId: string }) {
  const [text, setText] = useState<ExtractedText | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    api<ExtractedText>(`documents/${documentId}/text`).then(
      value => { if (active) setText(value); },
      failure => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [documentId, retry]);

  return <div className={styles.extractedText}>
    {!text && !error && <p className={styles.panelStatus} role="status">Cargando texto…</p>}
    {error && <>
      <p role="alert" className="notice error">{error}</p>
      <button type="button" className="button secondary" onClick={() => setRetry(value => value + 1)}>Reintentar lectura</button>
    </>}
    {text?.warnings.map((warning, i) => <p className="notice warning" key={i}>{warningLabels[warning] ?? "El documento se procesó con advertencias."}</p>)}
    {text?.fragments.map(fragment => <section key={fragment.index}>
      <h4>{unitLabels[fragment.unitType] ?? "Unidad"} {fragment.unitNumber} · Fragmento {fragment.index}</h4>
      <p className="preserve-lines">{fragment.text}</p>
    </section>)}
  </div>;
}

export function AcademicReading({ document }: { document: DocumentSource | null }) {
  const [textRequested, setTextRequested] = useState(false);
  if (!document) return <div className={styles.readingEmpty}>
    <span className={styles.readingIcon}><Icon name="book" /></span>
    <p><strong>Abre tus apuntes aquí</strong>En Fuentes, elige «Ver documento» para comenzar.</p>
  </div>;

  return <article className={styles.reading} aria-labelledby="reading-filename">
    <header className={styles.readingHeading}><span className={styles.panelIcon}><Icon name="file" /></span>
      <h3 id="reading-filename">{document.originalFilename}</h3></header>
    {/\.pdf$/i.test(document.originalFilename) ? <>
      <PdfViewer documentId={document.documentId} />
      <details onToggle={event => { if (event.currentTarget.open) setTextRequested(true); }}>
        <summary>Leer texto extraído</summary>
        {textRequested && <DocumentText documentId={document.documentId} />}
      </details>
    </> : <DocumentText documentId={document.documentId} />}
  </article>;
}
