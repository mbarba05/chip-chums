import { CASINO_FLOOR } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { GameServer } from './gameServer';
import { LobbyManager } from './lobbyManager';
import { FakeClient } from './testUtils';

function setup(capacity = 24) {
  const server = new GameServer({ lobbies: new LobbyManager({ capacity }) });
  const join = (name: string) => new FakeClient(server).hello(name);
  return { server, join };
}

describe('Play Online (public matchmaking)', () => {
  it('puts players into the same public casino', () => {
    const { join } = setup();
    const a = join('Ann');
    const b = join('Ben');
    a.send({ type: 'joinPublic' });
    b.send({ type: 'joinPublic' });
    expect(a.last('lobbyJoined')!.lobby.id).toBe(b.last('lobbyJoined')!.lobby.id);
    expect(
      b
        .last('lobbyJoined')!
        .players.map((p) => p.name)
        .sort(),
    ).toEqual(['Ann', 'Ben']);
    expect(a.last('playerJoined')!.player.name).toBe('Ben');
  });

  it('opens a new instance when the public casino is full', () => {
    const { join } = setup(2);
    const ids = ['A', 'B', 'C'].map((n) => {
      const c = join(n);
      c.send({ type: 'joinPublic' });
      return c.last('lobbyJoined')!.lobby;
    });
    expect(ids[0]!.id).toBe(ids[1]!.id);
    expect(ids[2]!.id).not.toBe(ids[0]!.id);
    expect(ids[2]!.name).toBe('Casino #2');
  });

  it('spawns players at the layout spawn point', () => {
    const { join } = setup();
    const a = join('Ann');
    a.send({ type: 'joinPublic' });
    const { x, z } = CASINO_FLOOR.spawn;
    expect(a.last('lobbyJoined')!.players[0]).toMatchObject({ x, z });
  });
});

describe('Private lobbies', () => {
  it('creates a lobby with an invite code that friends can use', () => {
    const { join } = setup();
    const host = join('Maria');
    host.send({ type: 'createPrivate' });
    const lobby = host.last('lobbyJoined')!.lobby;
    expect(lobby).toMatchObject({ kind: 'private', name: "Maria's Casino" });
    expect(lobby.inviteCode).toMatch(/^[A-Z2-9]{6}$/);

    const friend = join('Sam');
    friend.send({ type: 'joinPrivate', invite: lobby.inviteCode!.toLowerCase() });
    expect(friend.last('lobbyJoined')!.lobby.id).toBe(lobby.id);
  });

  it('accepts a full invite link', () => {
    const { join } = setup();
    const host = join('Maria');
    host.send({ type: 'createPrivate' });
    const code = host.last('lobbyJoined')!.lobby.inviteCode!;
    const friend = join('Sam');
    friend.send({ type: 'joinPrivate', invite: `https://chipchums.example/join/${code}` });
    expect(friend.last('lobbyJoined')).toBeDefined();
    const other = join('Lee');
    other.send({ type: 'joinPrivate', invite: `http://localhost:5173/?join=${code}` });
    expect(other.last('lobbyJoined')).toBeDefined();
  });

  it('rejects malformed invites', () => {
    const { join } = setup();
    const friend = join('Sam');
    friend.send({ type: 'joinPrivate', invite: 'not a real code' });
    expect(friend.last('error')?.code).toBe('lobby_not_found');
  });

  it('is never chosen by public matchmaking', () => {
    const { join } = setup();
    const host = join('Maria');
    host.send({ type: 'createPrivate' });
    const stranger = join('Stranger');
    stranger.send({ type: 'joinPublic' });
    expect(stranger.last('lobbyJoined')!.lobby.kind).toBe('public');
  });

  it('rejects unknown codes and full lobbies', () => {
    const { join } = setup(1);
    const host = join('Maria');
    host.send({ type: 'createPrivate' });
    const code = host.last('lobbyJoined')!.lobby.inviteCode!;
    const friend = join('Sam');
    friend.send({ type: 'joinPrivate', invite: 'NOPE99' });
    expect(friend.last('error')?.code).toBe('lobby_not_found');
    friend.send({ type: 'joinPrivate', invite: code });
    expect(friend.last('error')?.code).toBe('lobby_full');
  });
});

describe('leaving', () => {
  it('tells others when someone leaves or disconnects, and deletes empty lobbies', () => {
    const { server, join } = setup();
    const a = join('Ann');
    const b = join('Ben');
    a.send({ type: 'createPrivate' });
    b.send({ type: 'joinPrivate', invite: a.last('lobbyJoined')!.lobby.inviteCode! });

    b.send({ type: 'leaveLobby' });
    expect(b.last('lobbyLeft')).toBeDefined();
    expect(a.last('playerLeft')!.playerId).toBe(b.session.id);

    a.disconnect();
    expect(server.lobbies.lobbies.size).toBe(0);
  });

  it('switching lobbies leaves the old one first', () => {
    const { server, join } = setup();
    const a = join('Ann');
    a.send({ type: 'joinPublic' });
    a.send({ type: 'createPrivate' });
    expect(server.lobbies.lobbies.size).toBe(1);
    expect(a.last('lobbyJoined')!.lobby.kind).toBe('private');
  });
});

describe('chat and emotes', () => {
  it('broadcasts to everyone in the lobby only', () => {
    const { join } = setup();
    const a = join('Ann');
    const b = join('Ben');
    const outsider = join('Out');
    a.send({ type: 'joinPublic' });
    b.send({ type: 'joinPublic' });
    outsider.send({ type: 'createPrivate' });

    a.send({ type: 'chat', text: 'gl hf!' });
    a.send({ type: 'emote', emote: 'wave' });
    expect(b.last('chat')).toMatchObject({ name: 'Ann', text: 'gl hf!' });
    expect(a.last('chat')).toBeDefined();
    expect(b.last('emote')).toMatchObject({ from: a.session.id, emote: 'wave' });
    expect(outsider.received('chat')).toHaveLength(0);
  });

  it('requires being in a lobby', () => {
    const { join } = setup();
    const a = join('Ann');
    a.send({ type: 'chat', text: 'hello?' });
    expect(a.last('error')?.code).toBe('not_in_lobby');
  });
});

describe('invite codes', () => {
  it('avoids characters that are easy to confuse', () => {
    const manager = new LobbyManager();
    for (let i = 0; i < 200; i++)
      expect(manager.createPrivate('x').inviteCode).not.toMatch(/[01OIL]/);
  });

  it('never reuses a code that is in use', () => {
    const picks = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
    const manager = new LobbyManager({ randomIndex: () => picks.shift() ?? 2 });
    const first = manager.createPrivate('a').inviteCode;
    const second = manager.createPrivate('b').inviteCode;
    expect(first).toBe('AAAAAA');
    expect(second).toBe('BBBBBB'); // the duplicate AAAAAA draw was skipped
  });
});
