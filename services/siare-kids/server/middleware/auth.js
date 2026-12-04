import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const options = (partition) => ({
  issuer:'taskup',
  audience:partition ? `taskup-client:${partition}` : 'taskup-client'
});

export function issueToken(id, partition) {
  return jwt.sign({}, process.env.JWT_SECRET, { ...options(partition), algorithm:'HS256', subject:String(id), expiresIn:'30d' });
}

export function subjectFromToken(token, partition) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { ...options(partition), algorithms:['HS256'] });
  if (!mongoose.isObjectIdOrHexString(payload.sub)) throw new Error('Sesión inválida.');
  return payload.sub;
}

export function requireAuth(req, res, next) {
  try {
    const header = req.get('authorization') ?? '';
    if (!header.startsWith('Bearer ')) throw new Error('Sesión requerida.');
    req.playerId = subjectFromToken(header.slice(7), req.kidsContext?.partition);
    next();
  } catch {
    res.status(401).json({ error:'Inicia sesión para continuar.' });
  }
}
