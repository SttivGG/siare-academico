import { useId, type ReactNode, type Ref } from 'react';
import styles from './study-workspace.module.css';

const labels = {
  pending: 'Pendiente',
  answered: 'Respondida',
  correct: 'Correcta',
  incorrect: 'Incorrecta',
  reviewed: 'Revisada',
};
const symbols = { pending: '·', answered: '✓', correct: '✓', incorrect: '×', reviewed: '✓' };
export type StudyStatus = keyof typeof labels;

export const optionLetter = (index: number) => String.fromCharCode(65 + index);
export const questionNumber = (index: number) => String(index + 1).padStart(2, '0');

export function StudyHeading({ label, title, children }: { label: string; title: ReactNode; children?: ReactNode }) {
  return <header className={styles.heading}>
    <p className={styles.eyebrow}>{label}</p>
    {title}
    {children}
  </header>;
}

export function QuestionBar({ index, total, kind, item = 'Pregunta' }: {
  index: number; total: number; kind: string; item?: string;
}) {
  return <div className={styles.cardBar}>
    <p className={styles.counter}>{item} {questionNumber(index)} <span>/ {total}</span></p>
    <span className={styles.badge}>{kind}</span>
  </div>;
}

export function Journey({ title = 'Tu recorrido', item = 'Pregunta', statuses, current, onNavigate, completedLabel, legend, children }: {
  title?: string; statuses: StudyStatus[]; current: number; onNavigate: (index: number) => void;
  completedLabel: string; legend: StudyStatus[]; children?: ReactNode; item?: string;
}) {
  const headingId = useId();
  const completed = statuses.filter(status => status !== 'pending').length;
  return <aside className={styles.sidebox} aria-labelledby={headingId}>
    <h4 id={headingId}>{title}</h4>
    <div className={styles.sessionMeta} role="status">
      <span>{completed} de {statuses.length}</span><span>{completedLabel}</span>
    </div>
    <progress className={styles.progress} aria-label={`${item === 'Pregunta' ? 'Preguntas' : 'Términos'} ${completedLabel}`} value={completed} max={statuses.length} />
    <nav className={styles.questionGrid} aria-label={item === 'Pregunta' ? 'Ir a una pregunta' : 'Ir a un término'}>
      {statuses.map((status, index) => <button
        key={index} type="button" data-state={status} aria-current={current === index ? 'step' : undefined}
        aria-label={`${item} ${index + 1}, ${labels[status].toLowerCase()}`}
        onClick={() => onNavigate(index)}>
        {index + 1}<span aria-hidden="true">{symbols[status]}</span>
      </button>)}
    </nav>
    <ul className={styles.legend} aria-label="Estados">
      {legend.map(status => <li key={status} data-state={status}>
        <span aria-hidden="true">{symbols[status]}</span>{labels[status]}
      </li>)}
    </ul>
    {children}
  </aside>;
}

export function StepButtons({ index, total, onNavigate, disabled, children }: {
  index: number; total: number; onNavigate: (index: number) => void; disabled?: boolean; children?: ReactNode;
}) {
  return <div className={styles.cardFooter}>
    <button className={styles.quiet} type="button" disabled={disabled || index === 0}
      onClick={() => onNavigate(index - 1)}><span aria-hidden="true">← </span>Anterior</button>
    <div className={styles.actions}>
      {children}
      <button className={styles.primary} type="button" disabled={disabled || index === total - 1}
        onClick={() => onNavigate(index + 1)}>Siguiente<span aria-hidden="true"> →</span></button>
    </div>
  </div>;
}

const codeStart = /^\s*(?:db\.\w|SELECT\b.+|WITH\s+\w+\s+AS\b|INSERT\s+INTO\b|UPDATE\s+[\w.]+\s+SET\b|DELETE\s+FROM\b|CREATE\s+TABLE\b|ALTER\s+TABLE\b|(?:const|let|def|function|class)\s+\w+\s*(?:[=({:]|\bextends\b)|[\[{]\s*(?:["$]|$))/i;

function CodeBlock({ value, label }: { value: string; label: string }) {
  const caption = /^\s*(?:db\.|SELECT\b|WITH\b|INSERT\b|UPDATE\b|DELETE\b)/i.test(value) ? 'Consulta para analizar' : label;
  return <div className={styles.codePanel}>
    <span className={styles.contextLabel}>{caption}</span>
    <pre className={styles.code} tabIndex={0} role="region" aria-label={caption}><code>{value}</code></pre>
  </div>;
}

export function StudyPrompt({ value, id, headingRef }: { value: string; id: string; headingRef?: Ref<HTMLHeadingElement> }) {
  const lines = value.split(/\r?\n/);
  const start = lines.findIndex(line => line.trimStart().startsWith('```') || codeStart.test(line));
  const heading = start < 0 ? value : lines.slice(0, start).join('\n').trim();
  return <>
    <h4 className={styles.prompt} id={id} ref={headingRef} tabIndex={-1} data-study-prompt>{heading || 'Analiza el contexto del ejercicio'}</h4>
    {start >= 0 && <StudyText value={lines.slice(start).join('\n')} />}
  </>;
}

/** The public activity holds prompt and option text. Format inline content without interpreting HTML or evidence. */
export function StudyText({ value, option = false }: { value: string; option?: boolean }) {
  const parts = value.split(/(```[^\r\n]*\r?\n[\s\S]*?```)/);
  return parts.map((part, index) => {
    if (!part.trim()) return null;
    if (index % 2) {
      const code = part.replace(/^```[^\r\n]*\r?\n|\r?\n?```$/g, '');
      return option
        ? <code className={styles.optionCode} key={index}>{code}</code>
        : <CodeBlock key={index} value={code} label="Contexto del ejercicio" />;
    }
    const lines = part.split(/\r?\n/);
    const firstCode = lines.findIndex(line => codeStart.test(line));
    if (firstCode < 0) return <span className={styles.text} key={index}>{part.trim()}</span>;
    if (option) return <code className={styles.optionCode} key={index}>{part.trim()}</code>;
    return <div className={styles.context} key={index}>
      {firstCode > 0 && <span className={styles.text}>{lines.slice(0, firstCode).join('\n').trim()}</span>}
      <CodeBlock value={lines.slice(firstCode).join('\n').trimEnd()} label="Contexto del ejercicio" />
    </div>;
  });
}
