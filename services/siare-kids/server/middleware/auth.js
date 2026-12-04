import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const options = { issuer:'taskup', audience:'taskup-client' };

export function issueToken(id) {
  return jwt.sign({}, process.env.JWT_SECRET, { ...options, algorithm:'HS256', subject:String(id), expiresIn:'30d' });
}

export function subjectFromToken(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { ...options, algorithms:['HS256'] });
  if (!mongoose.isObjectIdOrHexString(payload.sub)) throw new Error('Sesión inválida.');
  return payload.sub;
}

export function requireAuth(req, res, next) {
  try {
    const header = req.get('authorization') ?? '';
    if (!header.startsWith('Bearer ')) throw new Error('Sesión requerida.');
    req.playerId = subjectFromToken(header.slice(7));
    next();
  } catch {
    res.status(401).json({ error:'Inicia sesión para continuar.' });
  }
}
