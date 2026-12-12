import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the same build works on GitHub Pages (a /chip-chums/
  // sub-path) and inside the desktop app.
  base: './',
  server: { port: 5173 },
  // The offline server's worker imports ES modules (the game server code).
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    // Three.js alone is ~700 kB minified, so raise the warning threshold.
    chunkSizeWarningLimit: 1200,
  },
});
