import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173 },
  build: {
    outDir: 'dist',
    // Three.js alone is ~700 kB minified, so raise the warning threshold.
    chunkSizeWarningLimit: 1200,
  },
});
