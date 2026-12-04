import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // PGlite (el Postgres del modo demo) trae su propio wasm: que Vite no lo preempaque.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  build: { target: 'es2022' },
  server: { port: 5174, strictPort: true },
});
