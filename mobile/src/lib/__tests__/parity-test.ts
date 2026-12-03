import { clueCells, crosswordAnswers, normalizeLetters } from '@/features/activities/api';
import { formatDuration, formatPercent, indicatorQuery } from '@/features/progress/api';
import type { Clue } from '@/lib/api';

describe('activities crossword helpers', () => {
  const clues: Clue[] = [
    { id: 'c1', number: 1, row: 0, column: 0, direction: 'ACROSS', length: 4, clue: 'Agua' },
    { id: 'c2', number: 2, row: 0, column: 2, direction: 'DOWN', length: 3, clue: 'Gas' },
  ];

  it('normalizes Spanish letters and strips accents/spaces', () => {
    expect(normalizeLetters(' áéíóú ñ - ')).toBe('AEIOUÑ');
  });

  it('computes clue cell coordinates and extracts complete answers only', () => {
    expect(clueCells(clues[0])).toEqual(['0:0', '0:1', '0:2', '0:3']);
    expect(clueCells(clues[1])).toEqual(['0:2', '1:2', '2:2']);

    const answers = crosswordAnswers(clues, {
      '0:0': 'A',
      '0:1': 'G',
      '0:2': 'U',
      '0:3': 'A',
      '1:2': 'N',
      // 2:2 intentionally missing -> c2 incomplete
    });
    expect(answers).toEqual({ c1: 'AGUA' });
  });
});

describe('progress helpers', () => {
  it('validates indicator date ranges up to 31 days', () => {
    expect(indicatorQuery({ start: '2026-11-01', end: '2026-11-10' })).toContain('from=2026-11-01');
    expect(indicatorQuery({ start: '2026-11-15', end: '2026-11-10' })).toBeNull();
    expect(indicatorQuery({ start: '2026-01-01', end: '2026-03-01' })).toBeNull();
  });

  it('formats durations and percentages deterministically', () => {
    expect(formatDuration(0)).toBe('0 s');
    expect(formatDuration(65_000)).toBe('1 min 5 s');
    expect(formatDuration(3_661_000)).toBe('1 h 1 min 1 s');
    expect(formatPercent(0.85)).toBe('85%');
    expect(formatPercent(0.875)).toBe('87.5%');
  });
});
