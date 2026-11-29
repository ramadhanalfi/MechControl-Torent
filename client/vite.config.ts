import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

const BACKEND = process.env.VITE_BACKEND ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': path.resolve(__dirname, '../shared') } },
  server: {
    port: 5173,
    proxy: {
      '/api': BACKEND,
      '/socket.io': { target: BACKEND, ws: true },
    },
  },
});
