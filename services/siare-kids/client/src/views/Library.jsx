import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { Icon } from '../components/Icon.jsx';
import { PageTitle } from '../components/Widgets.jsx';
import { usePlayer } from '../store/player.js';

export function Library() {
  const token = usePlayer((state) => state.auth.token);
  const [materials, setMaterials] = useState([]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  useEffect(() => {
    let current = true;
    api('/materials', { token }).then((items) => { if (current) setMaterials(items); })
      .catch((failure) => { if (current) setError(failure.message); })
      .finally(() => { if (current) setLoaded(true); });
    return () => { current = false; };
  }, [token]);
  async function upload(event) {
    event.preventDefault();
    const file = fileInput.current.files[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('pdf', file);
      const item = await api('/materials', { method:'POST', token, body:form });
      setMaterials((items) => [item, ...items]);
      fileInput.current.value = '';
      await open(item._id);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function open(id) {
    setOpening(id);
    setError('');
    try { setSelected(await api(`/materials/${id}`, { token })); }
    catch (failure) { setError(failure.message); }
    finally { setOpening(null); }
  }
  return <div className="page-stack"><PageTitle title="Biblioteca PDF" description="Guarda material de clase y consulta su texto desde tu cuenta." icon="book"/>
    <section className="card library-card"><form className="form" onSubmit={upload}><label>Agregar un PDF <input ref={fileInput} type="file" accept=".pdf,application/pdf" required disabled={busy}/></label><small>Máximo 5 MB. Se extrae texto de las primeras 30 páginas.</small><button className="button primary" disabled={busy || !loaded}>{busy ? 'Leyendo PDF…' : 'Guardar material'}</button></form>
    {error && <p className="error" role="alert">{error}</p>}</section>
    <div className="library-grid"><section className="card library-card"><h2>Mis materiales</h2>{!loaded ? <p>Cargando…</p> : materials.length ? materials.map((item) => <button key={item._id} className="material-row" disabled={Boolean(opening) || busy} onClick={() => open(item._id)}><Icon name="book" size={18}/><span>{item.name}</span><small>{opening === item._id ? 'Abriendo…' : `${item.pages} pág.`}</small></button>) : <p>Agrega un PDF para empezar.</p>}</section>
    {selected && <section className="card library-card"><h2>{selected.name}</h2><div className="material-text" tabIndex={0} aria-label="Texto extraído">{selected.text}</div></section>}</div>
  </div>;
}
