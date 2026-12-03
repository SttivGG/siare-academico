import type { Activity, PublicSource } from './activities.ts';

function sourceView(source: PublicSource | null | undefined): PublicSource | null {
  if (!source) return null;
  const { reference, fragmentIndex, documentId } = source;
  return { reference, fragmentIndex, documentId };
}

/** Keep the BFF response suitable for the player even if the upstream adds private fields. */
export function playerView(view: Activity): Activity {
  const { activityId, subjectId, documentId, title, createdAt, status, generatedWithAi } = view;
  const detail = { activityId, subjectId, documentId, title, createdAt, status, generatedWithAi };
  if (view.type === 'QUIZ') {
    const questions = view.content.questions.map(({ id, prompt, options, topic, source }) => ({
      id, prompt, topic, options: options.map(({ id, text }) => ({ id, text })), source: sourceView(source),
    }));
    return { ...detail, type: 'QUIZ', content: { questions } };
  }
  if (view.type !== 'CROSSWORD') throw new Error('Tipo de actividad no disponible.');
  const { rows, columns } = view.content;
  const cells = view.content.cells.map(({ row, column }) => ({ row, column }));
  const clues = view.content.clues.map(({ id, number, row, column, direction, length, clue, topic, source }) => ({
    id, number, row, column, direction, length, clue, topic, source: sourceView(source),
  }));
  return { ...detail, type: 'CROSSWORD', content: { rows, columns, cells, clues } };
}
