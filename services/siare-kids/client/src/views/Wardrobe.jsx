import { useState } from 'react';
import { Chispa } from '../components/Chispa.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageTitle } from '../components/Widgets.jsx';
import { playSound } from '../components/Sound.js';
import { catalog, slots } from '../data/content.js';
import { usePlayer } from '../store/player.js';

export function Wardrobe() {
  const { progress, perform, notify } = usePlayer();
  const [slot, setSlot] = useState('hat');
  const [preview, setPreview] = useState(null);
  const outfit = preview ? { ...progress.outfit, [preview.slot]:preview.id } : progress.outfit;
  function change(item, owned) {
    try {
      perform(owned ? 'equip' : 'buy', { id:item.id });
      setPreview(null);
      playSound(owned ? 'click' : 'win', progress.settings.sound);
      if (!owned) notify(`¡${item.name} está en tu vestuario!`);
    } catch (error) { notify(error.message); }
  }
  return <div className="page-stack"><PageTitle title="Vestuario de Chispa" description="Prueba accesorios y crea su próximo atuendo." icon="shirt"/>
    <div className="wardrobe-layout"><section className="wardrobe-stage card"><div className="halo"/><Chispa outfit={outfit}/><h2>{preview ? preview.name : 'Chispa'}</h2>{preview ? <button className="button secondary" onClick={() => setPreview(null)}>Quitar vista previa</button> : <span className="score coin"><Icon name="coin" size={21}/>{progress.coins} monedas</span>}</section>
      <section className="page-stack"><div className="tabs wardrobe-tabs" aria-label="Tipo de prenda">{Object.entries(slots).map(([id, label]) => <button key={id} className={`tab ${id === slot ? 'selected' : ''}`} aria-pressed={id === slot} onClick={() => { setSlot(id); setPreview(null); }}>{label}</button>)}</div>
        <div className="item-grid">{catalog.filter((item) => item.slot === slot).map((item) => {
          const owned = progress.owned.includes(item.id);
          const equipped = progress.outfit[item.slot] === item.id;
          return <article className="item-card card" key={item.id}><button className="item-preview" onClick={() => setPreview(item)} aria-label={`Probar ${item.name}`}><span aria-hidden="true">{item.icon}</span></button><h2>{item.name}</h2><p>{equipped ? 'Equipado' : owned ? 'En tu colección' : `${item.price} monedas`}</p><button className={`button ${owned ? 'secondary' : 'primary'}`} disabled={!owned && progress.coins < item.price} onClick={() => change(item, owned)}>{equipped ? 'Quitar' : owned ? 'Equipar' : 'Comprar'}</button></article>;
        })}</div>
      </section>
    </div>
  </div>;
}
