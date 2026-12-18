import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * After a build, list every file with its SHA-256 in `files.json`. The desktop app reads it
 * from GitHub Pages to update the game in place (new files, checked against their hashes),
 * without a new installer for Windows to block.
 */
function filesManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'files-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const root = join(process.cwd(), outDir);
      const files: Record<string, string> = {};
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else {
            const path = relative(root, full).split('\\').join('/');
            if (path !== 'files.json')
              files[path] = createHash('sha256').update(readFileSync(full)).digest('hex');
          }
        }
      };
      walk(root);
      const build = process.env.GITHUB_SHA ?? `local-${Date.now()}`;
      writeFileSync(join(root, 'files.json'), JSON.stringify({ build, files }));
    },
  };
}

export default defineConfig({
  // Relative asset paths, so the same build works on GitHub Pages (a /chip-chums/
  // sub-path) and inside the desktop app.
  base: './',
  server: { port: 5173 },
  // The offline server's worker imports ES modules (the game server code).
  worker: { format: 'es' },
  plugins: [filesManifest()],
  build: {
    outDir: 'dist',
    // Three.js alone is ~700 kB minified, so raise the warning threshold.
    chunkSizeWarningLimit: 1200,
  },
});
