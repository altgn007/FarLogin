import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// During development the Vite server forwards API and WebSocket traffic to the
// backend, so the browser sees a single origin (no CORS) — just like behind nginx.
const backend = process.env.FARLOGIN_BACKEND ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': backend,
      '/ws': { target: backend, ws: true },
    },
  },
});
