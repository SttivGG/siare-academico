import test from 'node:test';
import assert from 'node:assert/strict';
import { availableLevel, getQuestions, missionsFor, newProgress, reduceProgress, streakFor } from '../../client/src/data/progress.js';
import { subjects } from '../../client/src/data/content.js';
import { applyEvents } from '../routes/progress.js';

const day = '2025-04-30';
const activity = (date = day) => ({ type:'activity', day:date, data:{ subjectId:'mates', level:1, mode:'story', answers:getQuestions('mates',1,'story').map((question) => question.answer) } });

test('avance, economía y racha usan las respuestas registradas y la fecha local', () => {
  const start = newProgress();
  assert.throws(() => reduceProgress(start, { ...activity(), data:{ ...activity().data, level:2 } }), /anterior/);
  let state = reduceProgress(start, activity());
  state = reduceProgress(state, activity());
  assert.equal(state.coins, 40);
  assert.equal(availableLevel(state, subjects[0]), 2);
  assert.deepEqual(streakFor(state, day), { current:1, best:1 });
  state = reduceProgress(state, activity('2025-05-01'));
  assert.deepEqual(streakFor(state, '2025-05-01'), { current:2, best:2 });
  assert.deepEqual(streakFor(state, '2025-05-03'), { current:0, best:2 });
  assert.equal(missionsFor(state, day)[0].count, 1);
  state = reduceProgress(state, { type:'buy', day, data:{ id:'cap' } });
  assert.equal(state.outfit.hat, 'cap');
  assert.equal(reduceProgress(state, { type:'equip', day, data:{id:'cap'} }).outfit.hat, undefined);
});

test('los eventos repetidos no duplican XP y un premio solo se reclama una vez', () => {
  const first = { id:'event-id-0001', ...activity() };
  const claim = { id:'event-id-0002', type:'claim', day, data:{ id:`daily-${day}` } };
  const result = applyEvents(newProgress(), [], [first, first, claim, { ...claim, id:'event-id-0003' }], 100);
  assert.equal(result.progress.xp, 70);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.progress.attempts, 1);
});

test('el reto sorpresa entrega 20 XP y exige una pausa entre participaciones', () => {
  const question = getQuestions('mates', 1, 'quiz')[0];
  const data = { subjectId:'mates', level:1, questionId:question.id, answer:question.answer, at:Date.now() };
  const event = { type:'surprise', day, data };
  const state = reduceProgress(newProgress(), event);
  assert.equal(state.xp, 20);
  assert.throws(() => reduceProgress(state, event), /próximo/);
});

test('el XP total abre niveles de las materias aunque todavía no tengan estrellas', () => {
  const initial = newProgress();
  assert.equal(availableLevel({ ...initial, xp:59 }, subjects[0]), 1);
  assert.equal(availableLevel({ ...initial, xp:60 }, subjects[0]), 2);
  assert.equal(availableLevel({ ...initial, xp:140 }, subjects[3]), 3);
  assert.equal(availableLevel({ ...initial, xp:230 }, subjects[3]), 4);
  const unlocked = { ...initial, xp:60 };
  const event = { ...activity(), data:{ subjectId:'mates', level:2, mode:'story', answers:getQuestions('mates',2,'story').map((question) => question.answer) } };
  assert.equal(reduceProgress(unlocked, event).stars['mates-2'], 3);
});
