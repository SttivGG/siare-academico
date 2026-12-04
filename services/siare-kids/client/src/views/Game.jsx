import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Chispa } from '../components/Chispa.jsx';
import { Icon } from '../components/Icon.jsx';
import { BackLink, Confetti, ProgressBar, Stars } from '../components/Widgets.jsx';
import { playSound } from '../components/Sound.js';
import { availableLevel, getQuestions, getSubject, LEVEL_XP, MODES } from '../data/progress.js';
import { usePlayer } from '../store/player.js';

const QUIZ_SECONDS = 75;

export function Game() {
  const params = useParams();
  const [query] = useSearchParams();
  const subject = getSubject(params.subject);
  const level = Number(params.level);
  const mode = Object.hasOwn(MODES, query.get('modo')) ? query.get('modo') : 'story';
  const progress = usePlayer((state) => state.progress);
  if (!subject || !Number.isInteger(level) || level < 1 || level > availableLevel(progress, subject)) return <div className="card access-card"><Icon name="lock"/><h1>Nivel no disponible</h1><p>{subject?.stages[level - 1] ? `Llega a ${LEVEL_XP[level - 1]} XP o consigue dos estrellas en el nivel anterior.` : 'Elige un nivel desde el mapa.'}</p><Link className="button primary" to="/mapa">Volver al mapa</Link></div>;
  return <Activity key={`${subject.id}-${level}-${mode}`} subject={subject} level={level} mode={mode}/>;
}

