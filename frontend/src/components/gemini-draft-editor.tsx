"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { UUID } from "../lib/activity-policy";
import type { Activity, ActivityType, Question, Source, Word } from "../lib/activities";
import type { Document } from "./subject-documents";

type DraftSource = Source & { fragmentIndex: number; unitType: string; unitNumber: number; quote: string };
type DraftQuestion = Question & { source: DraftSource };
type DraftWord = Word & { source: DraftSource; explanation: string };
type DraftBank = { validated: false; questions: DraftQuestion[]; words: DraftWord[] };
type Draft = {
  draftId: string; subjectId: string; topic: string; type: ActivityType; draftRevision: number;
  draft: DraftBank; expiresAt: string; generatorVersion: string; warnings: string[];
  sources?: { documentId: string; fragmentIndex: number; sourceIndex: number; reference: string }[];
};
type Settings = {
  documentIds: string[]; type: ActivityType; topic: string; count: number; gridSize: number;
};
type Generation = Settings & { requestId: string; externalProcessingConsent: true };
const defaults: Settings = { documentIds: [], type: "QUIZ", topic: "", count: 3, gridSize: 15 };
const messages: Record<string, string> = {
  GEMINI_QUOTA_EXHAUSTED: "Cuota de Gemini agotada. Intenta de nuevo más tarde.",
  GENERATOR_BUSY: "El servicio de generación está ocupado. Espera unos segundos y reintenta.",
  GENERATOR_UNAVAILABLE: "Gemini no está disponible. Puedes volver a intentar la generación.",
  GENERATION_DISABLED: "La generación con Gemini aún no está habilitada en esta instalación.",
  GENERATOR_CONTRACT_INVALID: "La respuesta de Gemini no pasó la validación. Prueba otro alcance o reintenta.",
  GEMINI_INVALID_JSON: "Gemini devolvió un formato que Sorvo no pudo leer. Puedes reintentar.",
  GEMINI_INVALID_CONTENT: "Las preguntas o pistas de Gemini no cumplieron los requisitos de evidencia o contenido. Ajusta el alcance o reintenta.",
  GEMINI_TRUNCATED: "Gemini dejó la actividad incompleta. Reduce la cantidad de ítems o reintenta.",
  GEMINI_RESPONSE_BLOCKED: "Gemini bloqueó la respuesta para este alcance. Ajusta el tema o selecciona otras fuentes.",
  GEMINI_CREDENTIALS: "La conexión con Gemini requiere revisar la configuración. Contacta al administrador.",
  INVALID_CROSSWORD: "Los términos no forman una cuadrícula válida. Amplía la cuadrícula, reduce la cantidad de términos o reintenta.",
  GENERATION_TIMEOUT: "Gemini tardó demasiado. Puedes reintentar la misma solicitud.",
  GENERATION_UNCONFIRMED: "La conexión se interrumpió. Consulta el borrador o reintenta la misma solicitud.",
  INSUFFICIENT_CONTENT: "Los fragmentos disponibles no contienen evidencia suficiente. Elige otras fuentes o ajusta el alcance.",
  DRAFT_REVISION_CONFLICT: "El borrador cambió. Carga la última revisión antes de continuar.",
  DRAFT_EXPIRED: "Este borrador expiró. Puedes generar uno nuevo.",
  INVALID_DRAFT_CONTENT: "Revisa que cada cita literal sustente la respuesta elegida y que no haya duplicados.",
  EXTRACTION_CHANGED: "Cambió la extracción de una fuente. Genera un borrador con su versión actual.",
  TEXT_NOT_READY: "Una fuente ya no tiene texto disponible. Actualiza la lista de documentos.",
};

function TextField({ label, name, value, onChange, max, multiline = false }: {
  label: string; name: string; value: string; onChange: (value: string) => void; max: number; multiline?: boolean;
}) {
  const id = useId();
  const props = { id, name, value, maxLength: max, required: true,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value) };
  return <div className="field"><label htmlFor={id}>{label}</label>
    {multiline ? <textarea {...props} rows={2} /> : <input {...props} />}</div>;
}

