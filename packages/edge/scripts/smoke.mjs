// End-to-end smoke test for the Cloudflare server, run against `wrangler dev`
// (Cloudflare's real runtime) in CI:
//   node scripts/smoke.mjs first  <url>   sign up, see NPC patrons arrive, save the token
//   node scripts/smoke.mjs return <url>   after a restart: the same account comes back
import { readFileSync, writeFileSync } from 'node:fs';

const [mode, base = 'http://127.0.0.1:8787'] = process.argv.slice(2);
const TOKEN_FILE = '.smoke-token';
const avatar = { species: 'cat', fur: '#f4a261', outfit: '#2a9d8f' };

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return res.json();
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  fail('server never answered /health');
}

function open() {
  const ws = new WebSocket(base.replace(/^http/, 'ws'));
  const inbox = [];
  const waiters = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    inbox.push(m);
    for (const w of [...waiters]) if (w.match(m)) w.done(m);
  };
  const next = (match, what, ms = 10_000) =>
    new Promise((resolve) => {
      const found = inbox.find(match);
      if (found) return resolve(found);
      const w = {
        match,
        done: (m) => {
          clearTimeout(timer);
          waiters.splice(waiters.indexOf(w), 1);
          resolve(m);
        },
      };
      const timer = setTimeout(() => fail(`timed out waiting for ${what}`), ms);
      waiters.push(w);
    });
  const ready = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('WebSocket failed'));
  });
  return { ws, next, ready, send: (m) => ws.send(JSON.stringify(m)) };
}

const health = await waitForHealth();
console.log('✓ /health', JSON.stringify(health));
const c = open();
await c.ready;
const token = mode === 'return' ? readFileSync(TOKEN_FILE, 'utf8').trim() : undefined;
c.send({
  type: 'hello',
  protocol: health.protocol,
  name: 'Smoke',
  avatar,
  ...(token ? { token } : {}),
});
const welcome = await c.next((m) => m.type === 'welcome' || m.type === 'error', 'welcome');
if (welcome.type !== 'welcome') fail(`hello refused: ${welcome.message}`);

if (mode === 'first') {
  if (!welcome.isNew) fail('expected a new account');
  writeFileSync(TOKEN_FILE, welcome.token);
  console.log(`✓ new account with ${welcome.chips} chips and ${welcome.cash} cash`);
  c.send({ type: 'joinPublic' });
  await c.next((m) => m.type === 'lobbyJoined', 'lobbyJoined');
  console.log('✓ joined a lobby');
  const npc = await c.next(
    (m) => m.type === 'playerJoined' && m.player.npc,
    'an NPC patron',
    30_000,
  );
  console.log(`✓ NPC patron "${npc.player.name}" walked in (the game loop is ticking)`);
  // Give the 2 s write-behind save a moment, then leave.
  await new Promise((r) => setTimeout(r, 3000));
} else {
  if (welcome.isNew) fail('the account was lost across the restart');
  console.log(`✓ same account after a restart (${welcome.chips} chips): SQLite storage persisted`);
}
c.ws.close();
await new Promise((r) => setTimeout(r, 500));
console.log('✓ smoke test passed');
process.exit(0);
