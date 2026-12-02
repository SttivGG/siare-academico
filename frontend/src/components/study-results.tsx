import { useState, type ReactNode, type Ref } from 'react';
import type { Activity, Evaluation, Source } from '../lib/activities';
import { optionLetter, StudyHeading, StudyText } from './study-workspace';
import styles from './study-workspace.module.css';

export function SourceReference({ source }: { source: Source }) {
  return <p className={styles.reference}>
    <strong>Referencia documental</strong><br />
    {source.reference}{source.fragmentIndex != null && ` · fragmento ${source.fragmentIndex}`}
  </p>;
}

function duration(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours > 0 && `${hours} h`, (hours > 0 || minutes > 0) && `${minutes} min`, `${seconds % 60} s`].filter(Boolean).join(' ');
}

const statuses = {
  correct: { symbol: '✓', label: 'Correcta' },
  incorrect: { symbol: '×', label: 'Incorrecta' },
  pending: { symbol: '–', label: 'Sin responder' },
};
const percentageFormat = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

export function EvaluationView({ result, activity, headingRef, children }: {
  result: Evaluation; activity?: Activity | null; headingRef?: Ref<HTMLHeadingElement>; children?: ReactNode;
}) {
  const [onlyErrors, setOnlyErrors] = useState(false);
  const questions = activity?.type === 'QUIZ' ? activity.content.questions : [];
  const clues = activity?.type === 'CROSSWORD' ? activity.content.clues : [];
  const topics = new Map<string, { correct: number; total: number }>();
  const entries = result.items.map((item, index) => {
    const question = questions.find(question => question.id === item.id);
    const clue = clues.find(clue => clue.id === item.id);
    const topic = question?.topic ?? clue?.topic;
    if (topic) {
      const group = topics.get(topic) ?? { correct: 0, total: 0 };
      group.total++;
      if (item.correct) group.correct++;
      topics.set(topic, group);
    }
    return { item, index, question, clue, topic, status: item.correct ? 'correct' : item.submitted == null || item.submitted === '' ? 'pending' : 'incorrect' } as const;
  });
  const wrong = entries.filter(entry => entry.status === 'incorrect').length;
  const pending = entries.filter(entry => entry.status === 'pending').length;
  const visible = entries.filter(entry => !onlyErrors || entry.status !== 'correct');
  const date = Number.isFinite(Date.parse(result.occurredAt))
    ? new Date(result.occurredAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })
    : 'Fecha no disponible';

  return <section aria-label="Evaluación de Spring" className={styles.study}>
    <StudyHeading label="Actividad completada" title={<h3 ref={headingRef} tabIndex={-1} data-study-title>Así te fue</h3>}>
      {activity && <p className={styles.muted}>{activity.title}</p>}
    </StudyHeading>
    <div className={styles.resultsTop}>
      <div className={styles.scoreBig} role="status">
        <strong>{percentageFormat.format(result.percentage)}%</strong>
        <span>{result.points} de {result.total} correctas</span>
      </div>
      <div className={styles.resultIntro}>
        <p>{result.feedback}</p>
        <dl className={styles.stats}>
          <div><dt>Correctas</dt><dd>{result.points}</dd></div>
          <div><dt>Incorrectas</dt><dd>{wrong}</dd></div>
          <div><dt>Sin responder</dt><dd>{pending}</dd></div>
          {typeof result.durationMs === 'number' && Number.isFinite(result.durationMs) && result.durationMs >= 0 &&
            <div><dt>Duración</dt><dd>{duration(result.durationMs)}</dd></div>}
        </dl>
        <p className={`${styles.muted} ${styles.receipt}`}>
          <span className="identity-id">Intento: {result.attemptId}</span><span>{date}</span>
        </p>
        {children}
      </div>
    </div>
    <div className={topics.size ? styles.workspace : undefined}>
      <section className={styles.review}>
        <div className={styles.reviewHead}>
          <h4>Revisa tus respuestas</h4>
          <label className={styles.filter}><input type="checkbox" checked={onlyErrors} onChange={event => setOnlyErrors(event.target.checked)} />
            Solo errores y pendientes
          </label>
        </div>
        <p className="sr-only" role="status">{visible.length} respuestas para revisar</p>
        <div className={styles.reviewList}>
          {visible.map(({ item, index, question, clue, topic, status }) => {
            const source = question?.source ?? clue?.source;
            const submittedIndex = question?.options.findIndex(option => option.id === item.submitted) ?? -1;
            const expectedIndex = question?.options.findIndex(option => option.id === item.expected) ?? -1;
            return <details className={styles.reviewItem} key={item.id}>
              <summary>
                <span aria-hidden="true" className={styles.reviewIcon} data-state={status}>{statuses[status].symbol}</span>
                <span className={styles.reviewTitle}>{index + 1}. {question ? question.prompt.split(/\r?\n/)[0] : clue?.clue ?? item.id}
                  <small>{[statuses[status].label, topic].filter(Boolean).join(' · ')}</small>
                </span>
              </summary>
              <div className={styles.reviewBody}>
                {question && question.prompt.includes('\n') && <StudyText value={question.prompt} />}
                {status === 'incorrect' && <strong>Vamos a revisar esa respuesta</strong>}
                <div className={styles.reviewAnswer} data-state={status}>
                  <small>Tu respuesta{submittedIndex >= 0 && ` · ${optionLetter(submittedIndex)}`}</small>
                  <StudyText value={question?.options[submittedIndex]?.text ?? (item.submitted || 'Sin respuesta registrada')} option />
                </div>
                <div className={styles.reviewAnswer} data-state="correct">
                  <small>Respuesta esperada{expectedIndex >= 0 && ` · ${optionLetter(expectedIndex)}`}</small>
                  <StudyText value={question?.options[expectedIndex]?.text ?? item.expected} option />
                </div>
                {item.rationale && <div><strong>Explicación</strong><br /><StudyText value={item.rationale} /></div>}
                {item.feedback && <p className={styles.muted}>{item.feedback}</p>}
                {source && <SourceReference source={source} />}
              </div>
            </details>;
          })}
          {visible.length === 0 && <p className={styles.reference} role="status">
            {onlyErrors ? 'No tienes errores ni preguntas pendientes en esta actividad.' : 'Este intento no tiene respuestas para revisar.'}
          </p>}
        </div>
      </section>
      {topics.size > 0 && <aside className={styles.sidebox} aria-label="Resultado por tema">
        <h4>Resultado por tema</h4>
        <ul className={styles.topicResults}>
          {Array.from(topics, ([topic, group]) => <li key={topic}>
            <span>{topic}</span><strong>{group.correct}/{group.total}</strong>
            <progress className={styles.progress} aria-label={topic} value={group.correct} max={group.total} />
          </li>)}
        </ul>
        {wrong + pending > 0 && <p className={styles.muted}>Conceptos por reforzar: {Array.from(topics)
          .filter(([, group]) => group.correct < group.total).map(([topic]) => topic).join(', ')}</p>}
      </aside>}
    </div>
  </section>;
}
