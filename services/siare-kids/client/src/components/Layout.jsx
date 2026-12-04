import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import { Chispa } from './Chispa.jsx';
import { Confetti } from './Widgets.jsx';
import { usePlayer } from '../store/player.js';
import { streakFor, totalStars, XP_LEVEL } from '../data/progress.js';

const nav = [['/','Inicio','home'],['/mapa','Mapa','map'],['/guia','Guía','book'],['/misiones','Misiones','target'],['/vestuario','Vestuario','shirt'],['/perfil','Perfil','user']];

export function Layout() {
  const progress = usePlayer((state) => state.progress);
  const auth = usePlayer((state) => state.auth);
  const day = usePlayer((state) => state.day);
  const sync = usePlayer((state) => state.sync);
  const notice = usePlayer((state) => state.notice);
  const notify = usePlayer((state) => state.notify);
  const perform = usePlayer((state) => state.perform);
  const celebration = usePlayer((state) => state.celebration);
  const dismiss = usePlayer((state) => state.dismissCelebration);
  const { pathname } = useLocation();
  useEffect(() => { document.documentElement.dataset.theme = progress.settings.dark ? 'dark' : 'light'; }, [progress.settings.dark]);
  useEffect(() => { window.scrollTo(0,0); }, [pathname]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => notify(''), 6000);
    return () => clearTimeout(timeout);
  }, [notice, notify]);
  useEffect(() => {
    if (!celebration) return;
    const timeout = setTimeout(dismiss, 3800);
    return () => clearTimeout(timeout);
  }, [celebration, dismiss]);
  function toggle(key) {
    try { perform('setting', { key, value:!progress.settings[key] }); }
    catch (error) { notify(error.message); }
  }
  return <div className="app-shell">
    <aside className="sidebar"><Link className="brand" to="/"><img src="/chispa.svg" alt="" width="40" height="40"/><span>TaskUp<small>AVENTURA</small></span></Link>
      <nav aria-label="Menú principal">{nav.map(([url,label,icon]) => <NavLink key={url} to={url} end={url === '/'}><Icon name={icon}/><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-footer"><Link className="library-link" to="/biblioteca"><Icon name="book" size={20}/> Biblioteca PDF</Link><Link className="side-player" to={auth ? '/perfil' : '/cuenta'}><span className="player-icon"><Icon name="user" size={19}/></span><span><b>{auth?.name ?? 'Invitado'}</b><small>{auth ? sync || 'Tu cuenta' : 'Crear cuenta'}</small></span><Icon name="chevron" size={15}/></Link></div>
    </aside>
    <div className="app-main"><header className="topbar">
      <Link className="mobile-brand" to="/"><img src="/chispa.svg" alt="" width="30" height="30"/><b>TaskUp</b></Link>
      <span className="heading-location">{nav.find(([url]) => pathname === url)?.[1] ?? (pathname.startsWith('/jugar') ? 'Actividad' : pathname === '/biblioteca' ? 'Biblioteca' : 'Cuenta')}</span>
      <div className="top-actions"><span className="score flame" title="Días en racha"><Icon name="flame" size={18} fill="currentColor"/>{streakFor(progress, day).current}</span><span className="score coin" title="Monedas"><Icon name="coin" size={19}/>{progress.coins}</span><span className="score xp" title={`${progress.xp} XP · ${totalStars(progress)} estrellas`}><Icon name="bolt" size={17} fill="currentColor"/><span>{progress.xp} XP</span></span><button className="icon-button sound-button" onClick={() => toggle('sound')} aria-label={progress.settings.sound ? 'Silenciar sonidos' : 'Activar sonidos'}><Icon name={progress.settings.sound ? 'sound' : 'mute'} size={20}/></button><button className="icon-button" onClick={() => toggle('dark')} aria-label={progress.settings.dark ? 'Activar modo claro' : 'Activar modo oscuro'}><Icon name={progress.settings.dark ? 'sun' : 'moon'} size={20}/></button></div>
    </header><main className="main"><Outlet/></main></div>
    {notice && <div className="toast" role="status"><span>{notice}</span><button className="icon-button" onClick={() => notify('')} aria-label="Cerrar aviso"><Icon name="close" size={17}/></button></div>}
    {celebration > 0 && <><Confetti/><div className="level-toast" role="status"><Chispa outfit={progress.outfit} motion="jump"/><div><strong>¡Llegaste al nivel {celebration}!</strong><p>Chispa celebra contigo.</p></div></div></>}
  </div>;
}

export function AccountOnly({ children }) {
  const auth = usePlayer((state) => state.auth);
  return auth ? children : <section className="card access-card"><Chispa mood="thinking"/><h1>Tu biblioteca PDF</h1><p>Entra con tu cuenta para guardar materiales de estudio.</p><Link className="button primary" to="/cuenta?regresar=biblioteca">Entrar o crear cuenta</Link></section>;
}
