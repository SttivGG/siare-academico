import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon.jsx';
import { PageTitle, ProgressBar } from '../components/Widgets.jsx';
import { playSound } from '../components/Sound.js';
import { missionsFor } from '../data/progress.js';
import { usePlayer } from '../store/player.js';

export function Missions() {
  const { progress, day, perform, notify } = usePlayer();
  function claim(id) {
    try { perform('claim', { id }); playSound('win', progress.settings.sound); notify('¡Premio cobrado!'); }
    catch (error) { notify(error.message); }
  }
  return <div className="page-stack"><PageTitle title="Misiones" description="Completa tus retos y cobra XP y monedas." icon="target"/>
    <div className="list-grid">{missionsFor(progress, day).map((mission, index) => <section key={mission.id} className="card mission-item">
      <div className="widget-heading"><span className={`tile-icon ${['aqua','purple','orange'][index]}`}><Icon name={mission.icon}/></span><div><small>{['Diaria','Semanal','Logro'][index]}</small><h2>{mission.title}</h2></div></div><p>{mission.text}</p>
      <ProgressBar value={mission.count} max={mission.goal} label={mission.title}/><div className="mission-rewards"><b>{mission.count}/{mission.goal}</b><span>+{mission.xp} XP · +{mission.coins} monedas</span></div>
      {mission.claimed ? <span className="reward-claimed"><Icon name="check" size={18}/> Premio cobrado</span> : mission.count >= mission.goal ? <button className="button primary" onClick={() => claim(mission.id)}>Cobrar premio</button> : <Link className="button secondary" to="/mapa">Jugar</Link>}
    </section>)}</div>
  </div>;
}
