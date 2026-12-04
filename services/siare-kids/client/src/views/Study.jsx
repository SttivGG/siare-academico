import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chispa } from '../components/Chispa.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageTitle } from '../components/Widgets.jsx';
import { guide } from '../data/guide.js';
import { subjects } from '../data/content.js';
import { availableLevel, getSubject } from '../data/progress.js';
import { usePlayer } from '../store/player.js';
import './study.css';

function Stepper({ label, value, setValue, max }) {
  return <label className="study-slider"><span>{label} <b>{value}</b></span><input type="range" min="0" max={max} value={value} onChange={(event) => setValue(Number(event.target.value))}/></label>;
}

function Lab({ world }) {
  const [a,setA] = useState(2);
  const [b,setB] = useState(3);
  const [outcome,setOutcome] = useState('');
  const [words,setWords] = useState([]);
  const first = ['una pista','llegó','Chispa','encontró'];
  const wood = 2 * a + 3 * b;
  const gain = 7 * a + 10 * b;
  const valid = wood <= 12;
  const optimal = valid && gain === 41;
  if (world === 'mates') return <><p>Mueve los controles y cuenta cuántas fichas hay en total.</p><Stepper label="Cantidad de grupos" value={a} setValue={setA} max={5}/><Stepper label="Fichas por grupo" value={b} setValue={setB} max={5}/><div className="study-groups" aria-hidden="true">{Array.from({length:a}, (_, index) => <span key={index}>{'● '.repeat(b) || '—'}</span>)}</div><p className="study-outcome" aria-live="polite">{a} × {b} = <b>{a * b} fichas</b></p></>;
  if (world === 'lengua') return <><p>Ordena tres piezas para contar qué encontró Chispa.</p><div className="study-words" aria-live="polite">{words.length ? words.join(' ') : 'Tu oración aparecerá aquí.'}</div><div className="button-row">{first.map((word) => <button key={word} className="button secondary" disabled={words.includes(word) || words.length === 3} onClick={() => { setWords([...words,word]); setOutcome(''); }}>{word}</button>)}</div><div className="button-row"><button className="button primary" disabled={words.length !== 3} onClick={() => setOutcome(words.join(' ') === 'Chispa encontró una pista' ? '¡Bien! Primero dijiste quién, luego qué hizo y al final qué encontró.' : 'Prueba otra vez. Empieza por el nombre de quien encuentra la pista.')}>Comprobar</button><button className="text-link study-reset" onClick={() => {setWords([]);setOutcome('');}}>Reiniciar</button></div>{outcome && <p className="study-outcome" role="status">{outcome}</p>}</>;
  if (world === 'ciencia') return <><p>Compara dos plantas iguales durante una semana. Ambas reciben la misma agua. ¿En qué lugar debería crecer mejor?</p><div className="button-row"><button className="button secondary" onClick={() => setOutcome('☀️ Con luz adecuada, la planta puede fabricar azúcares y seguir creciendo.')}>Junto a la ventana</button><button className="button secondary" onClick={() => setOutcome('📦 Sin luz, la planta va gastando sus reservas. Con el tiempo se debilita.')}>En una caja oscura</button></div>{outcome && <p className="study-outcome" role="status">{outcome}</p>}</>;
  return <><p>Gana tantas monedas como puedas con <b>12 tablas</b> y espacio para hasta 3 biombos. Un biombo usa 2 tablas y da 7 monedas. Una mesa usa 3 tablas y da 10 monedas.</p><Stepper label="Biombos" value={a} setValue={setA} max={3}/><Stepper label="Mesas" value={b} setValue={setB} max={4}/><p className={`study-outcome ${!valid ? 'over-limit' : ''}`} aria-live="polite"><b>{wood}/12 tablas · {gain} monedas</b><br/>{optimal ? '¡Encontraste el mejor plan!' : valid ? 'Este plan cabe. Prueba otra combinación para ganar más.' : `El plan usa ${wood - 12} tablas de más. Reduce alguna cantidad.`}</p></>;
}

function Lesson({ world, level }) {
  const [show, setShow] = useState(false);
  const [choice, setChoice] = useState(null);
  const [idea, question, steps, check, options, correct, hint] = guide[world.id][level - 1];
  const progress = usePlayer((state) => state.progress);
  const unlocked = level <= availableLevel(progress, world);
  return <div className="study-layout">
    <div className="page-stack">
      <section className="card study-card study-intro"><div><p className="eyebrow">{world.name} · Nivel {level}</p><h2>{world.stages[level - 1].title}</h2><p>{idea}</p></div><Chispa outfit={progress.outfit} mood="thinking"/></section>
      <section className="card study-card"><h2>Un ejemplo con Chispa</h2><p>{question}</p><div><button className="button secondary" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Ocultar solución' : 'Ver cómo se resuelve'}</button></div>{show && <p className="study-outcome">{steps}</p>}</section>
      <section className="card study-card"><h2>Ahora inténtalo tú</h2><p>{check}</p><div className="answers">{options.map((option, index) => <button key={option} aria-pressed={choice === index} className={`answer ${choice === index ? index === correct ? 'right' : 'wrong' : ''}`} onClick={() => setChoice(index)}>{option}</button>)}</div>{choice !== null && <p role="status" className="study-outcome"><b>{choice === correct ? '¡Lo lograste!' : 'Pista de Chispa'}</b> {hint}</p>}
        <div>{unlocked ? <Link to={`/jugar/${world.id}/${level}`} className="button primary">Practicar en el juego <Icon name="arrow" size={17}/></Link> : <Link className="text-link" to={`/mapa?materia=${world.id}`}>Ver cómo desbloquear el nivel</Link>}</div>
      </section>
    </div>
    <aside className="card study-card study-lab"><span className={`tile-icon ${world.color}`}><Icon name={world.icon}/></span><h2>{({mates:'Laboratorio de fichas',lengua:'Arma una oración',ciencia:'Predice el resultado',optima:'Taller de producción'})[world.id]}</h2><Lab world={world.id}/></aside>
  </div>;
}

export function Study() {
  const [params,setParams] = useSearchParams();
  const world = getSubject(params.get('materia')) ?? subjects[0];
  const requested = Number(params.get('nivel'));
  const level = Number.isInteger(requested) && requested >= 1 && requested <= world.stages.length ? requested : 1;
  return <div className="page-stack"><PageTitle title="Guía de estudio" description="Explora una idea, prueba un ejemplo y practica a tu ritmo." icon="book"/>
    <div className="subject-tabs" aria-label="Materias de la guía">{subjects.map((subject) => <button key={subject.id} className={`tab ${subject.color} ${subject.id === world.id ? 'selected' : ''}`} aria-pressed={subject.id === world.id} onClick={() => setParams({ materia:subject.id, nivel:'1' })}><Icon name={subject.icon} size={18}/>{subject.name}</button>)}</div>
    <div className="tabs" aria-label="Temas de la guía">{world.stages.map((stage,index) => <button key={stage.title} className={`tab ${index + 1 === level ? 'selected' : ''}`} aria-pressed={index + 1 === level} onClick={() => setParams({ materia:world.id, nivel:String(index+1) })}>{stage.title}</button>)}</div>
    <Lesson key={`${world.id}-${level}`} world={world} level={level}/>
  </div>;
}
