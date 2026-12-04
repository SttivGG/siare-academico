import { Server } from 'socket.io';
import { subjectFromToken } from '../middleware/auth.js';

export function attachSockets(server) {
  const io = new Server(server, { serveClient:false, maxHttpBufferSize:16_384 });
  io.use((socket, next) => {
    try {
      socket.data.player = subjectFromToken(socket.handshake.auth?.token);
      next();
    } catch {
      next(new Error('Sesión requerida.'));
    }
  });
  io.on('connection', (socket) => socket.join(`player:${socket.data.player}`));
  return io;
}
