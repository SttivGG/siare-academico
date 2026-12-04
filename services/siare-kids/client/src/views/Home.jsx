import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdventureArt } from '../components/AdventureArt.jsx';
import { Chispa } from '../components/Chispa.jsx';
import { Icon } from '../components/Icon.jsx';
import { Experience, ProgressBar, Streak } from '../components/Widgets.jsx';
import { playSound } from '../components/Sound.js';
import { facts, subjects } from '../data/content.js';
import { availableLevel, getQuestions, missionsFor, subjectStars, suggestedSubject, SURPRISE_INTERVAL } from '../data/progress.js';
import { usePlayer } from '../store/player.js';

const moods = [['😄','Genial'],['🙂','Normal'],['😴','Cansado']];
const greetings = { Genial:'¡Perfecto para una aventura!', Normal:'Empecemos con un reto corto.', Cansado:'Vamos a tu ritmo. Una pregunta a la vez.' };

function Surprise({ challenge, close }) {
  const dialog = useRef(null);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState('');
  const perform = usePlayer((state) => state.perform);
  const progress = usePlayer((state) => state.progress);
  const correct = answer === challenge.question.answer;
  useEffect(() => { dialog.current.showModal(); }, []);
  function submit(index) {
    if (answer !== null) return;
    try {
      perform('surprise', { subjectId:challenge.subject.id, level:challenge.level, questionId:challenge.question.id, answer:index, at:Date.now() });
      setAnswer(index);
      playSound(index === challenge.question.answer ? 'correct' : 'wrong', progress.settings.sound);
    } catch (failure) { setError(failure.message); }
  }
  return <dialog ref={dialog} className="surprise card" onCancel={close} aria-labelledby="surprise-title">
    <button className="icon-button dialog-close" onClick={close} aria-label="Cerrar reto"><Icon name="close"/></button>
    <Chispa outfit={progress.outfit} mood={answer === null ? 'surprised' : correct ? 'happy' : 'sad'} motion={correct ? 'jump' : 'float'}/>
    <div><div className="eyebrow"><Icon name="bolt" size={16}/> +20 XP · {challenge.subject.name}</div><h2 id="surprise-title">¡Reto sorpresa!</h2><p>{challenge.question.prompt}</p></div>
    <div className="answers">{challenge.question.options.map((option, index) => <button className={`answer ${answer !== null && index === challenge.question.answer ? 'right' : answer === index ? 'wrong' : ''}`} key={option} disabled={answer !== null} onClick={() => submit(index)}>{option}</button>)}</div>
    {error && <p role="alert" className="error">{error}</p>}
    {answer !== null && <div className="feedback" role="status"><b>{correct ? '¡Ganaste 20 XP!' : 'Chispa te da una pista'}</b><p>{challenge.question.explanation}</p><button className="button primary" onClick={close}>Continuar</button></div>}
  </dialog>;
}

