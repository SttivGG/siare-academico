import { Link, useSearchParams } from 'react-router-dom';
import { TrailArt, trailPoints } from '../components/TrailArt.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageTitle, ProgressBar, Stars } from '../components/Widgets.jsx';
import { subjects } from '../data/content.js';
import { availableLevel, getSubject, LEVEL_XP, MODES } from '../data/progress.js';
import { usePlayer } from '../store/player.js';

export function Worlds() {
  const [params, setParams] = useSearchParams();
  const subject = getSubject(params.get('materia')) ?? subjects[0];
  const mode = Object.hasOwn(MODES, params.get('modo')) ? params.get('modo') : 'story';
  const progress = usePlayer((state) => state.progress);
  const unlocked = availableLevel(progress, subject);
  return <div className="page-stack">
    <PageTitle title={mode === 'story' ? 'Mapa de aventuras' : MODES[mode]} description="Abre etapas con XP o con dos estrellas en el nivel anterior." icon="map"/>
    <div className="tabs" aria-label="Modo de juego">{Object.entries(MODES).map(([id, label]) => <button key={id} type="button" className={`tab ${id === mode ? 'selected' : ''}`} aria-pressed={id === mode} onClick={() => setParams({ materia:subject.id, modo:id })}>{label}</button>)}</div>
    <div className="subject-tabs" aria-label="Materias">{subjects.map((world) => <button type="button" key={world.id} className={`tab ${world.color} ${world.id === subject.id ? 'selected' : ''}`} aria-pressed={world.id === subject.id} onClick={() => setParams({ materia:world.id, modo:mode })}><Icon name={world.icon} size={18}/>{world.name}</button>)}</div>
    <section className="trail" aria-label={`Ruta de ${subject.place}`}><TrailArt world={subject.id} count={subject.stages.length}/><div className="map-heading"><div className={`tile-icon ${subject.color}`}><Icon name={subject.icon}/></div><h2>{subject.place}</h2></div>
      <div className="trail-nodes">
        {subject.stages.map((stage, index) => {
          const level = index + 1;
          const stars = progress.stars[`${subject.id}-${level}`] ?? 0;
          const [x,y] = trailPoints(subject.stages.length)[index];
          const style = { '--node-x':`${x / 9.6}%`, '--node-y':`${y / 4.1}%` };
          const locked = level > unlocked;
          const card = <><Stars count={stars}/><span className="trail-medal">{locked ? <Icon name="lock" size={19}/> : level}</span><b>{locked ? `${LEVEL_XP[index]} XP` : stage.title}</b></>;
          const classes = `trail-node ${locked ? 'locked' : level === unlocked ? 'current' : ''} ${stars >= 2 ? 'cleared' : ''}`;
          return locked ? <div className={classes} style={style} key={stage.title} aria-label={`${stage.title}, requiere ${LEVEL_XP[index]} XP`}>{card}</div> : <Link className={classes} style={style} key={stage.title} aria-label={`Nivel ${level}, ${stage.title}, ${stars} estrellas`} to={`/jugar/${subject.id}/${level}?modo=${mode}`}>{card}</Link>;
        })}
      </div>
    </section>
    {unlocked < subject.stages.length && <section className="card trail-goal"><span className="tile-icon purple"><Icon name="bolt"/></span><div><h2>{subject.stages[unlocked].title}</h2><p>Te faltan <b>{LEVEL_XP[unlocked] - progress.xp} XP</b> por esta ruta.</p><ProgressBar value={progress.xp} max={LEVEL_XP[unlocked]} label="XP para abrir el próximo nivel"/></div><Link className="button secondary" to={`/jugar/${subject.id}/${unlocked}?modo=${mode}`}>Practicar</Link></section>}
  </div>;
}
