import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { accountRoutes } from './routes/accounts.js';
import { progressRoutes } from './routes/progress.js';
import { materialRoutes } from './routes/materials.js';
import { Player } from './models/Player.js';
import { attachSockets } from './sockets/index.js';

const app = express();
const server = createServer(app);
const io = attachSockets(server);
app.set('io', io);
app.disable('x-powered-by');
app.use(helmet({ strictTransportSecurity:false, contentSecurityPolicy:{ directives:{ upgradeInsecureRequests:null, styleSrc:["'self'", "'unsafe-inline'"], connectSrc:["'self'", 'ws:','wss:'] } } }));
app.use(express.json({ limit:'2mb' }));
app.get('/api/health', async (_, res) => {
  try {
    await mongoose.connection.db.admin().ping();
    res.json({ status:'ok', database:'mongodb' });
  } catch {
    res.status(503).json({ status:'unavailable', database:'mongodb' });
  }
});
app.use('/api/auth', accountRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api', (_, res) => res.status(404).json({ error:'Ruta no encontrada.' }));
const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
if (existsSync(`${dist}index.html`)) app.use(express.static(dist));
else app.get('/', (_, res) => res.type('text').send('API de TaskUp activa. Para jugar ejecuta npm run dev o compila con npm run build.'));
app.use((error, _req, res, _next) => {
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error:'El PDF debe pesar menos de 5 MB.' });
  if (error.name === 'MulterError') return res.status(400).json({ error:'Envía un solo archivo PDF.' });
  if (error.status === 400) return res.status(400).json({ error:'La solicitud tiene un formato inválido.' });
  if (error.status === 413) return res.status(413).json({ error:'La solicitud supera el tamaño permitido.' });
  console.error(`Error en TaskUp: ${error.name}`);
  res.status(500).json({ error:'No se pudo completar esta acción. Inténtalo de nuevo.' });
});

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/taskup';
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
try {
  if ((process.env.JWT_SECRET ?? '').length < 32) throw new Error('Configura JWT_SECRET con al menos 32 caracteres en .env.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS:5000 });
  await Player.init();
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
  console.log(`TaskUp · Aventura en http://${host}:${port} · MongoDB conectado`);
} catch (error) {
  console.error(error.name === 'MongooseServerSelectionError' ? 'MongoDB no está disponible. Inicia el servicio o revisa MONGODB_URI.' : error.code === 'EADDRINUSE' ? `El puerto ${port} está en uso.` : error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
}

if (server.listening) {
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => {
    await io.close();
    await mongoose.disconnect();
  });
}
