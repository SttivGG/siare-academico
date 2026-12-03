"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { useAcademic } from './academic-provider';
import { api } from '../lib/api';
import { clueCells, crosswordAnswers, normalize, type Activity, type CrosswordActivity, type Evaluation, type QuizActivity } from '../lib/activities';
import { Journey, optionLetter, QuestionBar, StepButtons, StudyHeading, StudyPrompt, StudyText } from './study-workspace';
import { EvaluationView, SourceReference } from './study-results';
import { Dialog } from './ui/dialog';
import styles from './study-workspace.module.css';

function CrosswordGrid({ activity, cells, onChange, locked, direction, setDirection, children }: { activity: CrosswordActivity; cells: Record<string, string>; onChange: (cells: Record<string, string>) => void; locked: boolean; direction: 'ACROSS' | 'DOWN'; setDirection: (direction: 'ACROSS' | 'DOWN') => void; children: ReactNode }) {
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const helpId = useId(), cluePrefix = useId();
  const [focusedCell, setFocusedCell] = useState('');
  const { rows, columns, clues } = activity.content;
  const available = new Set(activity.content.cells.map(c => `${c.row}:${c.column}`));
  const currentClue = clues.find(clue => clue.direction === direction && clueCells(clue).includes(focusedCell));
  const currentCells = new Set(currentClue ? clueCells(currentClue) : []);
  function move(row: number, column: number, dr: number, dc: number) {
    refs.current[`${row + dr}:${column + dc}`]?.focus();
  }
  return <div className={styles.workspace}>
    <section className={styles.card} aria-label="Tablero">
      <div className={styles.cardBar}><p className={styles.counter}>Tu tablero</p><span className={styles.badge}>{rows} × {columns}</span></div>
      <div className={styles.body}>
    <p className={styles.muted} id={helpId}>Escribe una letra por celda. Usa las flechas para moverte, Retroceso para borrar y Enter para cambiar de dirección. Las palabras incompletas se envían sin respuesta.</p>
    <div className={styles.crosswordScroll} role="region" aria-label="Cuadrícula del crucigrama" tabIndex={0}>
      <div className={styles.crosswordGrid} style={{ gridTemplateColumns: `repeat(${columns}, 2.75rem)` }}>
        {Array.from({ length: rows * columns }, (_, index) => {
          const row = Math.floor(index / columns), column = index % columns, key = `${row}:${column}`;
          if (!available.has(key)) return <div className={styles.block} key={key} aria-hidden="true" />;
          const number = clues.find(c => c.row === row && c.column === column)?.number;
          return <div className={styles.cell} data-crossword-cell data-active-word={currentCells.has(key) || undefined} key={key}>{number && <span aria-hidden="true">{number}</span>}
            <input ref={el => { refs.current[key] = el; }} aria-label={`Fila ${row + 1}, columna ${column + 1}${number ? `, inicio ${number}` : ''}`} aria-describedby={`${helpId}${currentClue && currentCells.has(key) ? ` ${cluePrefix}-${currentClue.id}` : ''}`} onFocus={() => setFocusedCell(key)}
              value={cells[key] ?? ''} disabled={locked} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              onChange={e => { const value = normalize(e.target.value).replace(/[^A-ZÑ]/g, '').slice(-1); onChange({ ...cells, [key]: value }); if (value) move(row, column, direction === 'DOWN' ? 1 : 0, direction === 'ACROSS' ? 1 : 0); }}
              onKeyDown={e => {
                const moves: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
                if (moves[e.key]) { e.preventDefault(); setDirection(e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 'DOWN' : 'ACROSS'); move(row, column, ...moves[e.key]); }
                if (e.key === 'Enter') { e.preventDefault(); setDirection(direction === 'ACROSS' ? 'DOWN' : 'ACROSS'); }
                if (e.key === 'Backspace') { e.preventDefault(); onChange({ ...cells, [key]: '' }); move(row, column, direction === 'DOWN' ? -1 : 0, direction === 'ACROSS' ? -1 : 0); }
              }} />
          </div>;
        })}
      </div>
    </div>
      </div>
      <div className={styles.cardFooter}><button type="button" className={styles.secondary} disabled={locked} onClick={() => setDirection(direction === 'ACROSS' ? 'DOWN' : 'ACROSS')}>Entrada: {direction === 'ACROSS' ? 'horizontal' : 'vertical'}</button></div>
    </section>
    <aside className={styles.sidebox} aria-label="Pistas del crucigrama">
    <h4>Tu recorrido</h4>
    <div className={styles.sessionMeta} role="status"><span>{Object.keys(crosswordAnswers(clues, cells)).length} de {clues.length}</span><span>términos completos</span></div>
    {(['ACROSS', 'DOWN'] as const).map(dir => <section key={dir}><h5>{dir === 'ACROSS' ? 'Horizontales' : 'Verticales'}</h5>
      <ul className={styles.clueList}>{clues.filter(c => c.direction === dir).map(clue => <li key={clue.id}>
        <button type="button" id={`${cluePrefix}-${clue.id}`} aria-current={currentClue?.id === clue.id || undefined} disabled={locked} onClick={() => { setDirection(dir); refs.current[clueCells(clue)[0]]?.focus(); }}><strong>{clue.number}.</strong> {clue.clue} <span className={styles.muted}>({clue.length} letras)</span></button>
        {clue.source && <p className={styles.muted}>{clue.source.reference}</p>}
      </li>)}</ul></section>)}
    {children}
    </aside>
  </div>;
}

