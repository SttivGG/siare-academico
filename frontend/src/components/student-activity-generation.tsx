"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { UUID } from "../lib/activity-policy";
import type { Activity, ActivityType } from "../lib/activities";
import type { Document } from "./subject-documents";
import { ActivityGenerationForm, type GenerationSettings } from "./activity-generation-form";
import styles from "./study-workspace.module.css";

type Generation = GenerationSettings & { requestId: string };
const defaults: GenerationSettings = { documentIds: [], type: "QUIZ", count: 10 };
const messages: Record<string, string> = {
  GEMINI_QUOTA_EXHAUSTED: "El servicio de generación alcanzó su límite. Intenta de nuevo más tarde.",
  GENERATOR_BUSY: "El servicio de generación está ocupado. Espera unos segundos y vuelve a pulsar Generar.",
  GENERATOR_UNAVAILABLE: "La generación está temporalmente fuera de servicio. Intenta de nuevo más tarde.",
  GENERATION_DISABLED: "La generación todavía no está disponible.",
  GENERATOR_CONTRACT_INVALID: "No pudimos preparar una actividad válida. Inténtalo de nuevo o elige otras fuentes.",
  GEMINI_INVALID_JSON: "La actividad llegó incompleta. Puedes intentarlo de nuevo.",
  GEMINI_INVALID_CONTENT: "No pudimos respaldar todas las respuestas con tu material. Elige otras fuentes o inténtalo de nuevo.",
  GEMINI_TRUNCATED: "La actividad quedó incompleta. Elige una cantidad menor o inténtalo de nuevo.",
  GEMINI_RESPONSE_BLOCKED: "No pudimos generar una actividad con este material. Prueba con otras fuentes.",
  GEMINI_CREDENTIALS: "La generación no está disponible en este momento. Intenta más tarde.",
  INVALID_CROSSWORD: "No pudimos cruzar los términos. Prueba con menos términos u otras fuentes.",
  GENERATION_TIMEOUT: "La generación tardó demasiado. Pulsa Generar para reintentar la misma solicitud.",
  GENERATION_UNCONFIRMED: "Se interrumpió la conexión. Pulsa Generar para recuperar la misma solicitud.",
  INSUFFICIENT_CONTENT: "Tu material contiene poca información para esta práctica. Elige otras fuentes o una cantidad menor.",
  EXTRACTION_CHANGED: "Una fuente cambió. Actualiza tus documentos y vuelve a generar la actividad.",
  TEXT_NOT_READY: "Una fuente ya no tiene texto disponible. Actualiza la lista de documentos.",
  DOCUMENT_AI_PERMISSION_REQUIRED: "Una fuente ya no tiene permiso de uso con IA. Revisa su autorización en Fuentes.",
  SUBJECT_ARCHIVED: "La materia está archivada. Puedes consultar las actividades guardadas.",
  INVALID_DRAFT_REQUEST: "Revisa el nombre, la cantidad y los documentos seleccionados.",
};