function Activity({ subject, level, mode }) {
  const { progress, perform, notify } = usePlayer();
  const [phase, setPhase] = useState('intro');
  const [answers, setAnswers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [time, setTime] = useState(QUIZ_SECONDS * 1000);
  const [deadline, setDeadline] = useState(null);
  const [recorded, setRecorded] = useState(false);
  const finishing = useRef(false);
  const next = useRef(null);
  const stage = subject.stages[level - 1];
  const questions = getQuestions(subject.id, level, mode);
  const question = questions[Math.min(answers.length, questions.length - 1)];
  const correct = selected === question.answer;
  const count = answers.filter((answer, index) => answer === questions[index].answer).length;
  const stars = count === questions.length ? 3 : count >= 3 ? 2 : count >= 2 ? 1 : 0;
  const map = `/mapa?materia=${subject.id}&modo=${mode}`;

  function start() {
    finishing.current = false;
    setAnswers([]);
    setSelected(null);
    setTime(QUIZ_SECONDS * 1000);
    setRecorded(false);
    setDeadline(mode === 'quiz' ? Date.now() + QUIZ_SECONDS * 1000 : null);
    setPhase('questions');
  }

  function finish(values, reason = 'done') {
    if (finishing.current) return;
    finishing.current = true;
    setAnswers(values);
    setDeadline(null);
    let saved = false;
    if (values.length) {
      try {
        perform('activity', { subjectId:subject.id, level, mode, answers:questions.map((_, i) => values[i] ?? null) });
        saved = true;
      } catch (error) { notify(error.message); }
    }
    setRecorded(saved);
    setPhase(reason);
    if (saved && values.some((answer, i) => answer === questions[i].answer)) playSound('win', progress.settings.sound);
  }

  useEffect(() => {
    if (phase !== 'questions' || deadline === null) return;
    const tick = () => {
      const remaining = Math.max(0, deadline - Date.now());
      setTime(remaining);
      if (!remaining) finish(answers, 'expired');
    };
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [phase, deadline, answers]);

  useEffect(() => { if (selected !== null && phase === 'questions') next.current?.focus(); }, [selected, phase]);

  function answer(index) {
    if (selected !== null || finishing.current) return;
    if (deadline !== null) {
      const remaining = Math.max(0, deadline - Date.now());
      if (!remaining) { finish(answers,'expired'); return; }
      setTime(remaining);
      setDeadline(null);
    }
    setSelected(index);
    playSound(index === question.answer ? 'correct' : 'wrong', progress.settings.sound);
  }

  function advance() {
    const values = [...answers, selected];
    if (values.length === questions.length) { finish(values); return; }
    setAnswers(values);
    setSelected(null);
    if (mode === 'quiz') setDeadline(Date.now() + time);
  }

  if (phase === 'intro') return <div className="game-container"><BackLink to={map}>Mapa</BackLink><section className={`card game-intro ${subject.color}`}>
    <Chispa outfit={progress.outfit} mood="thinking"/><div><div className="eyebrow"><Icon name={subject.icon} size={17}/> {subject.name} · {MODES[mode]}</div><h1>{stage.title}</h1><p>{stage.rule}</p><p className="intro-rules">{mode === 'quiz' ? `${questions.length} preguntas en 75 segundos. Chispa detiene el reloj mientras te explica cada respuesta.` : mode === 'audit' ? 'Lee el caso y detecta el error de Chispa.' : 'Acierta al menos tres de las cuatro preguntas para desbloquear el siguiente nivel.'}</p><button className="button primary" onClick={start}>Empezar nivel <Icon name="arrow" size={18}/></button></div>
  </section></div>;

  if (phase !== 'questions') {
    const won = recorded && count > 0;
    const nextOpen = mode === 'story' && level < subject.stages.length && availableLevel(progress, subject) > level && recorded;
    return <div className="game-container"><BackLink to={map}>Volver al mapa</BackLink><section className="card result-card">
      {won && <Confetti/>}<Chispa outfit={progress.outfit} mood={won ? 'happy' : 'thinking'} motion={won ? 'jump' : 'float'}/>
      <h1>{phase === 'expired' ? 'Se acabó el tiempo' : won ? '¡Actividad completada!' : '¡Sigue practicando!'}</h1>
      <p>Acertaste {count} de {questions.length} {questions.length === 1 ? 'pregunta' : 'preguntas'}.</p>
      {mode === 'story' && <Stars count={stars}/>}
      {recorded && <div className="result-rewards"><span className="score xp"><Icon name="bolt" size={19}/>+{count * 10} XP</span><span className="score coin"><Icon name="coin" size={19}/>+{count * 5} monedas</span></div>}
      <div className="button-row">{nextOpen && <Link className="button primary" to={`/jugar/${subject.id}/${level+1}`}>Siguiente nivel</Link>}<button className="button secondary" onClick={start}>Jugar de nuevo</button></div>
    </section></div>;
  }

  return <div className="game-container"><div className="game-top"><BackLink to={map}>Salir al mapa</BackLink><div><span className="score xp">Pregunta {answers.length + 1} de {questions.length}</span>{mode === 'quiz' && <span className="score coin"><Icon name="clock" size={18}/>{Math.ceil(time / 1000)} s</span>}</div></div>
    <ProgressBar value={answers.length + Number(selected !== null)} max={questions.length} label="Preguntas respondidas"/>
    <section className="card question-card"><div className="question-heading"><Chispa outfit={progress.outfit} mood={selected === null ? 'thinking' : correct ? 'happy' : 'sad'} motion={selected === null ? 'float' : correct ? 'jump' : 'shake'}/><div><span className="eyebrow">{stage.title}</span><h1>{question.prompt}</h1></div></div>
      <div className="answers">{question.options.map((option, index) => <button key={option} className={`answer ${selected !== null && index === question.answer ? 'right' : selected === index ? 'wrong' : ''}`} disabled={selected !== null} onClick={() => answer(index)}><b>{'ABCD'[index]}</b>{option}</button>)}</div>
      {selected !== null && <div className={`feedback ${correct ? 'right' : 'wrong'}`} role="status"><strong>{correct ? '¡Bien hecho!' : 'Pista de Chispa'}</strong><p>{question.explanation}</p><button className="button primary" ref={next} onClick={advance}>{answers.length + 1 === questions.length ? 'Ver resultado' : 'Siguiente pregunta'} <Icon name="arrow" size={17}/></button></div>}
    </section></div>;
}
