import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Body, Button, Divider, Eyebrow, Notice, Panel } from '@/components/ui/kit';
import { Fonts, space } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  errorMessage,
  type Activity,
  type Clue,
  type CrosswordActivity,
  type Evaluation,
  type QuizActivity,
} from '@/lib/api';
import { formatDateTime } from '@/lib/display-date';
import { newIdempotencyKey } from '@/lib/documents';

import { activitiesApi, clueCells, crosswordAnswers, normalizeLetters } from './api';
import { formatDuration } from '../progress/api';

const optionLetter = (index: number) => String.fromCharCode(65 + index);
const questionNumber = (index: number) => String(index + 1).padStart(2, '0');

export function EvaluationView({
  result,
  activity,
  onRestart,
}: {
  result: Evaluation;
  activity?: Activity | null;
  onRestart?: () => void;
}) {
  const theme = useTheme();
  const [onlyErrors, setOnlyErrors] = useState(false);

  const questions = activity?.type === 'QUIZ' ? activity.content.questions : [];
  const clues = activity?.type === 'CROSSWORD' ? activity.content.clues : [];

  const entries = result.items.map((item, index) => {
    const question = questions.find((q) => q.id === item.id);
    const clue = clues.find((c) => c.id === item.id);
    const topic = question?.topic ?? clue?.topic;
    const status = item.correct
      ? ('correct' as const)
      : item.submitted == null || item.submitted === ''
        ? ('pending' as const)
        : ('incorrect' as const);
    return { item, index, question, clue, topic, status };
  });

  const wrong = entries.filter((e) => e.status === 'incorrect').length;
  const pending = entries.filter((e) => e.status === 'pending').length;
  const visible = entries.filter((e) => !onlyErrors || e.status !== 'correct');

  return (
    <Panel>
      <Eyebrow>Actividad completada</Eyebrow>
      <Text style={[styles.title, { color: theme.text }]}>Así te fue</Text>
      {activity ? <Text style={[styles.hint, { color: theme.muted }]}>{activity.title}</Text> : null}

      <View style={[styles.scoreCard, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
        <Text style={[styles.scoreBig, { color: theme.link }]}>
          {Number.isInteger(result.percentage) ? result.percentage : result.percentage.toFixed(1)}%
        </Text>
        <Text style={[styles.scoreSub, { color: theme.text }]}>
          {result.points} de {result.total} correctas
        </Text>
      </View>

      {result.feedback ? <Notice tone="info">{result.feedback}</Notice> : null}

      <View style={styles.statsRow}>
        <Badge>{`Correctas: ${result.points}`}</Badge>
        <Badge>{`Incorrectas: ${wrong}`}</Badge>
        <Badge>{`Sin responder: ${pending}`}</Badge>
        {typeof result.durationMs === 'number' && Number.isFinite(result.durationMs) ? (
          <Badge>{`Duración: ${formatDuration(result.durationMs)}`}</Badge>
        ) : null}
      </View>

      <Text style={[styles.hint, { color: theme.muted }]}>
        Fecha: {formatDateTime(result.occurredAt)}
      </Text>

      {onRestart ? (
        <Button title="Nuevo intento" variant="secondary" onPress={onRestart} />
      ) : null}

      <Divider />

      <View style={styles.reviewHeader}>
        <Text style={[styles.subTitle, { color: theme.text }]}>Revisa tus respuestas</Text>
        <Button
          title={onlyErrors ? 'Mostrando solo errores' : 'Filtrar errores y pendientes'}
          variant={onlyErrors ? 'primary' : 'subtle'}
          onPress={() => setOnlyErrors((v) => !v)}
        />
      </View>

      {visible.map(({ item, index, question, clue, topic, status }) => {
        const source = question?.source ?? clue?.source;
        const submittedText =
          question?.options.find((o) => o.id === item.submitted)?.text ?? item.submitted;
        const expectedText =
          question?.options.find((o) => o.id === item.expected)?.text ?? item.expected;

        const borderColor =
          status === 'correct' ? theme.success : status === 'incorrect' ? theme.danger : theme.warning;

        return (
          <View
            key={item.id || index}
            style={[
              styles.reviewCard,
              { backgroundColor: theme.surfaceRaised, borderLeftColor: borderColor },
            ]}>
            <Text style={[styles.reviewStatus, { color: borderColor }]}>
              {status === 'correct' ? '✓ Correcta' : status === 'incorrect' ? '× Incorrecta' : '– Sin responder'}
              {topic ? ` · ${topic}` : ''}
            </Text>
            <Text style={[styles.reviewPrompt, { color: theme.text }]}>
              {index + 1}. {question ? question.prompt : clue?.clue ?? item.id}
            </Text>
            <Text style={[styles.meta, { color: theme.text }]}>Esperado: {expectedText}</Text>
            {submittedText ? (
              <Text style={[styles.meta, { color: theme.muted }]}>Tu respuesta: {submittedText}</Text>
            ) : null}
            {item.rationale ? (
              <Text style={[styles.hint, { color: theme.muted }]}>Justificación: {item.rationale}</Text>
            ) : null}
            {item.feedback ? (
              <Text style={[styles.hint, { color: theme.muted }]}>{item.feedback}</Text>
            ) : null}
            {source?.reference ? (
              <Text style={[styles.hint, { color: theme.link }]}>
                Referencia documental: {source.reference}
              </Text>
            ) : null}
          </View>
        );
      })}
    </Panel>
  );
}

function QuizView({
  activity,
  archived,
  busy,
  onSubmit,
}: {
  activity: QuizActivity;
  archived: boolean;
  busy: boolean;
  onSubmit: (answers: Record<string, string>) => void;
}) {
  const theme = useTheme();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const questions = activity.content.questions;
  const current = questions[index];
  if (!current) return <Body>Esta actividad no tiene preguntas disponibles.</Body>;

  const answeredCount = questions.filter((q) => !!answers[q.id]).length;
  const remaining = questions.length - answeredCount;
  const skipIndex = questions.findIndex((q, idx) => idx !== index && !answers[q.id]);

  const confirmAndSend = () => {
    if (remaining > 0) {
      Alert.alert(
        'Finalizar y calificar',
        `Faltan ${remaining} ${remaining === 1 ? 'pregunta' : 'preguntas'} por responder. ¿Quieres enviar tu intento así?`,
        [
          { text: 'Seguir respondiendo', style: 'cancel' },
          { text: 'Finalizar', style: 'destructive', onPress: () => onSubmit(answers) },
        ],
      );
    } else {
      onSubmit(answers);
    }
  };

  return (
    <View style={styles.playerSection}>
      <View style={styles.barRow}>
        <Text style={[styles.counter, { color: theme.text }]}>
          Pregunta {questionNumber(index)} / {questions.length}
        </Text>
        <Badge>Una sola respuesta</Badge>
      </View>

      {/* Recorrido rápido */}
      <View style={styles.journeyGrid}>
        {questions.map((q, idx) => {
          const isCurrent = idx === index;
          const isAnswered = !!answers[q.id];
          return (
            <Pressable
              key={q.id}
              onPress={() => setIndex(idx)}
              style={[
                styles.journeyCell,
                {
                  backgroundColor: isCurrent
                    ? theme.brand
                    : isAnswered
                      ? theme.selected
                      : theme.surfaceRaised,
                  borderColor: isCurrent ? theme.link : theme.border,
                },
              ]}>
              <Text
                style={[
                  styles.journeyText,
                  { color: isCurrent ? theme.onBrand : theme.text },
                ]}>
                {idx + 1}
                {isAnswered ? '✓' : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: theme.muted }]}>
        {answeredCount} de {questions.length} respondidas
      </Text>

      <View style={[styles.questionCard, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
        {current.topic ? <Text style={[styles.topic, { color: theme.link }]}>{current.topic}</Text> : null}
        <Text style={[styles.prompt, { color: theme.text }]}>{current.prompt}</Text>

        <View style={styles.optionsList}>
          {current.options.map((opt, optIdx) => {
            const selected = answers[current.id] === opt.id;
            return (
              <Pressable
                key={opt.id}
                disabled={archived || busy}
                onPress={() => setAnswers((prev) => ({ ...prev, [current.id]: opt.id }))}
                style={[
                  styles.optionRow,
                  {
                    backgroundColor: selected ? theme.selected : theme.surface,
                    borderColor: selected ? theme.link : theme.border,
                  },
                ]}>
                <View
                  style={[
                    styles.optionBadge,
                    { backgroundColor: selected ? theme.brand : theme.surfaceRaised },
                  ]}>
                  <Text
                    style={[
                      styles.optionBadgeText,
                      { color: selected ? theme.onBrand : theme.text },
                    ]}>
                    {optionLetter(optIdx)}
                  </Text>
                </View>
                <Text style={[styles.optionText, { color: theme.text }]}>{opt.text}</Text>
              </Pressable>
            );
          })}
        </View>

        {current.source?.reference ? (
          <Text style={[styles.hint, { color: theme.muted }]}>
            Referencia documental: {current.source.reference}
          </Text>
        ) : null}
      </View>

      <View style={styles.navButtons}>
        <Button
          title="← Anterior"
          variant="secondary"
          disabled={index === 0 || busy}
          onPress={() => setIndex((i) => Math.max(0, i - 1))}
        />
        {!answers[current.id] && skipIndex >= 0 ? (
          <Button
            title="Saltar"
            variant="subtle"
            disabled={busy}
            onPress={() => setIndex(skipIndex)}
          />
        ) : null}
        <Button
          title="Siguiente →"
          variant="secondary"
          disabled={index >= questions.length - 1 || busy}
          onPress={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
        />
      </View>

      <Button
        title="Finalizar y calificar"
        variant="primary"
        busy={busy}
        disabled={archived}
        onPress={confirmAndSend}
      />
    </View>
  );
}

function CrosswordView({
  activity,
  archived,
  busy,
  onSubmit,
}: {
  activity: CrosswordActivity;
  archived: boolean;
  busy: boolean;
  onSubmit: (answers: Record<string, string>) => void;
}) {
  const theme = useTheme();
  const { rows, columns, clues } = activity.content;
  const availableCells = new Set(activity.content.cells.map((c) => `${c.row}:${c.column}`));

  const [cells, setCells] = useState<Record<string, string>>({});
  const [selectedClue, setSelectedClue] = useState<Clue | null>(clues[0] ?? null);
  const [wordDraft, setWordDraft] = useState('');

  const selectClue = (clue: Clue) => {
    setSelectedClue(clue);
    const currentWord = clueCells(clue)
      .map((key) => cells[key] ?? '')
      .join('');
    setWordDraft(currentWord);
  };

  const applyWordDraft = (raw: string) => {
    if (!selectedClue || archived || busy) return;
    const cleaned = normalizeLetters(raw).replace(/[^A-ZÑ]/g, '').slice(0, selectedClue.length);
    setWordDraft(cleaned);
    const targetCells = clueCells(selectedClue);
    setCells((prev) => {
      const next = { ...prev };
      targetCells.forEach((cellKey, i) => {
        if (cleaned[i]) {
          next[cellKey] = cleaned[i];
        } else {
          delete next[cellKey];
        }
      });
      return next;
    });
  };

  const completedAnswers = crosswordAnswers(clues, cells);
  const completedCount = Object.keys(completedAnswers).length;
  const remaining = clues.length - completedCount;
  const activeWordKeys = new Set(selectedClue ? clueCells(selectedClue) : []);

  const confirmAndSend = () => {
    if (remaining > 0) {
      Alert.alert(
        'Finalizar y calificar',
        `Faltan ${remaining} ${remaining === 1 ? 'término' : 'términos'} por completar. Las palabras incompletas se enviarán sin respuesta.`,
        [
          { text: 'Seguir completando', style: 'cancel' },
          { text: 'Finalizar', style: 'destructive', onPress: () => onSubmit(completedAnswers) },
        ],
      );
    } else {
      onSubmit(completedAnswers);
    }
  };

  return (
    <View style={styles.playerSection}>
      <View style={styles.barRow}>
        <Text style={[styles.counter, { color: theme.text }]}>
          Tablero {rows} × {columns}
        </Text>
        <Badge>{`${completedCount} de ${clues.length} términos`}</Badge>
      </View>

      {/* Grid visual */}
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={[styles.gridContainer, { borderColor: theme.border }]}>
          {Array.from({ length: rows }, (_, r) => (
            <View key={r} style={styles.gridRow}>
              {Array.from({ length: columns }, (_, c) => {
                const key = `${r}:${c}`;
                if (!availableCells.has(key)) {
                  return (
                    <View
                      key={key}
                      style={[styles.gridBlock, { backgroundColor: theme.border }]}
                    />
                  );
                }
                const clueStart = clues.find((cl) => cl.row === r && cl.column === c);
                const isActive = activeWordKeys.has(key);
                const letter = cells[key] ?? '';
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      const match = clues.find((cl) => clueCells(cl).includes(key));
                      if (match) selectClue(match);
                    }}
                    style={[
                      styles.gridCell,
                      {
                        backgroundColor: isActive ? theme.selected : theme.surfaceRaised,
                        borderColor: isActive ? theme.link : theme.border,
                      },
                    ]}>
                    {clueStart ? (
                      <Text style={[styles.cellNumber, { color: theme.muted }]}>
                        {clueStart.number}
                      </Text>
                    ) : null}
                    <Text style={[styles.cellLetter, { color: theme.text }]}>{letter}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Editor de pista seleccionada */}
      {selectedClue ? (
        <View style={[styles.questionCard, { backgroundColor: theme.surfaceRaised, borderColor: theme.link }]}>
          <Text style={[styles.topic, { color: theme.link }]}>
            {selectedClue.number}. {selectedClue.direction === 'ACROSS' ? 'Horizontal' : 'Vertical'} ·{' '}
            {selectedClue.length} letras
          </Text>
          <Text style={[styles.prompt, { color: theme.text }]}>{selectedClue.clue}</Text>
          <TextInput
            style={[
              styles.wordInput,
              { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            value={wordDraft}
            onChangeText={applyWordDraft}
            editable={!archived && !busy}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={selectedClue.length}
            placeholder={`Escribe ${selectedClue.length} letras…`}
            placeholderTextColor={theme.muted}
          />
        </View>
      ) : null}

      {/* Lista de pistas */}
      {(['ACROSS', 'DOWN'] as const).map((dir) => (
        <View key={dir} style={styles.clueGroup}>
          <Text style={[styles.subTitle, { color: theme.text }]}>
            {dir === 'ACROSS' ? 'Horizontales' : 'Verticales'}
          </Text>
          {clues
            .filter((c) => c.direction === dir)
            .map((clue) => {
              const isSelected = selectedClue?.id === clue.id;
              const isDone = !!completedAnswers[clue.id];
              return (
                <Pressable
                  key={clue.id}
                  onPress={() => selectClue(clue)}
                  style={[
                    styles.clueRow,
                    {
                      backgroundColor: isSelected ? theme.selected : theme.surfaceRaised,
                      borderColor: isSelected ? theme.link : theme.border,
                    },
                  ]}>
                  <Text style={[styles.clueText, { color: theme.text }]}>
                    <Text style={{ fontFamily: Fonts.bold }}>{clue.number}. </Text>
                    {clue.clue}{' '}
                    <Text style={{ color: theme.muted }}>({clue.length} letras)</Text>
                    {isDone ? ' ✓' : ''}
                  </Text>
                </Pressable>
              );
            })}
        </View>
      ))}

      <Button
        title="Finalizar y calificar"
        variant="primary"
        busy={busy}
        disabled={archived}
        onPress={confirmAndSend}
      />
    </View>
  );
}

export function ActivityPlayer({
  activity,
  archived,
  onEvaluated,
  onClose,
}: {
  activity: Activity;
  archived: boolean;
  onEvaluated: (evaluation: Evaluation) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [attemptVersion, setAttemptVersion] = useState(0);
  const startedAtRef = useRef<number>(0);
  const idempotencyRef = useRef<string>(newIdempotencyKey());

  useEffect(() => {
    startedAtRef.current = Date.now();
  }, []);

  const submitAnswers = async (answers: Record<string, string>) => {
    try {
      setBusy(true);
      setError(null);
      const durationMs = Date.now() - startedAtRef.current;
      const evaluation = await activitiesApi.submit(
        activity.activityId,
        answers,
        durationMs,
        idempotencyRef.current,
      );
      setResult(evaluation);
      onEvaluated(evaluation);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <View style={{ gap: space[3] }}>
        <EvaluationView
          result={result}
          activity={activity}
          onRestart={
            archived
              ? undefined
              : () => {
                  startedAtRef.current = Date.now();
                  idempotencyRef.current = newIdempotencyKey();
                  setResult(null);
                  setAttemptVersion((v) => v + 1);
                }
          }
        />
        <Button title="Volver al catálogo" variant="subtle" onPress={onClose} />
      </View>
    );
  }

  return (
    <Panel>
      <View style={styles.barRow}>
        <Text style={[styles.title, { color: theme.text, flex: 1 }]}>{activity.title}</Text>
        <Badge>{activity.type === 'QUIZ' ? 'Quiz' : 'Crucigrama'}</Badge>
      </View>

      {error ? (
        <Notice tone="error">{error} Puedes reintentar con las respuestas ya registradas.</Notice>
      ) : null}

      {activity.type === 'QUIZ' ? (
        <QuizView
          key={`quiz-${activity.activityId}-${attemptVersion}`}
          activity={activity}
          archived={archived}
          busy={busy}
          onSubmit={(ans) => void submitAnswers(ans)}
        />
      ) : (
        <CrosswordView
          key={`cw-${activity.activityId}-${attemptVersion}`}
          activity={activity}
          archived={archived}
          busy={busy}
          onSubmit={(ans) => void submitAnswers(ans)}
        />
      )}

      <Button title="Cerrar actividad" variant="subtle" disabled={busy} onPress={onClose} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: Fonts.bold, fontSize: 19 },
  subTitle: { fontFamily: Fonts.semibold, fontSize: 16 },
  hint: { fontFamily: Fonts.regular, fontSize: 12 },
  meta: { fontFamily: Fonts.regular, fontSize: 13 },
  playerSection: { gap: space[3] },
  barRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
  counter: { fontFamily: Fonts.semibold, fontSize: 14 },
  journeyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  journeyCell: {
    minWidth: 36,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  journeyText: { fontFamily: Fonts.semibold, fontSize: 12 },
  questionCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: space[3],
    gap: space[2],
  },
  topic: { fontFamily: Fonts.mono, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  prompt: { fontFamily: Fonts.semibold, fontSize: 16, lineHeight: 22 },
  optionsList: { gap: space[2] },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderWidth: 1,
    borderRadius: 10,
    padding: space[3],
  },
  optionBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionBadgeText: { fontFamily: Fonts.bold, fontSize: 13 },
  optionText: { fontFamily: Fonts.regular, fontSize: 14, flex: 1 },
  navButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2], flexWrap: 'wrap' },
  gridContainer: { borderWidth: 1, borderRadius: 8, overflow: 'hidden', alignSelf: 'flex-start' },
  gridRow: { flexDirection: 'row' },
  gridBlock: { width: 32, height: 32 },
  gridCell: {
    width: 32,
    height: 32,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cellNumber: { position: 'absolute', top: 1, left: 2, fontSize: 8, fontFamily: Fonts.bold },
  cellLetter: { fontFamily: Fonts.bold, fontSize: 14 },
  wordInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: space[3],
    fontFamily: Fonts.mono,
    fontSize: 16,
    letterSpacing: 2,
  },
  clueGroup: { gap: space[1] },
  clueRow: { borderWidth: 1, borderRadius: 8, padding: space[2] },
  clueText: { fontFamily: Fonts.regular, fontSize: 13, lineHeight: 18 },
  scoreCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: space[4],
    alignItems: 'center',
    gap: 4,
  },
  scoreBig: { fontFamily: Fonts.bold, fontSize: 32 },
  scoreSub: { fontFamily: Fonts.semibold, fontSize: 15 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space[2],
  },
  reviewCard: {
    borderLeftWidth: 4,
    borderRadius: 8,
    padding: space[3],
    gap: 4,
  },
  reviewStatus: { fontFamily: Fonts.bold, fontSize: 12 },
  reviewPrompt: { fontFamily: Fonts.semibold, fontSize: 14 },
});
