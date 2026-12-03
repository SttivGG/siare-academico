"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { Activity } from "../lib/activities";
import { Icon } from "./ui/icon";
import styles from "./subject-notebook.module.css";

export function ActivityReadyDialog({ activity, onDecision }: {
  activity: Activity;
  onDecision: (start: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  const quiz = activity.type === "QUIZ";
  const count = quiz ? activity.content.questions.length : activity.content.clues.length;

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return createPortal(<dialog ref={dialog} className={styles.readyDialog} aria-labelledby={title} aria-describedby={description}
    onClose={event => {
      const start = event.currentTarget.returnValue === "start";
      event.currentTarget.returnValue = "";
      onDecision(start);
    }}>
    <span className={styles.readyIcon}><Icon name="check" /></span>
    <h1 id={title}>{quiz ? "¡Tu quiz está listo!" : "¡Tu crucigrama está listo!"}</h1>
    <div className={styles.readyActivity}>
      <Icon name={quiz ? "quiz" : "crossword"} />
      <div><strong>{activity.title}</strong><span>{quiz ? "Quiz" : "Crucigrama"} · {count} {quiz ? "preguntas" : "términos"}</span></div>
    </div>
    <p id={description}>Ya está disponible en Mis actividades.</p>
    <form method="dialog" className={styles.readyActions}>
      <button type="submit" className="button primary" value="start" autoFocus>Comenzar actividad <Icon name="arrow" /></button>
      <button type="submit" className="button secondary" value="notebook">Volver al cuaderno</button>
    </form>
  </dialog>, document.body);
}
