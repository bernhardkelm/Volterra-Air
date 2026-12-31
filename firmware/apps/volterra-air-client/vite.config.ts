import { fileURLToPath, URL } from 'node:url';

import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueDevTools from 'vite-plugin-vue-devtools';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const envDir = path.resolve(import.meta.dirname, '../../..');
const { version } = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'),
) as { version: string };

export default defineConfig(({ mode }) => {
  // client uses relative /api and /ws URLs, proxied to the server in dev like in production
  const serverPort = loadEnv(mode, envDir, '').SERVER_PORT ?? '3000';
  const serverOrigin = `http://localhost:${serverPort}`;

  return {
    plugins: [vue(), vueDevTools()],
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
    envDir,
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts: ['volterra.local'],
      proxy: {
        '/api': { target: serverOrigin, changeOrigin: true },
        // exact match, the server WebSocket attaches at path '/ws'
        '^/ws$': { target: serverOrigin, ws: true, changeOrigin: true },
      },
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@volterra/types': path.resolve(import.meta.dirname, '../../packages/types/src'),
      },
    },
  };
});