export function Home() {
  const auth = usePlayer((state) => state.auth);
  const progress = usePlayer((state) => state.progress);
  const day = usePlayer((state) => state.day);
  const notify = usePlayer((state) => state.notify);
  const perform = usePlayer((state) => state.perform);
  const [fact, setFact] = useState(-1);
  const [challenge, setChallenge] = useState(null);
  const subject = suggestedSubject(progress);
  const level = availableLevel(progress, subject);
  const todayMission = missionsFor(progress, day)[0];
  useEffect(() => {
    const timer = setInterval(() => {
      const state = usePlayer.getState().progress;
      if (document.visibilityState !== 'visible' || Date.now() - state.lastSurprise < SURPRISE_INTERVAL - 1000) return;
      const world = subjects[Math.floor(Math.random() * subjects.length)];
      const stage = availableLevel(state, world);
      const questions = getQuestions(world.id, stage, 'quiz');
      setChallenge((current) => current ?? { subject:world, level:stage, question:questions[Math.floor(Math.random() * questions.length)] });
    }, SURPRISE_INTERVAL);
    return () => clearInterval(timer);
  }, []);
  function chooseMood(value) {
    try { perform('mood', { value }); playSound('click', progress.settings.sound); }
    catch (error) { notify(error.message); }
  }
  return <>
    <div className="home-heading"><div><p className="eyebrow"><Icon name="spark" size={15}/> Tu aventura de hoy</p><h1>¡Hola, {auth?.name ?? 'explorador'}!</h1></div><span className="date-label"><Icon name="calendar" size={17}/>{new Intl.DateTimeFormat('es-CO', { weekday:'long', day:'numeric', month:'long', timeZone:'UTC' }).format(new Date(`${day}T00:00:00Z`))}</span></div>
    <div className="dashboard">
      <div className="dashboard-main">
        <section className="hero"><AdventureArt/><div className="hero-copy"><span className="hero-tag"><Icon name="bolt" size={15} fill="currentColor"/> Misión sugerida</span><h2>{subject.place}</h2><p>Chispa te acompaña en tu siguiente reto de {subject.name.toLocaleLowerCase('es')}.</p><Link className="button gold-button" to={`/jugar/${subject.id}/${level}`}>Jugar nivel {level}<Icon name="arrow" size={18}/></Link></div>
          <div className="hero-character"><Chispa outfit={progress.outfit} onClick={() => setFact((index) => (index + 1) % facts.length)}/><span className="chispa-name">CHISPA</span></div>
        </section>
        <section className="card mood-card"><span className="tile-icon pink"><span aria-hidden="true">{fact >= 0 ? '💡' : '💬'}</span></span><div className="mood-copy"><h2>{fact >= 0 ? 'Chispa te cuenta' : progress.moods[day] ? 'Chispa te acompaña' : '¿Cómo estás hoy?'}</h2><p aria-live="polite">{fact >= 0 ? facts[fact] : greetings[progress.moods[day]] ?? 'Cuéntale a Chispa cómo te sientes.'}</p></div>
          {!progress.moods[day] && <div className="mood-actions">{moods.map(([emoji, label]) => <button key={label} className="mood-option" onClick={() => chooseMood(label)}><span aria-hidden="true">{emoji}</span>{label}</button>)}</div>}
        </section>
        <section className="home-section"><div className="section-head"><h2>Modos de juego</h2><Link className="text-link" to="/guia">Guía de estudio <Icon name="book" size={16}/></Link></div><div className="mode-grid">
          <Link className="mode-card card" to="/mapa"><span className="tile-icon purple"><Icon name="map"/></span><span><b>Aventura</b><small>Recorre el mapa</small></span><Icon name="chevron" size={16}/></Link>
          <Link className="mode-card card" to="/mapa?modo=quiz"><span className="tile-icon aqua"><Icon name="bolt"/></span><span><b>Quiz</b><small>Contra el reloj</small></span><Icon name="chevron" size={16}/></Link>
          <Link className="mode-card card" to="/mapa?modo=audit"><span className="tile-icon orange"><Icon name="target"/></span><span><b>Auditoría</b><small>Detecta el error</small></span><Icon name="chevron" size={16}/></Link>
        </div></section>
        <section className="home-section"><div className="section-head"><h2>Explora los mundos</h2><Link className="text-link" to="/mapa">Ver mapa <Icon name="arrow" size={16}/></Link></div><div className="subject-grid">{subjects.map((world) => <Link key={world.id} className={`subject-card card ${world.color}`} to={`/mapa?materia=${world.id}`}>
          <span className={`tile-icon ${world.color}`}><Icon name={world.icon}/></span><span><b>{world.name}</b><small>{world.place}</small></span><span className="subject-score"><Icon name="star" size={16} fill="currentColor"/>{subjectStars(progress, world)}/{world.stages.length * 3}</span></Link>)}</div></section>
      </div>
      <aside className="dashboard-side" aria-label="Tu progreso"><Streak progress={progress} day={day}/>
        <section className="card level-card"><div className="widget-heading"><span className="tile-icon purple"><Icon name="bolt" fill="currentColor"/></span><div><h2>Tu nivel</h2><small>{progress.xp} XP acumulados</small></div></div><Experience xp={progress.xp}/><Link className="text-link" to="/perfil">Ver mi perfil <Icon name="arrow" size={15}/></Link></section>
        <section className="card home-mission"><div className="widget-heading"><span className="tile-icon aqua"><Icon name="target"/></span><div><h2>Misión del día</h2><small>+{todayMission.xp} XP · +{todayMission.coins} monedas</small></div></div><p>{todayMission.text}</p><ProgressBar value={todayMission.count} max={todayMission.goal} label={todayMission.title} color="aqua"/><Link className="button secondary" to="/misiones">{todayMission.claimed ? 'Ver misiones' : todayMission.count ? 'Cobrar premio' : 'Ir a misiones'}</Link></section>
      </aside>
    </div>
    {challenge && <Surprise challenge={challenge} close={() => setChallenge(null)}/>}
  </>;
}
