import { PROTOCOL_VERSION, type ServerMessage } from '@chip-chums/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOfflineServer, type MemorySnapshot } from './offline';

afterEach(() => vi.useRealTimers());

describe('offline server', () => {
  it('plays a whole session in memory, with NPC patrons, and saves a snapshot', () => {
    vi.useFakeTimers();
    let saved: MemorySnapshot | null = null;
    const server = createOfflineServer(null, (s) => (saved = s));
    const inbox: ServerMessage[] = [];
    const link = server.connect({
      send: (text) => inbox.push(JSON.parse(text) as ServerMessage),
      close: () => {},
    });
    const avatar = { species: 'cat', fur: '#f4a261', outfit: '#2a9d8f' };
    link.receive(
      JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Solo', avatar }),
    );
    link.receive(JSON.stringify({ type: 'joinPublic' }));
    vi.advanceTimersByTime(20_000); // NPC patrons wander in

    const joined = inbox.find((m) => m.type === 'lobbyJoined');
    expect(joined).toBeDefined();
    const npcsSeen = inbox.some((m) => m.type === 'playerJoined' && m.player.npc);
    expect(npcsSeen).toBe(true);

    server.stop();
    expect(saved!.accounts.map((a) => a.row.name)).toEqual(['Solo']);
  });
});
