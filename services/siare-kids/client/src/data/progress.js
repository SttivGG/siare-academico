import { catalog, subjects } from './content.js';

const DAY = 86_400_000;
export const XP_LEVEL = 100;
export const LEVEL_XP = [0,60,140,230];
export const SURPRISE_INTERVAL = 55_000;
export const MODES = { story:'Aventura', quiz:'Quiz', audit:'Auditoría' };
export const newProgress = () => ({ xp:0, coins:0, stars:{}, days:{}, moods:{}, claimed:{}, owned:[], outfit:{}, settings:{ dark:false, sound:true }, lastSurprise:0, attempts:0, correct:0 });
export const getSubject = (id) => subjects.find((subject) => subject.id === id);
export const totalStars = (progress) => Object.values(progress.stars).reduce((sum, stars) => sum + stars, 0);
export const subjectStars = (progress, subject) => subject.stages.reduce((sum, _, index) => sum + (progress.stars[`${subject.id}-${index + 1}`] ?? 0), 0);
export const availableLevel = (progress, subject) => {
  const next = subject.stages.findIndex((_, index) => (progress.stars[`${subject.id}-${index + 1}`] ?? 0) < 2);
  const byStars = next === -1 ? subject.stages.length : next + 1;
  const byXp = LEVEL_XP.slice(0, subject.stages.length).filter((threshold) => progress.xp >= threshold).length;
  return Math.max(byStars, byXp);
};
export const suggestedSubject = (progress) => subjects.reduce((best, subject) => subjectStars(progress, subject) < subjectStars(progress, best) ? subject : best);

export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

export function shiftDay(key, days) {
  const utc = Date.parse(`${key}T00:00:00Z`);
  return new Date(utc + days * DAY).toISOString().slice(0,10);
}

export function weekStart(key) {
  const weekday = new Date(`${key}T00:00:00Z`).getUTCDay();
  return shiftDay(key, -((weekday + 6) % 7));
}

export function streakFor(progress, today) {
  let best = 0;
  let count = 0;
  let previous;
  for (const day of Object.keys(progress.days).sort()) {
    count = previous && shiftDay(previous, 1) === day ? count + 1 : 1;
    best = Math.max(best, count);
    previous = day;
  }
  let current = 0;
  let day = progress.days[today] ? today : shiftDay(today, -1);
  while (progress.days[day]) { current++; day = shiftDay(day, -1); }
  return { current, best };
}

export function missionsFor(progress, day) {
  const start = weekStart(day);
  const weekly = Object.keys(progress.days).filter((key) => key >= start && key <= day).length;
  return [
    { id:`daily-${day}`, title:'Entrena con Chispa', text:'Termina una actividad hoy.', count:progress.days[day] ?? 0, goal:1, xp:30, coins:15, icon:'target' },
    { id:`weekly-${start}`, title:'Explora tres días', text:'Practica en tres días distintos esta semana.', count:weekly, goal:3, xp:75, coins:30, icon:'calendar' },
    { id:'stars-10', title:'Coleccionista de estrellas', text:'Consigue 10 estrellas en los mundos.', count:totalStars(progress), goal:10, xp:100, coins:60, icon:'star' }
  ].map((mission) => ({ ...mission, claimed:Boolean(progress.claimed[mission.id]), count:Math.min(mission.count, mission.goal) }));
}

export function getQuestions(subjectId, level, mode) {
  const current = getSubject(subjectId)?.stages[level - 1];
  if (!current || !Object.hasOwn(MODES, mode)) return [];
  const questions = current.questions.map((question, index) => ({ ...question, id:`${subjectId}-${level}-${index}` }));
  return mode === 'audit' ? questions.slice(-1) : questions.slice(0,-1);
}

export function reduceProgress(progress, event, now = Date.now()) {
  const { type, day, data } = event ?? {};
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))
    || shiftDay(day, 0) !== day || day < '2020-01-01' || day > new Date(now + DAY).toISOString().slice(0,10)
    || !data || typeof data !== 'object') throw new Error('La actividad tiene una fecha o un formato inválido.');
  const next = structuredClone({ ...newProgress(), ...progress });
  switch (type) {
    case 'activity': {
      const { subjectId, level, mode, answers } = data;
      const subject = getSubject(subjectId);
      if (!subject || !Number.isInteger(level) || level < 1 || level > availableLevel(next, subject)) throw new Error('Consigue más XP o completa el nivel anterior primero.');
      const questions = getQuestions(subjectId, level, mode);
      if (!questions.length || !Array.isArray(answers) || answers.length !== questions.length || !answers.every((answer) => answer === null || Number.isInteger(answer) && answer >= 0 && answer < 4)) throw new Error('Las respuestas de la actividad no son válidas.');
      const count = questions.filter((question, index) => question.answer === answers[index]).length;
      if (!answers.some((answer) => answer !== null)) throw new Error('Responde al menos una pregunta para registrar la actividad.');
      const stars = count === questions.length ? 3 : count >= 3 ? 2 : count >= 2 ? 1 : 0;
      if (mode === 'story') {
        const key = `${subjectId}-${level}`;
        next.stars[key] = Math.max(next.stars[key] ?? 0, stars);
      }
      next.days[day] = (next.days[day] ?? 0) + 1;
      next.attempts++;
      next.correct += count;
      next.xp += count * 10;
      next.coins += count * 5;
      break;
    }
    case 'surprise': {
      const { subjectId, level, questionId, answer, at } = data;
      const subject = getSubject(subjectId);
      const question = getQuestions(subjectId, level, 'quiz').find((item) => item.id === questionId);
      if (!subject || !Number.isInteger(level) || level < 1 || level > availableLevel(next, subject) || !question
        || !Number.isInteger(answer) || answer < 0 || answer >= question.options.length
        || !Number.isFinite(at) || at > now + 120_000 || at < next.lastSurprise + 50_000) throw new Error('Espera al próximo reto sorpresa.');
      next.lastSurprise = at;
      if (question.answer === answer) { next.xp += 20; next.correct++; }
      break;
    }
    case 'mood': {
      if (!['Genial','Normal','Cansado'].includes(data.value)) throw new Error('Elige cómo te sientes.');
      next.moods[day] ??= data.value;
      break;
    }
    case 'setting': {
      if (!['dark','sound'].includes(data.key) || typeof data.value !== 'boolean') throw new Error('El ajuste no es válido.');
      next.settings[data.key] = data.value;
      break;
    }
    case 'buy': {
      const item = catalog.find((entry) => entry.id === data.id);
      if (!item || next.owned.includes(item.id) || next.coins < item.price) throw new Error('No puedes comprar esta prenda.');
      next.coins -= item.price;
      next.owned.push(item.id);
      next.outfit[item.slot] = item.id;
      break;
    }
    case 'equip': {
      const item = catalog.find((entry) => entry.id === data.id);
      if (!item || !next.owned.includes(item.id)) throw new Error('Esta prenda aún no está en tu vestuario.');
      if (next.outfit[item.slot] === item.id) delete next.outfit[item.slot];
      else next.outfit[item.slot] = item.id;
      break;
    }
    case 'claim': {
      const mission = missionsFor(next, day).find((item) => item.id === data.id);
      if (!mission || mission.claimed || mission.count < mission.goal) throw new Error('Completa la misión para cobrar el premio.');
      next.claimed[mission.id] = true;
      next.xp += mission.xp;
      next.coins += mission.coins;
      break;
    }
    default: throw new Error('Tipo de actividad desconocido.');
  }
  return next;
}