export function GeminiDraftEditor({ subjectId, userId, documentId, onOpen }: {
  subjectId: string; userId: string; documentId?: string; onOpen: (activity: Activity) => void;
}) {
  const storageKey = `siare.gemini.${userId}.${subjectId}`;
  const [settings, setSettings] = useState<Settings>({ ...defaults, documentIds: documentId ? [documentId] : [] });
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadDocuments, setLoadDocuments] = useState(0);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [documentError, setDocumentError] = useState("");
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [bank, setBank] = useState<DraftBank | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState("");
  const inFlight = useRef(false);
  const formTitle = useId();
  const reviewTitle = useId();
  const alert = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = !!draft && bank !== draft.draft;

  function handleError(error: unknown) {
    const message = error instanceof ApiError ? messages[error.code ?? ""] ?? error.message
      : error instanceof Error ? error.message : "No se pudo completar la solicitud.";
    setError(message);
    requestAnimationFrame(() => alert.current?.focus());
  }

  const showDraft = useCallback((value: Draft) => {
    if (value.subjectId !== subjectId) throw new Error("El borrador pertenece a otra materia.");
    setDraft(value); setBank(value.draft); setConfirmed(false); setNotice("Borrador disponible.");
  }, [subjectId]);

  const getSaved = useCallback(async (id: string) => {
    try {
      showDraft(await api<Draft>(`activity-drafts/${id}`));
    } catch (failure) {
      if (!(failure instanceof ApiError)) throw failure;
      if (failure.code === "DRAFT_ALREADY_PUBLISHED" && UUID.test(failure.fields.activityId ?? "")) {
        const published = await api<Activity>(`activities/${failure.fields.activityId}`);
        if (published.subjectId !== subjectId) throw new Error("La actividad pertenece a otra materia.");
        setActivity(published); setNotice("Actividad publicada.");
      } else if (failure.status === 404) {
        setNotice("Todavía no hay un borrador confirmado para esta solicitud.");
      } else throw failure;
    }
  }, [showDraft, subjectId]);

  useEffect(() => {
    let active = true;
    setDocumentError("");
    api<Document[]>(`subjects/${subjectId}/documents`)
      .then(result => { if (active) setDocuments(result.filter(document => document.status === "READY")); })
      .catch(() => { if (active) setDocumentError("No se pudo cargar la lista de documentos."); })
      .finally(() => { if (active) setDocumentsLoaded(true); });
    return () => { active = false; };
  }, [subjectId, loadDocuments]);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (!stored) return;
      const last: Generation = JSON.parse(stored);
      if (!UUID.test(last.requestId)) return;
      const { requestId, externalProcessingConsent, ...savedSettings } = last;
      setSettings(savedSettings); setRequestId(requestId); setConsent(externalProcessingConsent);
      inFlight.current = true; setBusy("Consultando borrador…");
      void getSaved(requestId).catch(handleError).finally(() => { inFlight.current = false; setBusy(""); });
    } catch { /* The server still keeps successful drafts if local storage is unavailable. */ }
  }, [getSaved, storageKey]);

  function resetRequest() {
    setRequestId(""); setError(""); setNotice("");
    try { sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
  }
  function changeSettings(patch: Partial<Settings>) {
    resetRequest();
    setSettings(value => ({ ...value, ...patch }));
  }
  function selectDocument(id: string, selected: boolean) {
    if (selected && settings.documentIds.length >= 5) {
      setError("Puedes seleccionar hasta cinco documentos.");
      return;
    }
    changeSettings({ documentIds: selected ? [...settings.documentIds, id] : settings.documentIds.filter(item => item !== id) });
    setConsent(false);
  }

  async function run(label: string, work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(label); setNotice(""); setError("");
    try { await work(); }
    catch (failure) { handleError(failure); }
    finally { inFlight.current = false; setBusy(""); }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings.documentIds.length || settings.documentIds.some(id => !documents.some(document => document.documentId === id))) {
      handleError(new Error("Selecciona entre uno y cinco documentos con texto disponible."));
      return;
    }
    if (!consent || !settings.topic.trim() || inFlight.current) return;
    const id = requestId || crypto.randomUUID();
    const body: Generation = { ...settings, topic: settings.topic.trim(), requestId: id, externalProcessingConsent: true };
    setRequestId(id);
    try { sessionStorage.setItem(storageKey, JSON.stringify(body)); } catch { /* Storage is optional. */ }
    void run("Generando con Gemini…", async () => {
      showDraft(await api<Draft>(`subjects/${subjectId}/activity-drafts`, "POST", body));
      requestAnimationFrame(() => heading.current?.focus());
    });
  }

  function edit(next: DraftBank) { setBank(next); setConfirmed(false); setError(""); }
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !bank) return;
    if (dirty) {
      void run("Guardando revisión…", async () => {
        showDraft(await api<Draft>(`activity-drafts/${draft.draftId}`, "PUT", { draftRevision: draft.draftRevision, draft: bank }));
        setNotice("Revisión guardada. Ya puedes confirmar la publicación.");
      });
    } else if (confirmed) {
      void run("Publicando actividad…", async () => {
        const saved = await api<Activity>(`activity-drafts/${draft.draftId}/publish`, "POST", {
          draftRevision: draft.draftRevision, reviewConfirmed: true, idempotencyKey: draft.draftId,
        });
        setActivity(saved); setNotice("Actividad publicada.");
        requestAnimationFrame(() => heading.current?.focus());
      });
    }
  }

  function startAgain() {
    resetRequest(); setDraft(null); setBank(null); setActivity(null); setConfirmed(false); setConsent(false);
  }

  function sourceLabel(item: DraftSource) {
    const source = draft?.sources?.find(value => value.sourceIndex === item.fragmentIndex);
    const name = documents.find(document => document.documentId === source?.documentId)?.originalFilename;
    return [name, item.reference, `Fragmento ${source?.fragmentIndex ?? item.fragmentIndex}`].filter(Boolean).join(" · ");
  }

  return <section className="form-stack" aria-label="Generación con Gemini">
    <div role="status">{busy || notice}</div>
    {error && <p ref={alert} role="alert" tabIndex={-1} className="notice error">{error}</p>}
    {activity && <div className="form-stack">
      <h3 ref={heading} tabIndex={-1}>{activity.title}</h3>
      <div className="actions"><button type="button" className="button primary" onClick={() => onOpen(activity)}>Resolver actividad</button>
        <button type="button" className="button secondary" onClick={startAgain}>Generar otra actividad</button></div>
    </div>}
    {!activity && !draft && <form method="post" action={`/api/bff/subjects/${subjectId}/activity-drafts`}
      className="form-stack" aria-labelledby={formTitle} aria-busy={!!busy} onSubmit={generate}>
      <h3 id={formTitle}>Configurar actividad</h3>
      <fieldset className="bank-fields form-stack" disabled={!!busy}>
        <legend>Documentos con texto disponible</legend>
        {documentError && <p className="notice error">{documentError}</p>}
        {!documentsLoaded && <p>Cargando documentos…</p>}
        {documentsLoaded && !documents.length && !documentError && <p className="hint">Procesa un documento de esta materia para usarlo como fuente.</p>}
        <div className="gemini-documents">
          {documents.map(document => <label key={document.documentId} className="gemini-choice">
            <input type="checkbox" name="documentIds" value={document.documentId} checked={settings.documentIds.includes(document.documentId)}
              onChange={event => selectDocument(document.documentId, event.target.checked)} />
            <span>{document.originalFilename}</span>
          </label>)}
        </div>
        <button type="button" className="button subtle" onClick={() => setLoadDocuments(value => value + 1)}>Actualizar documentos</button>
      </fieldset>
      <fieldset className="bank-fields form-stack" disabled={!!busy}>
        <legend>Tipo de actividad</legend>
        <div className="actions">{(["QUIZ", "CROSSWORD"] as const).map(type => <label key={type} className="gemini-choice">
          <input type="radio" name="type" value={type} checked={settings.type === type}
            onChange={() => changeSettings({ type, count: type === "QUIZ" ? 3 : 4 })} />
          {type === "QUIZ" ? "Quiz" : "Crucigrama"}
        </label>)}</div>
        <TextField label="Tema o alcance" name="topic" max={100} value={settings.topic} onChange={topic => changeSettings({ topic })} />
        <div className="editor-numbers">
          <label className="field">{settings.type === "QUIZ" ? "Cantidad de preguntas" : "Cantidad de términos"}
            <input name="count" type="number" required min={settings.type === "QUIZ" ? 1 : 2}
              max={settings.type === "QUIZ" ? 50 : 12} value={settings.count}
              onChange={event => changeSettings({ count: Number(event.target.value) })} />
          </label>
          {settings.type === "CROSSWORD" && <label className="field">Tamaño de cuadrícula
            <input name="gridSize" type="number" required min={5} max={25} value={settings.gridSize}
              onChange={event => changeSettings({ gridSize: Number(event.target.value) })} />
          </label>}
        </div>
        <label className="gemini-choice">
          <input name="externalProcessingConsent" type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} />
          <span>Autorizo enviar fragmentos de los documentos seleccionados y el tema a Gemini. Confirmo que puedo compartir ese contenido y que no contiene datos personales ni confidenciales.</span>
        </label>
      </fieldset>
      <div className="actions">
        <button type="submit" className="button primary" disabled={!!busy || !documents.length}>
          {requestId ? "Reintentar generación" : "Generar con Gemini"}
        </button>
        {requestId && <button type="button" className="button secondary" disabled={!!busy}
          onClick={() => void run("Consultando borrador…", () => getSaved(requestId))}>Consultar borrador</button>}
      </div>
    </form>}
    {!activity && draft && bank && <form className="form-stack" method="post"
      action={`/api/bff/activity-drafts/${draft.draftId}/publish`} aria-labelledby={reviewTitle}
      onSubmit={review} aria-busy={!!busy}>
      <div><h3 id={reviewTitle} ref={heading} tabIndex={-1}>Revisar {draft.type === "QUIZ" ? "Quiz" : "Crucigrama"}</h3>
        <p className="hint">{draft.generatorVersion} · Revisión {draft.draftRevision} · Disponible hasta {new Date(draft.expiresAt).toLocaleString("es-CO")}.</p>
        {draft.warnings.includes("OCR_APPLIED") && <p className="notice">Una fuente se reconoció por OCR. Comprueba sus citas.</p>}
      </div>
      <fieldset className="bank-fields form-stack" disabled={!!busy}>
        <legend>Contenido para revisar</legend>
        {bank.questions.map((question, index) => {
          const update = (patch: Partial<DraftQuestion>) => edit({ ...bank, questions: bank.questions.map(item => item.id === question.id ? { ...item, ...patch } : item) });
          return <fieldset className="bank-fields bank-review form-stack" key={question.id}>
            <legend>Pregunta {index + 1}</legend>
            <TextField label="Enunciado" name={`prompt-${question.id}`} max={2000} value={question.prompt} multiline onChange={prompt => update({ prompt })} />
            <fieldset className="bank-fields form-stack"><legend>Opciones. Marca una respuesta correcta.</legend>
              {question.options.map((option, position) => <div className="form-stack" key={option.id}>
                <TextField label={`Opción ${position + 1}`} name={`option-${question.id}-${option.id}`} max={1000} value={option.text}
                  onChange={text => update({ options: question.options.map(item => item.id === option.id ? { ...item, text } : item) })} />
                <label className="gemini-choice"><input type="radio" name={`answer-${question.id}`} value={option.id}
                  checked={question.correctOptionId === option.id} onChange={() => update({ correctOptionId: option.id })} />
                  Marcar opción {position + 1} como correcta</label>
              </div>)}
            </fieldset>
            <TextField label="Explicación" name={`explanation-${question.id}`} max={2000} value={question.explanation} multiline onChange={explanation => update({ explanation })} />
            <p className="source-note">{sourceLabel(question.source)}</p>
            <TextField label="Cita literal" name={`quote-${question.id}`} max={4000} value={question.source.quote} multiline onChange={quote => update({ source: { ...question.source, quote } })} />
          </fieldset>;
        })}
        {bank.words.map((word, index) => {
          const update = (patch: Partial<DraftWord>) => edit({ ...bank, words: bank.words.map(item => item.id === word.id ? { ...item, ...patch } : item) });
          return <fieldset className="bank-fields bank-review form-stack" key={word.id}>
            <legend>Término {index + 1}</legend>
            <TextField label="Término" name={`term-${word.id}`} max={100} value={word.answer} onChange={answer => update({ answer })} />
            <TextField label="Pista" name={`clue-${word.id}`} max={2000} value={word.clue} multiline onChange={clue => update({ clue })} />
            <TextField label="Explicación" name={`explanation-${word.id}`} max={2000} value={word.explanation} multiline onChange={explanation => update({ explanation })} />
            <p className="source-note">{sourceLabel(word.source)}</p>
            <TextField label="Cita literal" name={`quote-${word.id}`} max={4000} value={word.source.quote} multiline onChange={quote => update({ source: { ...word.source, quote } })} />
          </fieldset>;
        })}
        {!dirty && <label className="gemini-choice"><input type="checkbox" name="reviewConfirmed" required checked={confirmed}
          onChange={event => setConfirmed(event.target.checked)} />
          <span>Revisé la exactitud, la claridad, las respuestas y las citas. Confirmo la publicación.</span></label>}
      </fieldset>
      <div className="actions">
        <button type="submit" className="button primary" disabled={!!busy}>{dirty ? "Guardar revisión" : "Publicar actividad"}</button>
        <button type="button" className="button secondary" disabled={!!busy}
          onClick={() => void run("Consultando borrador…", () => getSaved(draft.draftId))}>Cargar revisión guardada</button>
        {!dirty && <button type="button" className="button subtle" disabled={!!busy} onClick={startAgain}>Generar otra actividad</button>}
      </div>
    </form>}
    {!activity && !draft && requestId && error && <button type="button" className="button subtle" disabled={!!busy} onClick={startAgain}>Nueva solicitud</button>}
  </section>;
}
