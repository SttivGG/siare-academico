import { Server } from 'socket.io';
import { subjectFromToken } from '../middleware/auth.js';

export function attachSockets(server, embed) {
  const options = { serveClient:false, maxHttpBufferSize:16_384 };
  if (embed) {
    options.allowRequest = (req, callback) => {
      callback(null, Boolean(embed.request(req.headers.host, req.headers.origin)));
    };
  }
  const io = new Server(server, options);
  io.use((socket, next) => {
    try {
      const context = embed?.request(socket.request.headers.host, socket.request.headers.origin);
      if (embed && !context) return next(new Error('Origen inválido.'));
      socket.data.player = subjectFromToken(socket.handshake.auth?.token, context?.partition);
      next();
    } catch {
      next(new Error('Sesión requerida.'));
    }
  });
  io.on('connection', (socket) => socket.join(`player:${socket.data.player}`));
  return io;
}
