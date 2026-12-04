import { create } from 'zustand';
import { io } from 'socket.io-client';
import { api } from '../api/client.js';
import { dateKey, newProgress, reduceProgress, XP_LEVEL } from '../data/progress.js';

const prefix = 'taskup.v1.';
const read = (key) => {
  try { return JSON.parse(localStorage.getItem(prefix + key)); }
  catch { return null; }
};
const write = (key, value) => {
  try { localStorage.setItem(prefix + key, JSON.stringify(value)); return true; }
  catch { return false; }
};
const getGuest = () => read('guest') ?? { progress:newProgress(), events:[] };
const cacheKey = (id) => `player.${id}`;
const replay = (base, pending) => pending.reduce((current, event) => {
  try { return reduceProgress(current, event); }
  catch { return current; }
}, base);
const auth = read('auth');
const cache = auth && read(cacheKey(auth.id));
const guest = getGuest();
let socket;
let timer;
let inFlight;

export const usePlayer = create((set, get) => ({
  auth, base:cache?.base ?? newProgress(), revision:cache?.revision ?? -1,
  pending:cache?.pending ?? [], progress:auth ? replay(cache?.base ?? newProgress(), cache?.pending ?? []) : guest.progress,
  notice:'', celebration:0, sync:'', day:dateKey(),
  notify: (notice) => set({ notice }),
  setDay: (day) => set({ day }),
  dismissCelebration: () => set({ celebration:0 }),

  perform(type, data) {
    const state = get();
    const id = globalThis.crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2,'0')).join('');
    const event = { id, type, day:dateKey(), data };
    const next = reduceProgress(state.progress, event);
    const oldLevel = Math.floor(state.progress.xp / XP_LEVEL);
    const nextLevel = Math.floor(next.xp / XP_LEVEL);
    const celebration = nextLevel > oldLevel ? nextLevel + 1 : state.celebration;
    if (state.auth) {
      set({ progress:next, pending:[...state.pending, event], celebration, sync:'Guardando…' });
      saveCache();
      schedule();
    } else {
      const { events } = getGuest();
      if (events.length >= 5000) throw new Error('Crea una cuenta para conservar y seguir ampliando tu progreso.');
      if (!write('guest', { progress:next, events:[...events, event] })) throw new Error('No hay espacio para guardar la aventura en este navegador.');
      set({ progress:next, celebration });
    }
    return next;
  },

  async signIn(kind, name, password) {
    const guestEvents = kind === 'register' ? getGuest().events : undefined;
    const data = await api(`/auth/${kind}`, { method:'POST', body:{ name, password, guestEvents } });
    const nextAuth = { id:data.id, name:data.name, token:data.token };
    const saved = read(cacheKey(data.id));
    const pending = saved?.pending ?? [];
    write('auth', nextAuth);
    if (kind === 'register') write('guest', { progress:newProgress(), events:[] });
    set({ auth:nextAuth, base:data.progress, revision:data.revision, pending, progress:replay(data.progress, pending), sync:'Guardado', celebration:0 });
    saveCache();
    connect();
    if (pending.length) schedule();
  },

  async signOut() {
    if (inFlight) await inFlight;
    if (get().pending.length) await flush();
    clearTimeout(timer);
    socket?.disconnect();
    write('auth', null);
    set({ auth:null, base:newProgress(), pending:[], revision:-1, progress:getGuest().progress, celebration:0, sync:'' });
  }
}));

function saveCache() {
  const { auth, base, revision, pending } = usePlayer.getState();
  if (auth && !write(cacheKey(auth.id), { base, revision, pending })) usePlayer.setState({ notice:'El navegador no pudo guardar una copia local de tus cambios.' });
}

function receive(data, token) {
  const state = usePlayer.getState();
  if (state.auth?.token !== token) return;
  const settled = new Set([...(data.accepted ?? []), ...(data.rejected ?? []).map((event) => event.id)]);
  const pending = state.pending.filter((event) => !settled.has(event.id));
  const fresh = data.revision >= state.revision;
  const base = fresh ? data.progress : state.base;
  usePlayer.setState({ base, pending, revision:fresh ? data.revision : state.revision, progress:replay(base, pending), sync:pending.length ? 'Guardando…' : 'Guardado' });
  if (data.rejected?.length) usePlayer.getState().notify(data.rejected[0].error);
  saveCache();
}

function connect() {
  socket?.disconnect();
  const { auth } = usePlayer.getState();
  if (!auth) return;
  socket = io({ auth:{ token:auth.token } });
  socket.on('progress:updated', (data) => receive(data, auth.token));
  socket.on('connect', () => refresh(auth.token));
}

async function refresh(token) {
  try {
    if (usePlayer.getState().pending.length) await flush();
    receive(await api('/progress', { token }), token);
  } catch (error) {
    if (usePlayer.getState().auth?.token === token) usePlayer.setState({ sync:error.status === 401 ? 'Sesión vencida' : 'Sin conexión' });
  }
}

function schedule(delay = 1500) {
  clearTimeout(timer);
  timer = setTimeout(() => flush(), delay);
}

function flush(keepalive = false) {
  if (inFlight) return inFlight;
  const { auth, pending } = usePlayer.getState();
  if (!auth || !pending.length) return Promise.resolve();
  inFlight = api('/progress/events', { token:auth.token, method:'POST', body:{ events:pending.slice(0,100) }, keepalive })
    .then((data) => {
      receive(data, auth.token);
      if (usePlayer.getState().pending.length) schedule();
    })
    .catch((error) => {
      if (usePlayer.getState().auth?.token !== auth.token) return;
      usePlayer.setState({ sync:error.status === 401 ? 'Sesión vencida' : 'Pendiente de conexión' });
      if (error.status !== 401) schedule(5000);
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

export function startPlayer() {
  const updateDay = () => {
    const day = dateKey();
    if (usePlayer.getState().day !== day) usePlayer.getState().setDay(day);
  };
  const online = () => { updateDay(); flush(); };
  const hide = () => { if (document.visibilityState === 'hidden') flush(true); else updateDay(); };
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', hide);
  const clock = setInterval(updateDay, 30000);
  if (auth) { connect(); refresh(auth.token); }
  return () => { clearInterval(clock); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', hide); socket?.disconnect(); };
}
