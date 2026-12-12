import { describe, expect, it } from 'vitest';
import { parseClientMessage } from './messages';

const avatar = { species: 'cat', fur: '#ff9f3a', outfit: '#3cc6c0' };
const ok = (msg: unknown) => {
  const r = parseClientMessage(JSON.stringify(msg));
  if (!r.ok) throw new Error(r.error);
  return r.message;
};
const err = (raw: unknown) => {
  const r = parseClientMessage(typeof raw === 'string' ? raw : JSON.stringify(raw));
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.error;
};

describe('parseClientMessage', () => {
  it('accepts a valid hello and trims the name', () => {
    expect(ok({ type: 'hello', protocol: 1, name: '  Mango ', avatar })).toMatchObject({
      name: 'Mango',
    });
  });

  it('rejects non-JSON and unknown message types', () => {
    expect(err('{not json')).toMatch(/not valid JSON/);
    expect(err({ type: 'giveMeChips', amount: 1e9 })).toBeTruthy();
    expect(err(null)).toBeTruthy();
  });

  it('validates names', () => {
    expect(err({ type: 'hello', protocol: 1, name: '', avatar })).toMatch(/name/);
    expect(err({ type: 'hello', protocol: 1, name: 'x'.repeat(17), avatar })).toMatch(/16/);
    expect(err({ type: 'hello', protocol: 1, name: '<script>', avatar })).toMatch(/letters/);
    expect(ok({ type: 'hello', protocol: 1, name: "Zoë O'Neil", avatar })).toBeTruthy();
  });

  it('validates avatars', () => {
    expect(
      err({ type: 'hello', protocol: 1, name: 'A', avatar: { ...avatar, species: 'dragon' } }),
    ).toBeTruthy();
    expect(
      err({ type: 'hello', protocol: 1, name: 'A', avatar: { ...avatar, fur: 'red' } }),
    ).toMatch(/color/);
  });

  it('rejects non-finite positions (NaN/Infinity become null in JSON)', () => {
    expect(err({ type: 'move', x: null, z: 0, rotY: 0, seq: 1 })).toBeTruthy();
    expect(err('{"type":"move","x":1e999,"z":0,"rotY":0,"seq":1}')).toBeTruthy();
    expect(ok({ type: 'move', x: 1.5, z: -3, rotY: 0.2, seq: 7 })).toBeTruthy();
  });

  it('limits chat length and rejects blank chat', () => {
    expect(err({ type: 'chat', text: '   ' })).toBeTruthy();
    expect(err({ type: 'chat', text: 'a'.repeat(201) })).toBeTruthy();
    expect(ok({ type: 'chat', text: 'nice hand!' })).toBeTruthy();
  });

  describe('table actions', () => {
    const action = (a: unknown) => ({ type: 'tableAction', tableId: 'poker-1', action: a });

    it('accepts each game’s actions', () => {
      expect(ok(action({ game: 'holdem', action: { type: 'raise', to: 40 } }))).toBeTruthy();
      expect(ok(action({ game: 'blackjack', action: { type: 'bet', amount: 25 } }))).toBeTruthy();
      expect(ok(action({ game: 'blackjack', action: { type: 'split' } }))).toBeTruthy();
      expect(ok(action({ game: 'slots', action: { type: 'spin', bet: 5 } }))).toBeTruthy();
      expect(
        ok(
          action({
            game: 'roulette',
            action: { type: 'bets', bets: [{ type: 'dozen', index: 2, amount: 10 }] },
          }),
        ),
      ).toBeTruthy();
    });

    it('rejects negative, fractional or missing chip amounts', () => {
      expect(err(action({ game: 'holdem', action: { type: 'raise', to: -50 } }))).toBeTruthy();
      expect(err(action({ game: 'slots', action: { type: 'spin', bet: 2.5 } }))).toBeTruthy();
      expect(err(action({ game: 'blackjack', action: { type: 'bet' } }))).toBeTruthy();
    });

    it('rejects invalid roulette bets', () => {
      expect(
        err(
          action({
            game: 'roulette',
            action: { type: 'bets', bets: [{ type: 'straight', number: 37, amount: 1 }] },
          }),
        ),
      ).toBeTruthy();
      expect(err(action({ game: 'roulette', action: { type: 'bets', bets: [] } }))).toBeTruthy();
    });
  });
});