export function StudentActivityGeneration({ subjectId, userId, documentId, documentRevision, active, onSources, onOpen }: {
  subjectId: string; userId: string; documentId?: string; documentRevision: number; active: boolean;
  onSources: () => void; onOpen: (activity: Activity) => void;
}) {
  const route = `subjects/${subjectId}/activity-generation`;
  const storageKey = `siare.study-generation.${userId}.${subjectId}`;
  const [settings, setSettings] = useState<GenerationSettings>(defaults);
  const [suggestion, setSuggestion] = useState<{ type: ActivityType; title: string } | null>(null);
  const [nameError, setNameError] = useState(false);
  const preselect = useRef(documentId);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadDocuments, setLoadDocuments] = useState(0);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [documentError, setDocumentError] = useState("");
  const [busy, setBusy] = useState<"generation" | "recovery" | null>(null);
  const [error, setError] = useState("");
  const pending = useRef<Generation | null>(null);
  const inFlight = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const open = useRef(onOpen);
  useEffect(() => { open.current = onOpen; }, [onOpen]);

  const suggestedTitle = suggestion?.type === settings.type ? suggestion.title : "";

  function showError(message: string) {
    setError(message);
    requestAnimationFrame(() => alert.current?.focus());
  }

  function clearPending() {
    pending.current = null;
    try { sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
  }

  function openActivity(activity: Activity) {
    if (activity.subjectId !== subjectId) throw new Error("No se pudo abrir la actividad de esta materia.");
    clearPending();
    setSettings(current => ({ ...current, title: undefined }));
    open.current(activity);
  }

  useEffect(() => {
    if (!active) return;
    let current = true;
    setDocumentError("");
    api<Document[]>(`subjects/${subjectId}/documents`).then(result => {
      if (!current) return;
      const eligible = result.filter(document => document.status === "READY" && document.aiPermission?.authorized);
      setDocuments(eligible);
      const selected = preselect.current;
      preselect.current = undefined;
      if (selected && eligible.some(document => document.documentId === selected))
        setSettings(value => value.documentIds.length ? value : { ...value, documentIds: [selected] });
    }).catch(() => { if (current) setDocumentError("No se pudo cargar la lista de documentos."); })
      .finally(() => { if (current) setDocumentsLoaded(true); });
    return () => { current = false; };
  }, [subjectId, loadDocuments, documentRevision, active]);

  useEffect(() => {
    if (!active) return;
    let current = true;
    setNameError(false);
    api<{ title: string }>(`${route}/name/${settings.type}`).then(
      value => { if (current) setSuggestion({ type: settings.type, title: value.title }); },
      () => { if (current) setNameError(true); },
    );
    return () => { current = false; };
  }, [route, settings.type, active]);

  useEffect(() => {
    let current = true;
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (!stored) return;
      const last: Generation = JSON.parse(stored);
      if (!UUID.test(last.requestId) || !Array.isArray(last.documentIds) || !["QUIZ", "CROSSWORD"].includes(last.type)) return;
      const { requestId, ...savedSettings } = last;
      preselect.current = undefined;
      pending.current = last;
      setSettings(savedSettings);
      inFlight.current = true;
      setBusy("recovery");
      void api<Activity>(`${route}/${requestId}`).then(activity => {
        if (current) openActivity(activity);
      }).catch(failure => {
        if (current && !(failure instanceof ApiError && failure.status === 404))
          showError("No pudimos recuperar la actividad. Pulsa Generar para volver a intentarlo.");
      }).finally(() => {
        if (current) { inFlight.current = false; setBusy(null); }
      });
    } catch { /* The activity is still recoverable from the catalog if storage is unavailable. */ }
    return () => { current = false; };
    // Recovery is tied to the authenticated user and subject, not to changes in form or callback state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, storageKey]);

  function changeSettings(patch: Partial<GenerationSettings>) {
    clearPending();
    setError("");
    setSettings(value => ({ ...value, ...patch }));
  }

  function selectDocument(id: string, selected: boolean) {
    const valid = settings.documentIds.filter(value => documents.some(document => document.documentId === value));
    changeSettings({ documentIds: selected ? [...valid, id] : valid.filter(item => item !== id) });
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !(settings.title ?? suggestedTitle).trim()) return;
    if (!settings.documentIds.length || settings.documentIds.some(id => !documents.some(document => document.documentId === id))) {
      showError("Selecciona entre uno y cinco documentos con texto disponible.");
      return;
    }
    const body = pending.current ?? { ...settings, title: settings.title?.trim(), requestId: crypto.randomUUID() };
    pending.current = body;
    try { sessionStorage.setItem(storageKey, JSON.stringify(body)); } catch { /* Storage is optional. */ }
    inFlight.current = true;
    setBusy("generation");
    setError("");
    try {
      openActivity(await api<Activity>(route, "POST", body));
    } catch (failure) {
      if (failure instanceof ApiError && ["GENERATION_RESTART_REQUIRED", "DRAFT_EXPIRED", "IDEMPOTENCY_CONFLICT"].includes(failure.code ?? "")) {
        clearPending();
        showError("La solicitud anterior ya no se puede recuperar. Pulsa Generar para iniciar otra con esta configuración.");
      } else {
        showError(failure instanceof ApiError && messages[failure.code ?? ""]
          ? messages[failure.code ?? ""]
          : "No pudimos completar la actividad. Pulsa Generar para reintentar.");
      }
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  return <section className={styles.study} aria-label="Generación de actividades">
    {error && <p ref={alert} role="alert" tabIndex={-1} className="notice error">{error}</p>}
    <ActivityGenerationForm settings={settings} suggestedTitle={suggestedTitle} nameError={nameError}
      documents={documents} documentsLoaded={documentsLoaded} documentError={documentError}
      busy={busy !== null} generating={busy === "generation"} recovering={busy === "recovery"}
      onSettings={changeSettings} onDocument={selectDocument} onSources={onSources}
      onRefresh={() => setLoadDocuments(value => value + 1)} onSubmit={generate} />
  </section>;
}