function QuizPlayer({ activity, index, answers, onAnswer, onNavigate, locked, heading, children }: {
  activity: QuizActivity; index: number; answers: Record<string, string>; onAnswer: (id: string, value: string) => void;
  onNavigate: (index: number) => void; locked: boolean; heading: Ref<HTMLHeadingElement>; children: ReactNode;
}) {
  const questionId = useId();
  const { questions } = activity.content;
  const question = questions[index];
  if (!question) return <p role="status">Esta actividad no tiene preguntas disponibles.</p>;
  const pendingAfter = questions.findIndex((item, position) => position > index && !answers[item.id]);
  const skipTo = pendingAfter < 0 ? questions.findIndex((item, position) => position !== index && !answers[item.id]) : pendingAfter;
  return <div className={styles.workspace}>
    <section className={styles.card} aria-labelledby={questionId}>
      <QuestionBar index={index} total={questions.length} kind="Una sola respuesta" />
      <div className={styles.body}>
        <p className={styles.topic}>{question.topic}</p>
        <StudyPrompt value={question.prompt} id={questionId} headingRef={heading} />
        <fieldset className={styles.options} disabled={locked}>
          <legend>Selecciona una única respuesta.</legend>
          {question.options.map((option, position) => {
            const selected = answers[question.id] === option.id;
            const letter = optionLetter(position);
            return <label key={option.id} className={styles.option}>
              <span className={styles.letter} aria-hidden="true">{letter}</span>
              <span className={styles.optionText}>
                <StudyText value={option.text} option />
                {selected && <span className={styles.optionStatus} aria-hidden="true">Seleccionada</span>}
              </span>
              <input type="radio" name="answer" value={option.id} checked={selected} onChange={() => onAnswer(question.id, option.id)} />
            </label>;
          })}
        </fieldset>
        {question.source && <SourceReference source={question.source} />}
      </div>
      <StepButtons index={index} total={questions.length} onNavigate={onNavigate}>
        {!locked && !answers[question.id] && skipTo >= 0 && <button type="button" className={styles.secondary}
          onClick={() => onNavigate(skipTo)}>Saltar por ahora</button>}
      </StepButtons>
    </section>
    <Journey statuses={questions.map(item => answers[item.id] ? 'answered' : 'pending')} current={index}
      legend={['answered', 'pending']} completedLabel="respondidas" onNavigate={onNavigate}>{children}</Journey>
  </div>;
}

