import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { Player } from '../models/Player.js';
import { issueToken } from '../middleware/auth.js';
import { applyEvents, publicPlayer } from './progress.js';
import { newProgress } from '../../client/src/data/progress.js';
import { scopedHandle } from '../embed.js';

export const accountRoutes = Router();
accountRoutes.use(rateLimit({ windowMs:15 * 60 * 1000, limit:40, standardHeaders:'draft-7', legacyHeaders:false, message:{ error:'Demasiados intentos. Espera unos minutos.' } }));

function credentials(body) {
  const name = typeof body?.name === 'string' ? body.name.trim().normalize('NFKC') : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[\p{L}\p{N}_ -]{3,14}$/u.test(name) || password.length < 4 || Buffer.byteLength(password) > 72) return null;
  return { name, handle:name.toLocaleLowerCase('es'), password };
}

accountRoutes.post('/register', async (req, res) => {
  const input = credentials(req.body);
  if (!input) return res.status(400).json({ error:'Usa un nombre de 3 a 14 caracteres y una contraseña de 4 a 72 bytes.' });
  let imported;
  try {
    imported = applyEvents(newProgress(), [], req.body?.guestEvents ?? [], 5000);
    if (imported.rejected.length) throw new Error('Hay actividades de invitado incompatibles.');
  } catch (error) {
    return res.status(400).json({ error:error.message });
  }
  try {
    const passwordHash = await bcrypt.hash(input.password, 12);
    const partition = req.kidsContext?.partition;
    const player = await Player.create({ name:input.name, handle:scopedHandle(input.handle, partition), passwordHash, progress:imported.progress, receipts:imported.receipts });
    res.status(201).json({ token:issueToken(player.id, partition), ...publicPlayer(player) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error:'Ese nombre ya está ocupado.' });
    throw error;
  }
});

accountRoutes.post('/login', async (req, res) => {
  const input = credentials(req.body);
  if (!input) return res.status(401).json({ error:'El nombre o la contraseña no coinciden.' });
  const partition = req.kidsContext?.partition;
  const player = await Player.findOne({ handle:scopedHandle(input.handle, partition) }).select('+passwordHash').lean();
  const dummyHash = '$2b$12$E03PFUhdljQp9zbLAa8Yuuc9sXlZ/0/Vg7aEVGgkYHt/8MycZqctm';
  const match = await bcrypt.compare(input.password, player?.passwordHash ?? dummyHash);
  if (!player || !match) return res.status(401).json({ error:'El nombre o la contraseña no coinciden.' });
  res.json({ token:issueToken(player._id, partition), ...publicPlayer(player) });
});
