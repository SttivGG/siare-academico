"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { UUID } from "../lib/activity-policy";
import type { Activity, ActivityType, Question, Source, Word } from "../lib/activities";
import type { Document } from "./subject-documents";
import { ActivityGenerationForm, type GenerationSettings } from "./activity-generation-form";
import { Journey, optionLetter, QuestionBar, StepButtons, StudyHeading } from "./study-workspace";
import styles from "./study-workspace.module.css";

type DraftSource = Source & { fragmentIndex: number; unitType: string; unitNumber: number; quote: string };
type DraftQuestion = Question & { source: DraftSource };
type DraftWord = Word & { source: DraftSource; explanation: string };
type DraftBank = { validated: false; questions: DraftQuestion[]; words: DraftWord[] };
type Draft = {
  draftId: string; subjectId: string; topic: string; title?: string; type: ActivityType; draftRevision: number;
  draft: DraftBank; expiresAt: string; warnings: string[];
  sources?: { documentId: string; fragmentIndex: number; sourceIndex: number; reference: string }[];
};
type Generation = GenerationSettings & { requestId: string };
const defaults: GenerationSettings = { documentIds: [], type: "QUIZ", count: 10 };
const messages: Record<string, string> = {
  GEMINI_QUOTA_EXHAUSTED: "El servicio de generación alcanzó su límite. Intenta de nuevo más tarde.",
  GENERATOR_BUSY: "El servicio de generación está ocupado. Espera unos segundos y reintenta.",
  GENERATOR_UNAVAILABLE: "La generación está temporalmente fuera de servicio. Intenta de nuevo más tarde.",
  GENERATION_DISABLED: "La generación todavía no está disponible.",
  GENERATOR_CONTRACT_INVALID: "No pudimos preparar una actividad válida. Intenta de nuevo o selecciona otras fuentes.",
  GEMINI_INVALID_JSON: "La actividad llegó incompleta. Puedes intentarlo de nuevo.",
  GEMINI_INVALID_CONTENT: "No se pudieron respaldar todas las respuestas con tu material. Selecciona otras fuentes o inténtalo de nuevo.",
  GEMINI_TRUNCATED: "La actividad quedó incompleta. Elige una cantidad menor o inténtalo de nuevo.",
  GEMINI_RESPONSE_BLOCKED: "No se pudo generar una actividad con este material. Prueba con otras fuentes.",
  GEMINI_CREDENTIALS: "La generación no está disponible en este momento. Intenta más tarde.",
  INVALID_CROSSWORD: "No se pudieron cruzar los términos. Prueba con menos términos u otras fuentes.",
  GENERATION_TIMEOUT: "La generación tardó demasiado. Puedes reintentar la misma solicitud.",
  GENERATION_UNCONFIRMED: "La conexión se interrumpió. Consulta el borrador o reintenta la misma solicitud.",
  INSUFFICIENT_CONTENT: "Tu material contiene poca información para esta práctica. Elige otras fuentes o una cantidad menor.",
  DRAFT_REVISION_CONFLICT: "El borrador cambió. Carga la última revisión antes de continuar.",
  DRAFT_EXPIRED: "Este borrador expiró. Puedes generar uno nuevo.",
  INVALID_DRAFT_CONTENT: "Revisa que cada cita literal sustente la respuesta elegida y que no haya duplicados.",
  EXTRACTION_CHANGED: "Una fuente cambió. Actualiza tus documentos y vuelve a generar la actividad.",
  TEXT_NOT_READY: "Una fuente ya no tiene texto disponible. Actualiza la lista de documentos.",
  DOCUMENT_AI_PERMISSION_REQUIRED: "Una fuente seleccionada ya no tiene permiso de uso con IA. Revisa su autorización en Fuentes.",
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

export function ActivityDraftEditor({ subjectId, userId, documentId, documentRevision, active, onSources, onOpen }: {
  subjectId: string; userId: string; documentId?: string; documentRevision: number; active: boolean;
  onSources: () => void; onOpen: (activity: Activity) => void;
}) {
  const storageKey = `siare.study-generation.${userId}.${subjectId}`;
  const legacyKey = `siare.gemini.${userId}.${subjectId}`;
  const [settings, setSettings] = useState<GenerationSettings>(defaults);
  const [suggestion, setSuggestion] = useState<{ type: ActivityType; title: string } | null>(null);
  const [nameError, setNameError] = useState(false);
  const preselect = useRef(documentId);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadDocuments, setLoadDocuments] = useState(0);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [documentError, setDocumentError] = useState("");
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
  const suggestedTitle = suggestion?.type === settings.type ? suggestion.title : "";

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
      .then(result => {
        if (!active) return;
        const eligible = result.filter(document => document.status === "READY" && document.aiPermission?.authorized);
        setDocuments(eligible);
        const selected = preselect.current;
        preselect.current = undefined;
        if (selected && eligible.some(document => document.documentId === selected)) {
          setSettings(current => current.documentIds.length ? current : { ...current, documentIds: [selected] });
        }
      })
      .catch(() => { if (active) setDocumentError("No se pudo cargar la lista de documentos."); })
      .finally(() => { if (active) setDocumentsLoaded(true); });
    return () => { active = false; };
  }, [subjectId, loadDocuments, documentRevision, active]);

  useEffect(() => {
    if (draft || activity) return;
    let current = true;
    setNameError(false);
    api<{ title: string }>(`subjects/${subjectId}/activity-drafts/name/${settings.type}`).then(
      value => { if (current) setSuggestion({ type: settings.type, title: value.title }); },
      () => { if (current) setNameError(true); },
    );
    return () => { current = false; };
  }, [subjectId, settings.type, draft, activity, active]);

  useEffect(() => {
    try {
      const current = sessionStorage.getItem(storageKey);
      const stored = current ?? sessionStorage.getItem(legacyKey);
      if (!stored) return;
      const last: Generation = JSON.parse(stored);
      if (!UUID.test(last.requestId)) return;
      const { requestId, ...savedSettings } = last;
      preselect.current = undefined;
      if (current) { setSettings(savedSettings); setRequestId(requestId); }
      inFlight.current = true; setBusy("Consultando borrador…");
      void getSaved(requestId).catch(handleError).finally(() => { inFlight.current = false; setBusy(""); });
    } catch { /* The server still keeps successful drafts if local storage is unavailable. */ }
  }, [getSaved, storageKey, legacyKey]);

  function resetRequest() {
    setRequestId(""); setError(""); setNotice("");
    try { sessionStorage.removeItem(storageKey); sessionStorage.removeItem(legacyKey); } catch { /* Storage is optional. */ }
  }
  function changeSettings(patch: Partial<GenerationSettings>) {
    resetRequest();
    setSettings(value => ({ ...value, ...patch }));
  }
  function selectDocument(id: string, selected: boolean) {
    const valid = settings.documentIds.filter(value => documents.some(document => document.documentId === value));
    changeSettings({ documentIds: selected ? [...valid, id] : valid.filter(item => item !== id) });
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
    if (!(settings.title ?? suggestedTitle).trim() || inFlight.current) return;
    const id = requestId || crypto.randomUUID();
    const body: Generation = { ...settings, title: settings.title?.trim(), requestId: id };
    setRequestId(id);
    try { sessionStorage.setItem(storageKey, JSON.stringify(body)); } catch { /* Storage is optional. */ }
    void run("Generando tu actividad", async () => {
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
    resetRequest(); setDraft(null); setBank(null); setActivity(null); setConfirmed(false);
    setSettings(current => ({ ...current, title: undefined }));
    setPosition(0); setReviewed({});
  }

  function sourceLabel(item: DraftSource) {
    const source = draft?.sources?.find(value => value.sourceIndex === item.fragmentIndex);
    const name = documents.find(document => document.documentId === source?.documentId)?.originalFilename;
    return [name, item.reference].filter(Boolean).join(" · ");
  }

  return <section className={styles.study} aria-label="Generación de actividades">
    <div role="status" className={(busy && busy !== "Generando tu actividad") || notice ? styles.muted : "sr-only"}>{busy === "Generando tu actividad" ? "" : busy || notice}</div>
    {error && <p ref={alert} role="alert" tabIndex={-1} className="notice error">{error}</p>}
    {activity && <div className="form-stack">
      <StudyHeading label="Actividad publicada" title={<h3 ref={heading} tabIndex={-1}>{activity.title}</h3>}>
        <p className={styles.muted}>Generada con IA</p>
      </StudyHeading>
      <div className={styles.actions}><button type="button" className={styles.primary} onClick={() => onOpen(activity)}>Resolver actividad</button>
        <button type="button" className={styles.secondary} onClick={startAgain}>Generar otra actividad</button></div>
    </div>}
    {!activity && !draft && <ActivityGenerationForm settings={settings} suggestedTitle={suggestedTitle} nameError={nameError}
      documents={documents} documentsLoaded={documentsLoaded} documentError={documentError}
      busy={!!busy} generating={busy === "Generando tu actividad"} retry={!!requestId}
      onSettings={changeSettings} onDocument={selectDocument} onSources={onSources}
      onRefresh={() => setLoadDocuments(value => value + 1)} onSubmit={generate}
      onRecover={() => void run("Consultando borrador…", () => getSaved(requestId))} />}
    {!activity && draft && bank && <form className="form-stack" method="post"
      action={`/api/bff/activity-drafts/${draft.draftId}/publish`} aria-labelledby={reviewTitle}
      onSubmit={review} aria-busy={!!busy}>
      <StudyHeading label="Borrador generado con IA" title={<h3 id={reviewTitle} ref={heading} tabIndex={-1}>{draft.title ?? draft.topic}</h3>}>
        <p>Revisa el contenido y sus referencias antes de publicar.</p>
        <p className={styles.muted}>Disponible hasta {new Date(draft.expiresAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}.</p>
      </StudyHeading>
        {draft.warnings.includes("OCR_APPLIED") && <p className="notice warning">Parte del texto proviene de páginas escaneadas. Comprueba las referencias con el original.</p>}
      {entry ? <div className={styles.workspace}>
        <section className={styles.card} aria-label={isQuiz ? "Pregunta para revisar" : "Término para revisar"}>
          <QuestionBar index={position} total={entries.length} item={isQuiz ? "Pregunta" : "Término"}
            kind={reviewed[entry.id] ? (isQuiz ? "Revisada" : "Revisado") : "Pendiente de revisión"} />
          <div className={styles.body}>
            <h4 ref={itemHeading} tabIndex={-1} className="sr-only">{isQuiz ? "Pregunta" : "Término"} {position + 1}</h4>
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
