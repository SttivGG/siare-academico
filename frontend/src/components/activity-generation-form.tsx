"use client";

import { useId, type FormEvent } from "react";
import type { ActivityType } from "../lib/activities";
import type { Document } from "./subject-documents";
import { Icon } from "./ui/icon";
import styles from "./activity-generation.module.css";

const activities = {
  QUIZ: {
    name: "Quiz", icon: "quiz", unit: "preguntas", options: [5, 10, 15], initialCount: 10,
    description: "Pon a prueba tus conocimientos mediante preguntas de selección múltiple.",
  },
  CROSSWORD: {
    name: "Crucigrama", icon: "crossword", unit: "términos", options: [4, 6, 8], initialCount: 4,
    description: "Refuerza conceptos y definiciones de manera interactiva.",
  },
} as const;

export type GenerationSettings = { documentIds: string[]; type: ActivityType; count: number; title?: string };

type Props = {
  settings: GenerationSettings;
  suggestedTitle: string;
  nameError: boolean;
  documents: Document[];
  documentsLoaded: boolean;
  documentError: string;
  busy: boolean;
  generating: boolean;
  retry: boolean;
  onSettings: (value: Partial<GenerationSettings>) => void;
  onDocument: (id: string, selected: boolean) => void;
  onSources: () => void;
  onRefresh: () => void;
  onRecover: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export function ActivityGenerationForm({ settings, suggestedTitle, nameError, documents, documentsLoaded, documentError,
  busy, generating, retry, onSettings, onDocument, onSources, onRefresh, onRecover, onSubmit }: Props) {
  const titleId = useId();
  const nameId = useId();
  const name = settings.title ?? suggestedTitle;
  const choice = activities[settings.type];
  const selected = documents.filter(document => settings.documentIds.includes(document.documentId)).length;
  const unavailable = selected !== settings.documentIds.length;

  return <div className={styles.generation}>
    <header className={styles.banner}>
      <div><h3 id={titleId}>Generar actividad</h3>
        <p>Convierte tus apuntes y lecturas en una práctica para estudiar a tu ritmo.</p></div>
      <span className={styles.bannerIcon}><Icon name="spark" /></span>
    </header>
    {generating && <div className={styles.generating} role="status">
      <span className={styles.generatingIcon}><Icon name={choice.icon} /></span>
      <div><strong>Generando tu actividad</strong><p>Estamos preparando el contenido con tus fuentes. Después podrás revisarlo.</p>
        <progress aria-label="Preparando la actividad" /></div>
    </div>}
    <form className={styles.form} aria-labelledby={titleId} aria-busy={busy} onSubmit={onSubmit}>
      <fieldset className={styles.step} disabled={busy}>
        <legend><span>1</span> Elige una actividad</legend>
        <div className={styles.types}>
          {Object.entries(activities).map(([type, item]) => <label className={styles.typeCard} data-family={type} key={type}>
            <span className={styles.typeIcon}><Icon name={item.icon} /></span>
            <input type="radio" name="type" checked={settings.type === type}
              onChange={() => onSettings({ type: type as ActivityType, count: item.initialCount })} />
            <strong>{item.name}</strong><span className={styles.typeDescription}>{item.description}</span>
          </label>)}
        </div>
      </fieldset>

      <fieldset className={styles.step} disabled={busy}>
        <legend><span>2</span> Selecciona tu material</legend>
        <div className={styles.stepTop}>
          <p>Elige documentos disponibles y autorizados para usar con IA.</p>
          <span className={styles.counter} aria-live="polite">{selected} de 5 seleccionados</span>
        </div>
        {documentError && <p className="notice error" role="alert">{documentError}</p>}
        {!documentsLoaded && <p role="status">Cargando tu material…</p>}
        {documentsLoaded && !documents.length && !documentError && <div className={styles.empty}>
          <Icon name="file" /><div><strong>Prepara tu primer documento</strong>
            <p>En Fuentes puedes añadir material, procesarlo y gestionar su autorización.</p></div>
        </div>}
        {unavailable && documentsLoaded && <p className="notice warning">Algunas fuentes ya no están disponibles. Revisa la autorización en Fuentes o elige otros documentos.</p>}
        {documents.length > 0 && <ul className={styles.documents}>
          {documents.map(document => {
            const checked = settings.documentIds.includes(document.documentId);
            const extension = document.originalFilename.split(".").at(-1)?.toUpperCase();
            return <li key={document.documentId}>
              <label className={styles.document}>
                <span className={styles.fileIcon}><Icon name="file" /></span>
                <span className={styles.fileText}><strong>{document.originalFilename}</strong>
                  <span>{extension} <span className={styles.ready}><Icon name="check" /> Disponible</span></span></span>
                <input type="checkbox" name="documentIds" checked={checked} disabled={selected >= 5 && !checked}
                  onChange={event => onDocument(document.documentId, event.target.checked)} />
              </label>
            </li>;
          })}
        </ul>}
        <div className={styles.sourceActions}>
          <button type="button" className="button secondary" onClick={onSources}>Ir a Fuentes</button>
          <button type="button" className="button subtle" onClick={onRefresh}>Actualizar documentos</button>
        </div>
      </fieldset>

      <fieldset className={styles.step} disabled={busy}>
        <legend><span>3</span> Personaliza tu actividad</legend>
        <div className={styles.preferences}>
          <div className="field">
            <label htmlFor={nameId}>Nombre de la actividad</label>
            <input id={nameId} value={name} onChange={event => onSettings({ title: event.target.value })} maxLength={160}
              required placeholder={nameError ? "Escribe un nombre" : "Consultando el nombre sugerido…"} />
            {settings.title !== undefined && suggestedTitle && <button type="button" className={styles.resetName}
              onClick={() => onSettings({ title: undefined })}>Usar nombre sugerido</button>}
          </div>
          <fieldset className={styles.quantity}>
            <legend>Cantidad de {choice.unit}</legend>
            <div className={styles.options}>
              {choice.options.map(count => <label className={styles.quantityOption} key={count}>
                <input type="radio" name="count" checked={settings.count === count}
                  onChange={() => onSettings({ count })} />
                <span>{count} <span className="sr-only">{choice.unit}</span></span>
              </label>)}
            </div>
          </fieldset>
        </div>
      </fieldset>

      <footer className={styles.footer}>
        <div className={styles.summary}>
          <strong>{name.trim() || choice.name}</strong>
          <span>{settings.count} {choice.unit} · {selected} {selected === 1 ? "documento" : "documentos"}</span>
        </div>
        <div className={styles.footerActions}>
          <button type="submit" className="button primary" disabled={busy || !selected || unavailable || !name.trim()}>
            <Icon name="spark" /> {retry ? "Reintentar generación" : `Generar ${choice.name.toLowerCase()}`}
          </button>
          {retry && <button type="button" className="button subtle" disabled={busy} onClick={onRecover}>Consultar borrador</button>}
        </div>
      </footer>
    </form>
  </div>;
}
