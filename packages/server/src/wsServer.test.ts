import { CASINO_FLOOR, PROTOCOL_VERSION, type ServerMessage } from '@chip-chums/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startServer, type RunningServer } from './wsServer';

/** A real WebSocket client for end-to-end tests. */
class TestSocket {
  readonly inbox: ServerMessage[] = [];
  private waiters: Array<() => void> = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      this.inbox.push(JSON.parse(data.toString()) as ServerMessage);
      this.waiters.splice(0).forEach((w) => w());
    });
  }

  static open(port: number): Promise<TestSocket> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    return new Promise((resolve, reject) => {
      ws.once('open', () => resolve(new TestSocket(ws)));
      ws.once('error', reject);
    });
  }

  send(message: object): void {
    this.ws.send(JSON.stringify(message));
  }

  /** Resolve with the first message of `type` (already received or arriving within 2s). */
  async next<T extends ServerMessage['type']>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + 2000;
    for (;;) {
      const i = this.inbox.findIndex((m) => m.type === type);
      if (i !== -1) return this.inbox.splice(i, 1)[0] as Extract<ServerMessage, { type: T }>;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${type}`);
      await new Promise<void>((r) => {
        this.waiters.push(r);
        setTimeout(r, 50);
      });
    }
  }
}

const avatar = { species: 'bunny', fur: '#ff9ec7', outfit: '#ffd23f' };
let server: RunningServer | null = null;

afterEach(async () => {
  await server?.close();
  server = null;
});

describe('WebSocket server (end to end)', () => {
  it('lets two friends meet in a private lobby, chat and see each other move', async () => {
    server = await startServer({ port: 0 });
    const host = await TestSocket.open(server.port);
    const friend = await TestSocket.open(server.port);

    host.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Host', avatar });
    friend.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Friend', avatar });
    await host.next('welcome');
    await friend.next('welcome');

    host.send({ type: 'createPrivate' });
    const code = (await host.next('lobbyJoined')).lobby.inviteCode!;
    friend.send({ type: 'joinPrivate', invite: code });
    const joined = await friend.next('lobbyJoined');
    expect(joined.players.map((p) => p.name).sort()).toEqual(['Friend', 'Host']);
    expect((await host.next('playerJoined')).player.name).toBe('Friend');

    friend.send({ type: 'chat', text: 'hey!' });
    expect(await host.next('chat')).toMatchObject({ name: 'Friend', text: 'hey!' });

    await new Promise((r) => setTimeout(r, 300)); // let a little real time pass so the step is legal
    const z = CASINO_FLOOR.spawn.z - 1;
    host.send({ type: 'move', x: 0.5, z, rotY: 0, seq: 1 });
    const positions = await friend.next('positions'); // arrives on the next server tick
    expect(positions.players[0]).toMatchObject({ x: 0.5, z });

    host.ws.close();
    expect((await friend.next('playerLeft')).playerId).toBe(
      joined.players.find((p) => p.name === 'Host')!.id,
    );
    friend.ws.close();
  });

  it('answers health checks over plain HTTP', async () => {
    server = await startServer({ port: 0 });
    const res = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, protocol: PROTOCOL_VERSION, players: 0 });
    expect((await fetch(`http://127.0.0.1:${server.port}/nope`)).status).toBe(404);
  });

  it('rejects binary frames and oversized messages', async () => {
    server = await startServer({ port: 0 });
    const client = await TestSocket.open(server.port);
    const closed = new Promise<number>((r) => client.ws.once('close', (code) => r(code)));
    client.ws.send(Buffer.alloc(10_000));
    expect(await closed).toBe(1009); // "message too big"
  });
});