export function ActivityPlayer({ activity, archived }: { activity: Activity; archived: boolean }) {
  const { state, controller, recovery } = useAcademic(activity.subjectId);
  const attempt = state.attempts[activity.activityId];
  const { answers, cells, index, result, error, direction } = attempt;
  const pending = attempt.status === 'sending', locked = !!attempt.frozen;
  const [confirm, setConfirm] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const questionIndex = activity.type === 'QUIZ' ? Math.min(Math.max(0, index), activity.content.questions.length - 1) : 0;
  const remaining = activity.type === 'QUIZ'
    ? activity.content.questions.filter(question => !answers[question.id]).length
    : activity.content.clues.length - Object.keys(crosswordAnswers(activity.content.clues, cells)).length;

  async function send() {
    setConfirm(false);
    await controller.submit(activity.activityId, body => api<Evaluation>(`activities/${activity.activityId}/submissions`, 'POST', body), recovery.getSnapshot().enabled ? recovery.flush : undefined);
    requestAnimationFrame(() => resultTitle.current?.focus());
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || (archived && !locked)) return;
    if (remaining > 0 && !locked) setConfirm(true);
    else void send();
  }
  function navigate(next: number) {
    controller.attempt(activity.activityId, { index: next });
    requestAnimationFrame(() => heading.current?.focus());
  }
  const finish = <>
    <p className={styles.muted}>La calificación y las explicaciones aparecen al finalizar.</p>
    {error && <p className="notice error" role="alert">{error} Puedes reintentar con las respuestas ya registradas.</p>}
    {locked && !pending && <p className={styles.muted}>El envío está pendiente de confirmación. Las respuestas están bloqueadas.</p>}
    <button className={styles.secondary} type="submit" disabled={pending || (archived && !locked)}>
      {pending ? 'Obteniendo evaluación…' : locked ? 'Reintentar envío' : 'Finalizar y calificar'}
    </button>
  </>;
  return <div className={styles.study} data-study-player>
    {result ? <EvaluationView result={result} activity={activity} headingRef={resultTitle}>
      {!archived && <div className={styles.actions}><button className={styles.secondary} onClick={() => {
        controller.restart(activity.activityId);
        requestAnimationFrame(() => (heading.current ?? title.current)?.focus());
      }}>Nuevo intento</button></div>}
    </EvaluationView> : <>
    <StudyHeading label={activity.type === 'QUIZ' ? 'Estudiar · Quiz' : 'Estudiar · Crucigrama'}
      title={<h3 ref={title} tabIndex={-1} data-study-title>{activity.title}</h3>}>
      {activity.generatedWithAi && <p className={styles.muted}>Generada con IA</p>}
    </StudyHeading>
    <form aria-busy={pending} onSubmit={submit}>
      {activity.type === 'QUIZ'
        ? <QuizPlayer activity={activity} index={questionIndex} answers={answers} locked={locked || archived}
            heading={heading} onAnswer={(id, value) => controller.attempt(activity.activityId, { answers: { ...answers, [id]: value } })}
            onNavigate={navigate}>{finish}</QuizPlayer>
        : <CrosswordGrid activity={activity} direction={direction} cells={cells} locked={locked || archived}
            setDirection={direction => controller.attempt(activity.activityId, { direction })}
            onChange={cells => controller.attempt(activity.activityId, { cells })}>{finish}</CrosswordGrid>}
    </form></>}
    <Dialog open={confirm} title="¿Finalizar con respuestas pendientes?" onClose={() => setConfirm(false)}
      actions={<><button type="button" className={styles.secondary} autoFocus onClick={() => setConfirm(false)}>Volver a la actividad</button>
        <button type="button" className={styles.primary} onClick={() => void send()}>Finalizar y calificar</button></>}>
      <p>Respuestas pendientes: {remaining}. Cada una cuenta como cero puntos.</p>
    </Dialog>
  </div>;
}
