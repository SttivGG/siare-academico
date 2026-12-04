import { Router } from 'express';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { Material } from '../models/Material.js';
import { requireAuth } from '../middleware/auth.js';

export const materialRoutes = Router();
const upload = multer({ storage:multer.memoryStorage(), limits:{ fileSize:5 * 1024 * 1024, files:1, fields:0, parts:2 } });
const parseFile = fileURLToPath(new URL('./read-pdf.js', import.meta.url));

function extractPdf(buffer) {
  return new Promise((resolve, reject) => {
    const child = fork(parseFile, [], { execArgv:['--disallow-code-generation-from-strings', '--max-old-space-size=128'], serialization:'advanced', stdio:['ignore','ignore','ignore','ipc'], windowsHide:true, env:{ SystemRoot:process.env.SystemRoot, PATH:process.env.PATH } });
    const timeout = setTimeout(() => { child.kill(); reject(new Error('El PDF tardó demasiado en procesarse.')); }, 12_000);
    child.once('message', (result) => {
      clearTimeout(timeout);
      child.kill();
      if (result.error) reject(new Error(result.error));
      else resolve(result);
    });
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error('No se pudo leer el PDF.')); });
    child.send(buffer, (error) => { if (error) { child.kill(); reject(error); } });
  });
}

materialRoutes.use(requireAuth);
materialRoutes.get('/', async (req, res) => {
  const materials = await Material.find({ owner:req.playerId }).select('name pages createdAt').sort({ createdAt:-1 }).limit(50).lean();
  res.json(materials);
});

materialRoutes.get('/:id', async (req, res) => {
  if (!/^[\da-f]{24}$/i.test(req.params.id)) return res.status(404).json({ error:'Material no encontrado.' });
  const material = await Material.findOne({ _id:req.params.id, owner:req.playerId }).select('name pages text').lean();
  if (!material) return res.status(404).json({ error:'Material no encontrado.' });
  res.json(material);
});

const limit = rateLimit({ windowMs:60_000, limit:8, standardHeaders:'draft-7', legacyHeaders:false, message:{error:'Espera un minuto antes de subir más archivos.'} });
materialRoutes.post('/', limit, upload.single('pdf'), async (req, res) => {
  const buffer = req.file?.buffer;
  if (!buffer || buffer.subarray(0,5).toString() !== '%PDF-') return res.status(400).json({ error:'Selecciona un archivo PDF válido.' });
  if (await Material.countDocuments({ owner:req.playerId }) >= 50) return res.status(409).json({ error:'Tu biblioteca admite hasta 50 PDF.' });
  let result;
  try { result = await extractPdf(buffer); }
  catch (error) { return res.status(422).json({ error:error.message }); }
  const name = req.file.originalname.split(/[\\/]/).at(-1).slice(0,120);
  const { _id, pages, createdAt } = await Material.create({ owner:req.playerId, name, ...result });
  res.status(201).json({ _id, name, pages, createdAt });
});
