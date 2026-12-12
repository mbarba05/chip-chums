import { PROTOCOL_VERSION } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

describe('GameServer handshake', () => {
  it('welcomes a player who says hello with the right protocol', () => {
    const client = new FakeClient(new GameServer({ startingChips: 1000 })).hello();
    expect(client.last('welcome')).toMatchObject({
      chips: 1000,
      cash: 500,
      protocol: PROTOCOL_VERSION,
      isNew: true,
    });
    expect(client.session.name).toBe('Mango');
  });

  it('rejects an outdated client and closes the connection', () => {
    const client = new FakeClient(new GameServer());
    client.send({
      type: 'hello',
      protocol: 999,
      name: 'Old',
      avatar: { species: 'cat', fur: '#000000', outfit: '#000000' },
    });
    expect(client.last('error')?.code).toBe('protocol_mismatch');
    expect(client.closed?.code).toBe(4000);
  });

  it('requires hello before anything else', () => {
    const client = new FakeClient(new GameServer());
    client.send({ type: 'joinPublic' });
    expect(client.last('error')?.code).toBe('not_ready');
  });

  it('answers malformed messages with an error instead of crashing', () => {
    const server = new GameServer();
    const client = new FakeClient(server).hello();
    server.receive(client.session, '{{{');
    client.send({ type: 'move', x: 'far away' });
    expect(client.received('error').map((e) => e.code)).toEqual(['bad_message', 'bad_message']);
  });

  it('refuses a second hello', () => {
    const client = new FakeClient(new GameServer()).hello().hello('Other');
    expect(client.last('error')?.message).toMatch(/Already/);
    expect(client.session.name).toBe('Mango');
  });

  it('replies to ping with the server time', () => {
    const client = new FakeClient(new GameServer({ now: () => 12345 }));
    client.send({ type: 'ping', t: 99 });
    expect(client.last('pong')).toEqual({ type: 'pong', t: 99, serverTime: 12345 });
  });

  it('forgets players who disconnect', () => {
    const server = new GameServer();
    const client = new FakeClient(server).hello();
    expect(server.sessions.size).toBe(1);
    client.disconnect();
    expect(server.sessions.size).toBe(0);
  });
});

describe('rate limiting', () => {
  it('refuses a flood with one warning, then recovers', () => {
    let time = 0;
    const client = new FakeClient(new GameServer({ now: () => time }));
    for (let i = 0; i < 60; i++) client.send({ type: 'ping', t: i });
    expect(client.received('pong')).toHaveLength(40);
    expect(client.received('error').map((e) => e.code)).toEqual(['rate_limited']);
    time += 1000;
    client.send({ type: 'ping', t: 999 });
    expect(client.last('pong')?.t).toBe(999);
  });

  it('disconnects a client that keeps flooding', () => {
    const client = new FakeClient(new GameServer({ now: () => 0 }));
    for (let i = 0; i < 300; i++) client.send({ type: 'ping', t: i });
    expect(client.closed?.code).toBe(4008);
  });
});
