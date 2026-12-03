"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { sessionFetch } from "../lib/renew-session";
import styles from "./subject-notebook.module.css";

export function PdfViewer({ documentId }: { documentId: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoomed, setZoomed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [renderError, setRenderError] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [width, setWidth] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    let loading: PDFDocumentLoadingTask | undefined;
    setLoadError(false);
    async function open() {
      const [pdfjs, response] = await Promise.all([
        import("pdfjs-dist"),
        sessionFetch(`/api/files/documents/${documentId}/download`, { cache: "no-store", signal: abort.signal }),
      ]);
      if (!response.ok) throw new Error("PDF no disponible");
      const data = new Uint8Array(await response.arrayBuffer());
      if (abort.signal.aborted) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
      loading = pdfjs.getDocument({ data });
      const document = await loading.promise;
      if (!abort.signal.aborted) setPdf(document);
    }
    void open().catch(() => { if (!abort.signal.aborted) setLoadError(true); });
    return () => {
      abort.abort();
      void loading?.destroy().catch(() => {});
    };
  }, [documentId, retry]);

  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [pdf]);

  useEffect(() => {
    const target = canvas.current;
    if (!pdf || !target || width <= 0) return;
    let active = true;
    let task: RenderTask | undefined;
    setRendered(false);
    setRenderError(false);
    async function draw(target: HTMLCanvasElement, pdf: PDFDocumentProxy) {
      const sheet = await pdf.getPage(page);
      if (!active) return;
      const size = sheet.getViewport({ scale: 1 });
      const displayWidth = width * (zoomed ? 1.5 : 1);
      const displayScale = displayWidth / size.width;
      const pixelScale = Math.min(displayScale * window.devicePixelRatio, 4096 / Math.max(size.width, size.height));
      const renderViewport = sheet.getViewport({ scale: pixelScale });
      target.width = Math.ceil(renderViewport.width);
      target.height = Math.ceil(renderViewport.height);
      target.style.inlineSize = `${displayWidth}px`;
      task = sheet.render({ canvas: target, viewport: renderViewport });
      await task.promise;
      if (active) setRendered(true);
    }
    void draw(target, pdf).catch(() => { if (active) setRenderError(true); });
    return () => { active = false; task?.cancel(); };
  }, [pdf, page, width, zoomed]);

  if (loadError) return <div className="notice error">
    <p role="alert">No se pudo abrir el PDF. Puedes consultar el texto extraído.</p>
    <button type="button" className="button secondary" onClick={() => setRetry(value => value + 1)}>Reintentar PDF</button>
  </div>;
  if (!pdf) return <p className={styles.pdfLoading} role="status">Cargando PDF…</p>;

  return <div className={styles.pdfViewer}>
    <div className={styles.pdfToolbar}>
      <button type="button" className="button secondary" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Anterior</button>
      <span role="status">Página {page} de {pdf.numPages}</span>
      <button type="button" className="button secondary" disabled={page === pdf.numPages} onClick={() => setPage(value => value + 1)}>Siguiente</button>
      <button type="button" className="button subtle" aria-pressed={zoomed} onClick={() => setZoomed(value => !value)}>Ampliar</button>
    </div>
    <div ref={viewport} className={styles.pdfViewport} tabIndex={0} role="region" aria-label="Páginas del PDF">
      <canvas ref={canvas} className={styles.pdfPage} data-rendered={rendered} role="img" aria-label={`Página ${page} del PDF`} />
    </div>
    {renderError && <p role="alert" className="notice error">No se pudo mostrar esta página. Puedes consultar el texto extraído.</p>}
  </div>;
}
