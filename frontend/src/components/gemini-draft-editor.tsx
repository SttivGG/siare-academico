"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { UUID } from "../lib/activity-policy";
import type { Activity, ActivityType, Question, Source, Word } from "../lib/activities";
import type { Document } from "./subject-documents";
import { Journey, optionLetter, QuestionBar, StepButtons, StudyHeading } from "./study-workspace";
import styles from "./study-workspace.module.css";
import notebook from "./subject-notebook.module.css";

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

function DraftReference({ label, quote }: { label: string; quote: string }) {
  return <details className={styles.details}>
    <summary>Referencia documental</summary>
    <div className={styles.reference}>
      <p>{label}</p>
      <blockquote className={styles.referenceQuote}>{quote}</blockquote>
    </div>
  </details>;
}

function DraftQuestionFields({ question, update }: { question: DraftQuestion; update: (patch: Partial<DraftQuestion>) => void }) {
  const prefix = useId();
  return <>
    <TextField label="Enunciado" name={`prompt-${question.id}`} max={2000} value={question.prompt}
      multiline onChange={prompt => update({ prompt })} />
    <fieldset className={styles.options}>
      <legend>Opciones. Marca una respuesta correcta.</legend>
      {question.options.map((option, position) => {
        const letter = optionLetter(position);
        const id = `${prefix}-${position}`;
        return <div className={`${styles.option} ${styles.editOption}`} key={option.id}>
          <label htmlFor={id} className={styles.letter}><span className="sr-only">Opción </span>{letter}</label>
          <textarea id={id} name={`option-${question.id}-${option.id}`} rows={1} maxLength={1000} required
            value={option.text} onChange={event => {
              const text = event.target.value;
              update({ options: question.options.map(item => item.id === option.id ? { ...item, text } : item) });
            }} />
          <label className={styles.optionAnswer}>
            <input type="radio" name={`answer-${question.id}`} value={option.id} required aria-label={`Marcar opción ${letter} como correcta`}
              checked={question.correctOptionId === option.id} onChange={() => update({ correctOptionId: option.id })} />
            Correcta
          </label>
        </div>;
      })}
    </fieldset>
    <TextField label="Explicación" name={`explanation-${question.id}`} max={2000} value={question.explanation}
      multiline onChange={explanation => update({ explanation })} />
  </>;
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
  const [position, setPosition] = useState(0);
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const inFlight = useRef(false);
  const formTitle = useId();
  const reviewTitle = useId();
  const alert = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const itemHeading = useRef<HTMLHeadingElement>(null);
  const dirty = !!draft && bank !== draft.draft;
  const isQuiz = draft?.type === "QUIZ";
  const entries = (isQuiz ? bank?.questions : bank?.words) ?? [];
  const question = isQuiz ? bank?.questions[position] : undefined;
  const word = isQuiz ? undefined : bank?.words[position];
  const entry = question ?? word;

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

  function edit(next: DraftBank, id: string) {
    setBank(next); setConfirmed(false); setError("");
    setReviewed(current => ({ ...current, [id]: false }));
  }
  function navigate(index: number) {
    setPosition(index);
    requestAnimationFrame(() => itemHeading.current?.focus());
  }
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !bank) return;
    const incomplete = entries.findIndex(item => !item.explanation.trim() || ("prompt" in item
      ? !item.prompt.trim() || item.options.some(option => !option.text.trim()) ||
        !item.options.some(option => option.id === item.correctOptionId)
      : !item.answer.trim() || !item.clue.trim()));
    if (incomplete >= 0) {
      setPosition(incomplete);
      const label = isQuiz ? "la pregunta" : "el término";
      handleError(new Error(`Completa ${label} ${incomplete + 1} antes de continuar.`));
      return;
    }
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
    setPosition(0); setReviewed({});
  }

  function sourceLabel(item: DraftSource) {
    const source = draft?.sources?.find(value => value.sourceIndex === item.fragmentIndex);
    const name = documents.find(document => document.documentId === source?.documentId)?.originalFilename;
    return [name, item.reference, `Fragmento ${source?.fragmentIndex ?? item.fragmentIndex}`].filter(Boolean).join(" · ");
  }

  return <section className={styles.study} aria-label="Generación con Gemini">
    <div role="status" className={busy || notice ? styles.muted : "sr-only"}>{busy || notice}</div>
    {error && <p ref={alert} role="alert" tabIndex={-1} className="notice error">{error}</p>}
    {activity && <div className="form-stack">
      <StudyHeading label="Actividad publicada" title={<h3 ref={heading} tabIndex={-1}>{activity.title}</h3>} />
      <div className={styles.actions}><button type="button" className={styles.primary} onClick={() => onOpen(activity)}>Resolver actividad</button>
        <button type="button" className={styles.secondary} onClick={startAgain}>Generar otra actividad</button></div>
    </div>}
    {!activity && !draft && <form method="post" action={`/api/bff/subjects/${subjectId}/activity-drafts`}
      className="form-stack" aria-labelledby={formTitle} aria-busy={!!busy} onSubmit={generate}>
      <h3 id={formTitle} className={notebook.formTitle}>Configurar actividad</h3>
      <fieldset className={notebook.practiceType} disabled={!!busy}>
        <legend>Tipo de práctica</legend>
        <div>
          {(["QUIZ", "CROSSWORD"] as const).map(type => <label key={type} className="gemini-choice">
            <input type="radio" name="type" value={type} checked={settings.type === type}
              onChange={() => changeSettings({ type, count: type === "QUIZ" ? 3 : 4 })} />
            {type === "QUIZ" ? "Generar Quiz" : "Generar Crucigrama"}
          </label>)}
        </div>
      </fieldset>
      <div className={styles.workspace}>
      <div className={`${styles.card} ${styles.builder}`}>
      <fieldset className="bank-fields form-stack" disabled={!!busy}>
        <legend>Material de estudio</legend>
        <p className="hint">Elige hasta cinco documentos con texto disponible.</p>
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
        <button type="button" className={styles.quiet} onClick={() => setLoadDocuments(value => value + 1)}>Actualizar documentos</button>
      </fieldset>
      </div>
      <div className={`${styles.card} ${styles.builder}`}>
      <fieldset className="bank-fields form-stack" disabled={!!busy}>
        <legend>Alcance y cantidad</legend>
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
      </fieldset>
      </div>
      </div>
      <label className={styles.confirm}>
        <input name="externalProcessingConsent" type="checkbox" required disabled={!!busy} checked={consent} onChange={event => setConsent(event.target.checked)} />
        <span>Autorizo enviar fragmentos de los documentos seleccionados y el tema a Gemini. Confirmo que puedo compartir ese contenido y que no contiene datos personales ni confidenciales.</span>
      </label>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={!!busy || !documents.length}>
          {requestId ? "Reintentar generación" : "Generar borrador con Gemini"}
        </button>
        {requestId && <button type="button" className={styles.secondary} disabled={!!busy}
          onClick={() => void run("Consultando borrador…", () => getSaved(requestId))}>Consultar borrador</button>}
      </div>
    </form>}
    {!activity && draft && bank && <form className="form-stack" method="post"
      action={`/api/bff/activity-drafts/${draft.draftId}/publish`} aria-labelledby={reviewTitle}
      onSubmit={review} aria-busy={!!busy}>
      <StudyHeading label="Borrador Gemini" title={<h3 id={reviewTitle} ref={heading} tabIndex={-1}>Revisar {isQuiz ? "Quiz" : "Crucigrama"}</h3>}>
        <p>{draft.topic}</p>
        <p className={styles.muted}>{draft.generatorVersion} · Revisión {draft.draftRevision} · Disponible hasta {new Date(draft.expiresAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}.</p>
      </StudyHeading>
        {draft.warnings.includes("OCR_APPLIED") && <p className="notice">Una fuente se reconoció por OCR. Comprueba sus citas.</p>}
      {entry ? <div className={styles.workspace}>
        <section className={styles.card} aria-label={isQuiz ? "Pregunta para revisar" : "Término para revisar"}>
          <QuestionBar index={position} total={entries.length} item={isQuiz ? "Pregunta" : "Término"}
            kind={reviewed[entry.id] ? (isQuiz ? "Revisada" : "Revisado") : "Pendiente de revisión"} />
          <div className={styles.body}>
            <h4 ref={itemHeading} tabIndex={-1} className={styles.topic}>
              <span className="sr-only">{isQuiz ? "Pregunta" : "Término"} {position + 1}. </span>{entry.topic}
            </h4>
            <fieldset className={`${styles.controlFields} form-stack`} disabled={!!busy} key={entry.id}>
              <legend className="sr-only">Contenido para revisar</legend>
              {question && <DraftQuestionFields question={question} update={patch => edit({
                ...bank, questions: bank.questions.map(item => item.id === question.id ? { ...item, ...patch } : item),
              }, question.id)} />}
              {word && <>
                <TextField label="Término" name={`term-${word.id}`} max={100} value={word.answer} onChange={answer => edit({
                  ...bank, words: bank.words.map(item => item.id === word.id ? { ...item, answer } : item),
                }, word.id)} />
                <TextField label="Pista" name={`clue-${word.id}`} max={2000} value={word.clue} multiline onChange={clue => edit({
                  ...bank, words: bank.words.map(item => item.id === word.id ? { ...item, clue } : item),
                }, word.id)} />
                <TextField label="Explicación" name={`explanation-${word.id}`} max={2000} value={word.explanation} multiline onChange={explanation => edit({
                  ...bank, words: bank.words.map(item => item.id === word.id ? { ...item, explanation } : item),
                }, word.id)} />
              </>}
              <DraftReference label={sourceLabel(entry.source)} quote={entry.source.quote} />
            </fieldset>
          </div>
          <StepButtons index={position} total={entries.length} onNavigate={navigate} />
        </section>
        <Journey current={position} item={isQuiz ? "Pregunta" : "Término"} completedLabel={isQuiz ? "revisadas" : "revisados"}
          statuses={entries.map(item => reviewed[item.id] ? "reviewed" : "pending")} legend={["reviewed", "pending"]} onNavigate={navigate}>
          <label className={styles.confirm}><input type="checkbox" checked={!!reviewed[entry.id]} disabled={!!busy}
            onChange={event => {
              const checked = event.target.checked;
              setReviewed(current => ({ ...current, [entry.id]: checked }));
            }} />{isQuiz ? "Pregunta revisada" : "Término revisado"}</label>
          <p className={styles.muted}>{dirty ? "Hay cambios por guardar." : "Revisión guardada."}</p>
          {!dirty && <label className={styles.confirm}><input type="checkbox" name="reviewConfirmed" required checked={confirmed} disabled={!!busy}
            onChange={event => setConfirmed(event.target.checked)} />
            <span>Revisé la exactitud, la claridad, las respuestas y las citas. Confirmo la publicación.</span></label>}
          <button type="submit" className={styles.primary} disabled={!!busy}>{dirty ? "Guardar cambios" : "Publicar actividad"}</button>
          <button type="button" className={styles.secondary} disabled={!!busy}
            onClick={() => void run("Consultando borrador…", async () => {
              await getSaved(draft.draftId);
              setPosition(0); setReviewed({});
            })}>Cargar revisión guardada</button>
          {!dirty && <button type="button" className={styles.quiet} disabled={!!busy} onClick={startAgain}>Generar otra actividad</button>}
        </Journey>
      </div> : <p className="notice" role="status">Este borrador no tiene contenido para revisar.</p>}
    </form>}
    {!activity && !draft && requestId && error && <button type="button" className="button subtle" disabled={!!busy} onClick={startAgain}>Nueva solicitud</button>}
  </section>;
}
