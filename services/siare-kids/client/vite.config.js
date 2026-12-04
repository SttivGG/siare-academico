import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('./', import.meta.url));
  const envDir = fileURLToPath(new URL('../', import.meta.url));
  const env = loadEnv(mode, envDir, '');
  const backend = `http://127.0.0.1:${env.PORT || '4173'}`;
  return { root, envDir, plugins:[react()], server:{ host:'127.0.0.1', port:5173, proxy:{ '/api':backend, '/socket.io':{ target:backend, ws:true } } } };
});
