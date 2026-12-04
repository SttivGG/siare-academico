import { Router } from 'express';
import { Player } from '../models/Player.js';
import { requireAuth } from '../middleware/auth.js';
import { newProgress, reduceProgress } from '../../client/src/data/progress.js';

export const progressRoutes = Router();
export const publicPlayer = (player) => ({ id:String(player._id), name:player.name, progress:{ ...newProgress(), ...player.progress }, revision:player.revision });

export function applyEvents(progress, receipts, events, maximum) {
  if (!Array.isArray(events) || events.length > maximum) throw new Error('El lote de actividades es demasiado grande o inválido.');
  const seen = new Set(receipts);
  const accepted = [];
  const rejected = [];
  let next = progress;
  for (const event of events) {
    if (typeof event?.id !== 'string' || !/^[\w-]{12,80}$/.test(event.id)) throw new Error('Una actividad no tiene un identificador válido.');
    if (seen.has(event.id)) { accepted.push(event.id); continue; }
    try {
      next = reduceProgress(next, event);
      seen.add(event.id);
      accepted.push(event.id);
    } catch (error) {
      rejected.push({ id:event.id, error:error.message });
    }
  }
  return { progress:next, receipts:[...seen].slice(-5000), accepted, rejected };
}

progressRoutes.use(requireAuth);
progressRoutes.get('/', async (req, res) => {
  const player = await Player.findById(req.playerId).lean();
  if (!player) return res.status(401).json({ error:'La cuenta ya no está disponible.' });
  res.json(publicPlayer(player));
});

progressRoutes.post('/events', async (req, res) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const player = await Player.findById(req.playerId).select('+receipts').lean();
    if (!player) return res.status(401).json({ error:'La cuenta ya no está disponible.' });
    let result;
    try {
      result = applyEvents(player.progress, player.receipts, req.body?.events, 100);
    } catch (error) {
      return res.status(400).json({ error:error.message });
    }
    const { accepted, rejected } = result;
    if (result.progress === player.progress) return res.json({ ...publicPlayer(player), accepted, rejected });
    const saved = await Player.findOneAndUpdate({ _id:player._id, revision:player.revision }, {
      $set:{ progress:result.progress, receipts:result.receipts }, $inc:{ revision:1 }
    }, { new:true }).lean();
    if (!saved) continue;
    const snapshot = publicPlayer(saved);
    req.app.get('io').to(`player:${req.playerId}`).emit('progress:updated', { ...snapshot, accepted });
    return res.json({ ...snapshot, accepted, rejected });
  }
  res.status(409).json({ error:'Otra ventana está guardando el progreso. Intenta de nuevo.' });
});
