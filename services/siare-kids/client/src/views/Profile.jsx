import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Chispa } from '../components/Chispa.jsx';
import { Icon } from '../components/Icon.jsx';
import { Experience, PageTitle, ProgressBar, Streak } from '../components/Widgets.jsx';
import { subjects } from '../data/content.js';
import { subjectStars, totalStars } from '../data/progress.js';
import { usePlayer } from '../store/player.js';

export function Profile() {
  const { auth, progress, day, sync, signOut } = usePlayer();
  const navigate = useNavigate();
  const [closing, setClosing] = useState(false);
  async function leave() { setClosing(true); await signOut(); navigate('/'); }
  return <div className="page-stack"><PageTitle title="Mi perfil" description="El progreso de tu aventura." icon="user"/>
    <div className="profile-grid"><section className="card profile-hero"><Chispa outfit={progress.outfit}/><div><h2>{auth?.name ?? 'Explorador invitado'}</h2><p>{auth ? sync || 'Cuenta TaskUp' : 'Guardado en este dispositivo'}</p><Experience xp={progress.xp}/><div className="result-rewards"><span className="score coin"><Icon name="coin" size={18}/>{progress.coins} monedas</span><span className="score xp"><Icon name="star" size={18}/>{totalStars(progress)} estrellas</span></div></div></section><Streak progress={progress} day={day}/></div>
    <section className="card profile-progress"><h2>Progreso por materia</h2>{subjects.map((subject) => <div key={subject.id} className="profile-subject"><span className={`tile-icon ${subject.color}`}><Icon name={subject.icon} size={20}/></span><div><b>{subject.name}</b><ProgressBar value={subjectStars(progress,subject)} max={subject.stages.length * 3} label={`Estrellas de ${subject.name}`} color={subject.color}/></div><strong>{subjectStars(progress,subject)}/{subject.stages.length * 3}</strong></div>)}</section>
    <section className="card account-summary"><div><h2>Tu cuenta</h2><p>{auth ? `${progress.attempts} actividades · ${progress.correct} aciertos` : 'Crea una cuenta para transferir lo que ya jugaste a MongoDB.'}</p></div><div className="button-row">
      <Link className="button secondary" to="/biblioteca"><Icon name="book" size={18}/> Biblioteca PDF</Link>
      {auth && sync === 'Sesión vencida' ? <Link className="button primary" to="/cuenta">Volver a entrar</Link> : auth ? <button className="button secondary" disabled={closing} onClick={leave}>{closing ? 'Guardando…' : 'Cerrar sesión'}</button> : <Link className="button primary" to="/cuenta">Crear cuenta</Link>}
    </div></section>
  </div>;
}
