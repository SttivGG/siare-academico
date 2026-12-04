import { Link } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import { shiftDay, streakFor, XP_LEVEL } from '../data/progress.js';

export function ProgressBar({ value, max, label, color = 'purple' }) {
  const bounded = Math.max(0, Math.min(value, max));
  return <div className={`progress-bar ${color}`} role="progressbar" aria-label={label} aria-valuenow={bounded} aria-valuemin="0" aria-valuemax={max}><span style={{ width:`${100 * bounded / max}%` }}/></div>;
}

export function Stars({ count, max = 3 }) {
  return <span className="stars" aria-label={`${count} de ${max} estrellas`}>{Array.from({ length:max }, (_, index) => <span key={index} className={index < count ? 'earned' : ''}><Icon name="star" size={17} fill="currentColor"/></span>)}</span>;
}

export function Streak({ progress, day }) {
  const { current, best } = streakFor(progress, day);
  const goal = [3,7,14,30].find((milestone) => milestone > current) ?? (Math.floor(current / 30) + 1) * 30;
  const days = Array.from({ length:7 }, (_, index) => shiftDay(day, index - 6));
  const short = new Intl.DateTimeFormat('es-CO', { weekday:'short', timeZone:'UTC' });
  const long = new Intl.DateTimeFormat('es-CO', { weekday:'long', month:'long', day:'numeric', timeZone:'UTC' });
  return <section className="card streak-card">
    <div className="widget-heading"><span className="tile-icon orange"><Icon name="flame" fill="currentColor"/></span><div><h2>Racha diaria</h2><small>Récord de {best} {best === 1 ? 'día' : 'días'}</small></div></div>
    <strong className="streak-number">{current} <span>{current === 1 ? 'día seguido' : 'días seguidos'}</span></strong>
    <div className="week" aria-label="Últimos siete días">{days.map((date) => {
      const completed = Boolean(progress.days[date]);
      const value = new Date(`${date}T00:00:00Z`);
      return <div key={date} className={`${completed ? 'complete' : ''} ${date === day ? 'today' : ''}`} aria-label={`${long.format(value)}, ${completed ? 'practicado' : 'sin actividad'}`} title={long.format(value)}>
        <span>{short.format(value).slice(0,2)}</span><b>{completed ? <Icon name="check" size={14}/> : '·'}</b>
      </div>;
    })}</div>
    <p>{progress.days[day] ? '¡Día de hoy completado!' : 'Termina una actividad para marcar hoy.'}</p>
    <div className="streak-goal"><span>Siguiente meta</span><b>{current}/{goal} días</b></div><ProgressBar value={current} max={goal} label="Progreso hacia la próxima meta de racha" color="orange"/>
  </section>;
}

export function Experience({ xp }) {
  return <div className="experience"><div><span>Nivel {Math.floor(xp / XP_LEVEL) + 1}</span><b>{xp % XP_LEVEL}/{XP_LEVEL} XP</b></div><ProgressBar value={xp % XP_LEVEL} max={XP_LEVEL} label="Experiencia hasta el siguiente nivel"/></div>;
}

export function PageTitle({ title, description, icon }) {
  return <div className="page-title">{icon && <span className="tile-icon purple"><Icon name={icon}/></span>}<div><h1>{title}</h1>{description && <p>{description}</p>}</div></div>;
}

export function BackLink({ to, children }) { return <Link className="text-link back" to={to}><Icon name="arrow" size={17}/>{children}</Link>; }

export function Confetti() {
  return <div className="confetti" aria-hidden="true">{Array.from({length:28}, (_, i) => <i key={i} style={{ '--x':`${(i * 41) % 100}%`, '--d':`${(i % 7) * .05}s`, '--r':`${i * 61}deg`, '--c':['#7c5cff','#19b6c9','#ff8a3d','#ffc533','#3ecf6a','#ff5fa2'][i % 6] }}/>)}</div>;
}
