import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Chispa } from '../components/Chispa.jsx';
import { AdventureArt } from '../components/AdventureArt.jsx';
import { usePlayer } from '../store/player.js';

export function Account() {
  const [params] = useSearchParams();
  const [kind, setKind] = useState(params.get('modo') === 'login' ? 'login' : 'register');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signIn = usePlayer((state) => state.signIn);
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await signIn(kind, form.get('name'), form.get('password'));
      navigate(params.get('regresar') === 'biblioteca' ? '/biblioteca' : '/perfil', { replace:true });
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <div className="account-layout card"><div className="account-art"><AdventureArt/><Chispa/><span>Tu aventura te espera</span></div><div className="account-form">
    <div className="tabs" aria-label="Tipo de acceso"><button className={`tab ${kind === 'register' ? 'selected' : ''}`} onClick={() => {setKind('register');setError('');}} disabled={busy}>Registrarme</button><button className={`tab ${kind === 'login' ? 'selected' : ''}`} onClick={() => {setKind('login');setError('');}} disabled={busy}>Entrar</button></div>
    <div><h1>{kind === 'register' ? 'Crea tu cuenta' : '¡Qué bueno verte!'}</h1><p>{kind === 'register' ? 'Tu progreso de invitado viajará contigo.' : 'Entra para recuperar tu aventura.'}</p></div>
    <form onSubmit={submit} className="form">
      <label>Nombre de explorador<input name="name" autoComplete="username" minLength={3} maxLength={14} placeholder="De 3 a 14 caracteres" required disabled={busy}/></label>
      <label>Contraseña<input name="password" type="password" autoComplete={kind === 'register' ? 'new-password' : 'current-password'} minLength={4} maxLength={72} placeholder="Mínimo 4 caracteres" required disabled={busy}/></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? 'Conectando…' : kind === 'register' ? 'Crear cuenta' : 'Iniciar sesión'}</button>
    </form>
    <Link className="text-link" to="/">Jugar sin cuenta</Link>
  </div></div>;
}
