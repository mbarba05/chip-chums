import {
  blackjack,
  parseCards,
  replayBlackjack,
  replayHoldem,
  replayRoulette,
  replaySlots,
  replayWheel,
  replayPlinko,
  plinko,
  WHEEL_SPIN_MS,
  type BlackjackView,
  type HoldemHandView,
  type TableViews,
} from '@chip-chums/shared';
import { createHash } from 'node:crypto';
import { CASINO_FLOOR, seatSpots } from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from '../gameServer';
import { BLACKJACK_TIMING } from './blackjackTable';
import { FakeClient } from '../testUtils';
import { HOLDEM_TIMING } from './holdemTable';
import { ROULETTE_TIMING } from './rouletteTable';

let time: number;
let server: GameServer;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function player(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}

/** Put a player right next to a table (as if they had walked there). */
function walkTo(c: FakeClient, tableId: string): void {
  const t = CASINO_FLOOR.tables.find((x) => x.id === tableId)!;
  c.session.x = t.x;
  c.session.z = t.z + t.interactRadius - 0.5;
}

function sit(c: FakeClient, tableId: string): void {
  walkTo(c, tableId);
  c.send({ type: 'sit', tableId });
}

/** The view type a table id maps to, e.g. 'poker-1' → HoldemView. */
type ViewOf<T extends string> = T extends `poker-${string}`
  ? TableViews['holdem']
  : T extends `blackjack-${string}`
    ? TableViews['blackjack']
    : T extends `roulette-${string}`
      ? TableViews['roulette']
      : T extends `wheel-${string}`
        ? TableViews['wheel']
        : T extends `plinko-${string}`
          ? TableViews['plinko']
          : TableViews['slots'];

function view<T extends string>(c: FakeClient, tableId: T): ViewOf<T> {
  const state = c
    .received('tableState')
    .filter((m) => m.tableId === tableId)
    .at(-1)?.state;
  if (!state) throw new Error(`No state received for ${tableId}`);
  return state as ViewOf<T>;
}

/** The Hold'em view while a hand is running (fails the test if none is). */
function hand(c: FakeClient, tableId: string): HoldemHandView {
  const v = view(c, tableId as `poker-${string}`);
  if (v.phase === 'waiting') throw new Error(`No hand running at ${tableId}`);
  return v;
}

function advance(ms: number): void {
  time += ms;
  server.tick();
}

const act = (c: FakeClient, tableId: string, action: object) =>
  c.send({ type: 'tableAction', tableId, action });

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, startingChips: 1000 });
});

describe('seating', () => {
  it('lists the layout tables when joining a lobby', () => {
    const a = player('Ann');
    expect(a.last('lobbyJoined')!.tables.map((t) => t.id)).toEqual(
      CASINO_FLOOR.tables.map((t) => t.id),
    );
  });

  it('requires walking up to the table', () => {
    const a = player('Ann');
    a.send({ type: 'sit', tableId: 'poker-1' }); // still at the spawn point
    expect(a.last('error')?.message).toMatch(/Walk closer/);
    sit(a, 'poker-1');
    const occupants = a.last('tableUpdate')!.table.occupants;
    expect(occupants).toHaveLength(6);
    expect(occupants.filter((id) => id !== null)).toEqual([a.session.id]);
  });

  it('sits you in the free chair nearest where you are standing', () => {
    const table = CASINO_FLOOR.tables.find((t) => t.id === 'blackjack-1')!;
    const chairs = seatSpots(table);
    // Stand just behind each end chair in turn: that's the one you get.
    for (const index of [0, chairs.length - 1]) {
      const c = player(`P${index}`);
      const chair = chairs[index]!;
      c.session.x = chair.x + (chair.x - table.x) * 0.3;
      c.session.z = chair.z + (chair.z - table.z) * 0.3;
      c.send({ type: 'sit', tableId: table.id });
      expect(c.last('tableUpdate')!.table.occupants[index]).toBe(c.session.id);
    }
    // Taken? Then the next nearest one.
    const d = player('Dee');
    const first = chairs[0]!;
    d.session.x = first.x + (first.x - table.x) * 0.3;
    d.session.z = first.z + (first.z - table.z) * 0.3;
    d.send({ type: 'sit', tableId: table.id });
    expect(d.last('tableUpdate')!.table.occupants[1]).toBe(d.session.id);
  });

  it('enforces seat limits and one table at a time', () => {
    const a = player('Ann');
    const b = player('Ben');
    sit(a, 'slots-1');
    sit(b, 'slots-1');
    expect(b.last('error')?.code).toBe('table_full');
    sit(a, 'slots-2');
    expect(a.last('error')?.message).toMatch(/Stand up/);
  });

  it('rejects actions for the wrong table or game', () => {
    const a = player('Ann');
    act(a, 'poker-1', { game: 'holdem', action: { type: 'fold' } });
    expect(a.last('error')?.code).toBe('not_seated');
    sit(a, 'slots-1');
    act(a, 'slots-1', { game: 'holdem', action: { type: 'fold' } });
    expect(a.last('error')?.message).toMatch(/not a holdem table/);
  });

  it('frees the seat when a player stands, leaves or disconnects', () => {
    const a = player('Ann');
    const b = player('Ben');
    sit(a, 'slots-1');
    a.send({ type: 'stand' });
    expect(b.last('tableUpdate')!.table.occupants).toEqual([null]);
    sit(a, 'slots-1');
    a.disconnect();
    expect(b.last('tableUpdate')!.table.occupants).toEqual([null]);
  });
});

describe("Hold'em table", () => {
  function startHeadsUp() {
    const a = player('Ann');
    const b = player('Ben');
    sit(a, 'poker-1');
    sit(b, 'poker-1');
    advance(HOLDEM_TIMING.startDelayMs);
    return { a, b };
  }

  it('deals a hand once two players sit, hiding opponents’ cards', () => {
    const { a, b } = startHeadsUp();
    const va = hand(a, 'poker-1');
    expect(va.phase).toBe('playing');
    const meA = va.players.find((p) => p.id === a.session.id)!;
    const themA = va.players.find((p) => p.id === b.session.id)!;
    expect(meA.hole.every((c: unknown) => typeof c === 'string')).toBe(true);
    expect(themA.hole).toEqual([null, null]);
    expect(JSON.stringify(va)).not.toContain('"deck"');
    expect(va.fairness.commitment).toMatch(/^[0-9a-f]{64}$/);
    expect(va.fairness.seed).toBeNull();
  });

  it('moves chips onto the table and pays them back after the hand', () => {
    const { a, b } = startHeadsUp();
    expect(a.session.chips + b.session.chips).toBe(0); // all in play
    const toAct = hand(a, 'poker-1').toAct === a.session.id ? a : b;
    act(toAct, 'poker-1', { game: 'holdem', action: { type: 'fold' } });
    const v = hand(a, 'poker-1');
    expect(v.phase).toBe('result');
    expect(a.session.chips + b.session.chips).toBe(2000);
    expect(a.last('wallet')).toMatchObject({ chips: a.session.chips });
    // The seed is revealed and matches the commitment shown before the deal,
    // and replaying it reproduces every card this player saw.
    expect(sha256(v.fairness.seed!)).toBe(v.fairness.commitment);
    expect(
      replayHoldem({
        seed: v.fairness.seed!,
        players: v.players,
        dealerId: v.dealerId,
        board: v.board,
      }).ok,
    ).toBe(true);
  });

  it('only offers buttons to the player whose turn it is', () => {
    const { a, b } = startHeadsUp();
    const turn = hand(a, 'poker-1').toAct;
    const [mine, theirs] = turn === a.session.id ? [a, b] : [b, a];
    expect(hand(mine, 'poker-1').legal).toMatchObject({ canCall: true });
    expect(hand(theirs, 'poker-1').legal).toBeNull();
    act(theirs, 'poker-1', { game: 'holdem', action: { type: 'check' } });
    expect(theirs.last('error')?.message).toMatch(/not your turn/);
  });

  it('auto-acts when the turn timer runs out', () => {
    const { a } = startHeadsUp();
    advance(HOLDEM_TIMING.turnMs);
    // Facing the big blind, the timed-out player folds and the hand ends.
    expect(hand(a, 'poker-1').phase).toBe('result');
  });

  it('folds a player who walks away mid-hand and still pays them their stack', () => {
    const { a, b } = startHeadsUp();
    // The player whose turn it is walks away (anyone else is folded when their turn comes).
    const [leaver, stayer] = hand(a, 'poker-1').toAct === a.session.id ? [a, b] : [b, a];
    leaver.send({ type: 'stand' });
    const v = hand(stayer, 'poker-1');
    expect(v.phase).toBe('result');
    expect(a.session.chips + b.session.chips).toBe(2000);
  });

  it('starts the next hand automatically', () => {
    const { a, b } = startHeadsUp();
    const toAct = hand(a, 'poker-1').toAct === a.session.id ? a : b;
    act(toAct, 'poker-1', { game: 'holdem', action: { type: 'fold' } });
    advance(HOLDEM_TIMING.showResultMs);
    expect(hand(a, 'poker-1')).toMatchObject({ phase: 'playing', handNumber: 2 });
  });
});

/** With an ace up, turn insurance down (if it's yours to decide), and return the view. */
function declineInsurance(c: FakeClient, table: 'blackjack-1'): BlackjackView {
  if (view(c, table).insurance?.pending.includes(c.session.id))
    act(c, table, { game: 'blackjack', action: { type: 'noInsurance' } });
  return view(c, table);
}

describe('Blackjack table', () => {
  it('starts as soon as every seated player has bet, and settles chips', () => {
    const a = player('Ann');
    sit(a, 'blackjack-1');
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 50 } });
    let v = view(a, 'blackjack-1');
    // The deal goes round one card at a time: nobody acts until it's out.
    expect(v.phase).toBe('playing');
    expect(v.players[0]!.hands[0]!.cards).toHaveLength(1);
    expect(v.dealer).toHaveLength(0);
    expect(v.legal).toBeNull();
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'stand' } });
    expect(a.last('error')?.message).toMatch(/Wait for your cards/);
    advance(BLACKJACK_TIMING.dealMs);
    expect(view(a, 'blackjack-1').dealer).toHaveLength(1);
    advance(BLACKJACK_TIMING.dealMs * 3);
    v = view(a, 'blackjack-1');
    expect(v.players[0]!.hands[0]!.cards).toHaveLength(2);
    expect(v.dealer).toHaveLength(2);
    expect(v.dealer[1]).toBeNull(); // hole card hidden
    expect(a.session.chips).toBe(950);
    v = declineInsurance(a, 'blackjack-1');
    if (v.legal) {
      act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'stand' } });
      // The dealer plays out the hand before anything's paid.
      v = view(a, 'blackjack-1');
      expect(v.phase).toBe('playing');
      expect(v.players[0]!.hands[0]!.outcome).toBeNull();
      expect(a.session.chips).toBe(950);
    }
    advance(BLACKJACK_TIMING.flipMs);
    expect(view(a, 'blackjack-1').dealer[1]).not.toBeNull(); // flipped
    for (let i = 0; i < 10 && view(a, 'blackjack-1').phase === 'playing'; i++)
      advance(BLACKJACK_TIMING.drawMs);
    v = view(a, 'blackjack-1');
    expect(v.phase).toBe('result');
    const hand = v.players[0]!.hands[0]!;
    expect(a.session.chips).toBe(950 + hand.payout);
    expect(sha256(v.fairness.seed!)).toBe(v.fairness.commitment);
    const cards = [
      ...v.players.flatMap((p) => p.hands.flatMap((h) => h.cards)),
      ...v.dealer.map((c) => c!),
    ];
    expect(replayBlackjack({ seed: v.fairness.seed!, cards }).ok).toBe(true);
  });

  it('takes a Perfect Pairs side bet with the main bet, and settles both', () => {
    const a = player('Pip');
    sit(a, 'blackjack-1');
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 50, pairs: 60 } });
    expect(a.last('error')?.message).toMatch(/up to your main bet/);
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 50, pairs: 20 } });
    let v = view(a, 'blackjack-1');
    expect(v.phase).toBe('playing');
    expect(a.session.chips).toBe(930); // both bets on the felt
    expect(v.players[0]!.pairs).toMatchObject({ bet: 20, result: null, payout: 0 });
    advance(BLACKJACK_TIMING.dealMs * 4);
    declineInsurance(a, 'blackjack-1');
    for (let i = 0; i < 10 && view(a, 'blackjack-1').legal; i++)
      act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'stand' } });
    for (let i = 0; i < 12 && view(a, 'blackjack-1').phase === 'playing'; i++)
      advance(BLACKJACK_TIMING.drawMs);
    v = view(a, 'blackjack-1');
    expect(v.phase).toBe('result');
    const me = v.players[0]!;
    const [c1, c2] = me.hands[0]!.cards;
    const paired = c1![0] === c2![0];
    expect(me.pairs!.result !== null).toBe(paired);
    expect(me.pairs!.payout).toBe(
      paired ? 20 * ({ mixed: 7, colored: 13, perfect: 26 } as const)[me.pairs!.result!] : 0,
    );
    expect(a.session.chips).toBe(930 + me.hands[0]!.payout + me.pairs!.payout);
  });

  it('takes a 21+3 side bet, settled on your two cards and the dealer’s up card', () => {
    const a = player('Tri');
    sit(a, 'blackjack-1');
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 50, threes: 51 } });
    expect(a.last('error')?.message).toMatch(/up to your main bet/);
    act(a, 'blackjack-1', {
      game: 'blackjack',
      action: { type: 'bet', amount: 50, pairs: 10, threes: 20 },
    });
    expect(a.session.chips).toBe(920); // all three on the felt
    advance(BLACKJACK_TIMING.dealMs * 4);
    declineInsurance(a, 'blackjack-1');
    for (let i = 0; i < 10 && view(a, 'blackjack-1').legal; i++)
      act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'stand' } });
    for (let i = 0; i < 12 && view(a, 'blackjack-1').phase === 'playing'; i++)
      advance(BLACKJACK_TIMING.drawMs);
    const v = view(a, 'blackjack-1');
    expect(v.phase).toBe('result');
    const me = v.players[0]!;
    const [c1, c2] = me.hands[0]!.cards.map((c) => parseCards(c)[0]!);
    const kind = blackjack.threesKind(c1!, c2!, parseCards(v.dealer[0]!)[0]!);
    expect(me.threes!.result).toBe(kind);
    expect(me.threes!.payout).toBe(kind ? 20 * (blackjack.THREES_PAYS[kind] + 1) : 0);
    expect(a.session.chips).toBe(920 + me.hands[0]!.payout + me.pairs!.payout + me.threes!.payout);
  });

  it('offers insurance with an ace up, for half the bet, and pays it 2:1 on a dealer blackjack', () => {
    // Deal until the dealer shows an ace.
    for (let round = 0; round < 300; round++) {
      server = new GameServer({ now: () => time, startingChips: 1000 });
      const a = player(`Ins${round}`);
      sit(a, 'blackjack-1');
      act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 50 } });
      advance(BLACKJACK_TIMING.dealMs * 4);
      let v = view(a, 'blackjack-1');
      if (!v.dealer[0]?.startsWith('A')) continue;
      // Nobody plays until it's decided; it costs half the bet.
      expect(v.insurance).toEqual({ pending: [a.session.id], cost: 25 });
      expect(v.legal).toBeNull();
      act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'insure' } });
      expect(a.session.chips).toBe(925);
      for (let i = 0; i < 10 && view(a, 'blackjack-1').legal; i++)
        act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'stand' } });
      for (let i = 0; i < 12 && view(a, 'blackjack-1').phase === 'playing'; i++)
        advance(BLACKJACK_TIMING.drawMs);
      v = view(a, 'blackjack-1');
      expect(v.phase).toBe('result');
      const me = v.players[0]!;
      const dealerBlackjack = v.dealer.length === 2 && v.dealerTotal === 21;
      expect(me.insurance).toEqual({ bet: 25, payout: dealerBlackjack ? 75 : 0 });
      expect(a.session.chips).toBe(925 + me.hands[0]!.payout + me.insurance!.payout);
      return;
    }
    throw new Error('never dealt an ace up');
  });

  it('turns insurance down for you if you let the clock run out', () => {
    for (let round = 0; round < 300; round++) {
      server = new GameServer({ now: () => time, startingChips: 1000 });
      const a = player(`Slow${round}`);
      sit(a, 'blackjack-1');
      act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 50 } });
      advance(BLACKJACK_TIMING.dealMs * 4);
      if (!view(a, 'blackjack-1').insurance) continue;
      advance(BLACKJACK_TIMING.turnMs);
      const v = view(a, 'blackjack-1');
      expect(v.insurance).toBeNull();
      expect(v.players[0]!.insurance).toBeNull();
      expect(a.session.chips).toBeLessThanOrEqual(950 + 125); // only the main bet in play
      return;
    }
    throw new Error('never dealt an ace up');
  });

  it('tells you when your turn opens, right after the last card lands', () => {
    // Deal until the player gets a hand that's not an instant blackjack.
    for (let round = 0; round < 20; round++) {
      // A fresh table each time, so the last deal's round can't overlap this one.
      server = new GameServer({ now: () => time, startingChips: 1000 });
      const a = player(`Turn${round}`);
      sit(a, 'blackjack-2');
      act(a, 'blackjack-2', { game: 'blackjack', action: { type: 'bet', amount: 100 } });
      advance(BLACKJACK_TIMING.dealMs * 3);
      // Every card is out, but the dealer's hand is still moving.
      expect(view(a, 'blackjack-2').legal).toBeNull();
      a.clear();
      advance(BLACKJACK_TIMING.dealMs);
      // Without being asked, the table tells the player it's their turn. (If
      // nothing new arrives, the round was settled at the deal, by a natural or
      // the dealer's blackjack: there's no turn to take, so deal again.)
      const fresh = a.received('tableState').some((m) => m.tableId === 'blackjack-2');
      const v = fresh ? view(a, 'blackjack-2') : null;
      // Get up (after reading: leaving sends a new state of its own), for the next deal.
      a.send({ type: 'stand' });
      if (!v) continue;
      // A natural blackjack has no turn to take: deal again.
      const hand = v.players.find((p) => p.id === a.session.id)?.hands[0];
      const natural = hand?.cards.length === 2 && hand.total === 21;
      // Nor if the dealer, showing an ace or a ten, turns out to hold blackjack.
      const dealerBlackjack = v.turn === null && /^[AKQJT]/.test(v.dealer[0] ?? '');
      if (v.phase === 'playing' && v.dealer[1] === null && !natural && !dealerBlackjack) {
        expect(v.legal).not.toBeNull();
        return;
      }
    }
    throw new Error('never dealt a playable hand');
  });

  it('validates bets', () => {
    const a = player('Ann');
    sit(a, 'blackjack-1');
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 5 } });
    expect(a.last('error')?.message).toMatch(/Bets are 10 to 500/);
    a.session.chips = 30;
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 40 } });
    expect(a.last('error')?.code).toBe('insufficient_chips');
  });

  it('waits for the betting timer when not everyone has bet', () => {
    const a = player('Ann');
    const b = player('Ben');
    sit(a, 'blackjack-1');
    sit(b, 'blackjack-1');
    act(a, 'blackjack-1', { game: 'blackjack', action: { type: 'bet', amount: 20 } });
    expect(view(a, 'blackjack-1').phase).toBe('betting');
    advance(12_000);
    expect(['playing', 'result']).toContain(view(a, 'blackjack-1').phase);
    expect(view(a, 'blackjack-1').players.map((p) => p.id)).toEqual([a.session.id]);
  });
});

describe('Roulette table', () => {
  it('takes bets, spins after the timer, and pays winners', () => {
    const a = player('Ann');
    sit(a, 'roulette-1');
    const commitment = view(a, 'roulette-1').fairness.commitment;
    act(a, 'roulette-1', {
      game: 'roulette',
      action: {
        type: 'bets',
        bets: [
          { type: 'red', amount: 100 },
          { type: 'straight', number: 7, amount: 10 },
        ],
      },
    });
    expect(a.session.chips).toBe(890);
    advance(ROULETTE_TIMING.bettingMs);
    const v = view(a, 'roulette-1');
    expect(v.phase).toBe('result');
    expect(a.session.chips).toBe(890 + v.lastResult!.returned[a.session.id]!);
    expect(v.lastResult!.commitment).toBe(commitment);
    expect(sha256(v.lastResult!.seed)).toBe(commitment);
    expect(replayRoulette({ seed: v.lastResult!.seed, number: v.lastResult!.number }).ok).toBe(
      true,
    );

    act(a, 'roulette-1', {
      game: 'roulette',
      action: { type: 'bets', bets: [{ type: 'odd', amount: 1 }] },
    });
    expect(a.last('error')?.message).toMatch(/No more bets/);
    advance(ROULETTE_TIMING.showResultMs);
    expect(view(a, 'roulette-1').phase).toBe('betting');
    expect(view(a, 'roulette-1').fairness.commitment).not.toBe(commitment);
  });

  it('refuses bets you cannot afford', () => {
    const a = player('Ann');
    sit(a, 'roulette-1');
    a.session.chips = 300;
    act(a, 'roulette-1', {
      game: 'roulette',
      action: { type: 'bets', bets: [{ type: 'black', amount: 400 }] },
    });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    expect(a.session.chips).toBe(300);
  });
});

describe('Slot machine', () => {
  it('spins instantly and proves the result was committed in advance', () => {
    const a = player('Ann');
    sit(a, 'slots-1');
    const committed = view(a, 'slots-1').fairness.nextCommitment;
    act(a, 'slots-1', { game: 'slots', action: { type: 'spin', bet: 10 } });
    const v = view(a, 'slots-1');
    expect(a.session.chips).toBe(1000 - 10 + v.lastResult!.payout);
    expect(sha256(v.lastResult!.seed)).toBe(committed);
    expect(replaySlots({ seed: v.lastResult!.seed, stops: v.lastResult!.stops }).ok).toBe(true);
    expect(v.fairness.nextCommitment).not.toBe(committed);
  });

  it('enforces the spin cooldown', () => {
    const a = player('Ann');
    sit(a, 'slots-1');
    act(a, 'slots-1', { game: 'slots', action: { type: 'spin', bet: 10 } });
    act(a, 'slots-1', { game: 'slots', action: { type: 'spin', bet: 10 } });
    expect(a.last('error')?.message).toMatch(/still spinning/);
    time += 1200;
    act(a, 'slots-1', { game: 'slots', action: { type: 'spin', bet: 10 } });
    expect(view(a, 'slots-1').lastResult).toBeDefined();
  });
});

describe('Prize wheel', () => {
  /** The wheels are upstairs, on the Games Floor. */
  function atWheel(c: FakeClient, id = 'wheel-1'): void {
    walkTo(c, id);
    c.session.x -= 1.5;
    c.session.level = 1;
    c.send({ type: 'sit', tableId: id });
  }

  it('pays bet × the slice it stops on, from a seed committed in advance', () => {
    const a = player('Ann');
    atWheel(a);
    expect(a.session.tableId).toBe('wheel-1');
    const committed = view(a, 'wheel-1').fairness.nextCommitment;
    act(a, 'wheel-1', { game: 'wheel', action: { type: 'spin', bet: 50 } });
    const r = view(a, 'wheel-1').lastResult!;
    expect(r.payout).toBe(Math.floor(50 * r.multiplier + 1e-9));
    expect(a.session.chips).toBe(1000 - 50 + r.payout);
    expect(sha256(r.seed)).toBe(committed);
    expect(replayWheel({ seed: r.seed, slice: r.slice }).ok).toBe(true);
    expect(replayWheel({ seed: r.seed, slice: (r.slice + 1) % 24 }).ok).toBe(false);
  });

  it('lets the wheel stop before it can be spun again, and keeps to the stakes', () => {
    const a = player('Ann');
    atWheel(a);
    act(a, 'wheel-1', { game: 'wheel', action: { type: 'spin', bet: 10 } });
    act(a, 'wheel-1', { game: 'wheel', action: { type: 'spin', bet: 10 } });
    expect(a.last('error')?.message).toMatch(/still turning/);
    time += WHEEL_SPIN_MS;
    act(a, 'wheel-1', { game: 'wheel', action: { type: 'spin', bet: 5 } });
    expect(a.last('error')?.message).toMatch(/10 to 250/);
  });
});

describe('Plinko', () => {
  function atBoard(c: FakeClient, id = 'plinko-1'): void {
    walkTo(c, id);
    c.session.x -= 1.5;
    c.session.level = 1;
    c.send({ type: 'sit', tableId: id });
  }

  it('pays bet × the pocket its bounces lead to, from a seed committed in advance', () => {
    const a = player('Ann');
    atBoard(a);
    expect(a.session.tableId).toBe('plinko-1');
    const committed = view(a, 'plinko-1').fairness.nextCommitment;
    act(a, 'plinko-1', { game: 'plinko', action: { type: 'drop', bet: 40 } });
    const r = view(a, 'plinko-1').drops.at(-1)!;
    expect(r.pocket).toBe(r.path.filter((b) => b === 1).length);
    expect(r.payout).toBe(Math.floor(40 * r.multiplier + 1e-9));
    expect(a.session.chips).toBe(1000 - 40 + r.payout);
    expect(sha256(r.seed)).toBe(committed);
    expect(replayPlinko({ seed: r.seed, path: r.path }).ok).toBe(true);
    const bent = r.path.map((b, i) => (i === 0 ? 1 - b : b));
    expect(replayPlinko({ seed: r.seed, path: bent }).ok).toBe(false);
  });

  it('drops a few chips a second, each with its own seed, keeping the last ten', () => {
    const a = player('Ann');
    atBoard(a);
    act(a, 'plinko-1', { game: 'plinko', action: { type: 'drop', bet: 1 } });
    act(a, 'plinko-1', { game: 'plinko', action: { type: 'drop', bet: 1 } });
    expect(a.last('error')?.message).toMatch(/One chip at a time/);
    for (let i = 0; i < 12; i++) {
      time += plinko.PLINKO_GAP_MS;
      act(a, 'plinko-1', { game: 'plinko', action: { type: 'drop', bet: 1 } });
    }
    const drops = view(a, 'plinko-1').drops;
    expect(drops).toHaveLength(plinko.PLINKO_RECENT);
    expect(new Set(drops.map((d) => d.seed)).size).toBe(plinko.PLINKO_RECENT);
    time += plinko.PLINKO_GAP_MS;
    act(a, 'plinko-1', { game: 'plinko', action: { type: 'drop', bet: 500 } });
    expect(a.last('error')?.message).toMatch(/1 to 100/);
  });
});

describe('per-table stakes', () => {
  it('uses each Hold’em table’s blinds', () => {
    const a = player('Ann');
    const b = player('Ben');
    sit(a, 'poker-2');
    sit(b, 'poker-2');
    advance(HOLDEM_TIMING.startDelayMs);
    const v = hand(a, 'poker-2');
    expect(v.blinds).toEqual({ smallBlind: 25, bigBlind: 50 });
    expect(v.players.map((p) => p.committed).sort((x: number, y: number) => x - y)).toEqual([
      25, 50,
    ]);
  });

  it('caps the Hold’em buy-in and keeps the rest in your wallet', () => {
    const a = player('Ann');
    const b = player('Ben');
    a.session.chips = 3000;
    sit(a, 'poker-1'); // max buy-in 1,000
    sit(b, 'poker-1');
    advance(HOLDEM_TIMING.startDelayMs);
    expect(a.session.chips).toBe(2000);
    const me = hand(a, 'poker-1').players.find((p) => p.id === a.session.id)!;
    expect(me.stack + me.committed).toBe(1000);
    const toAct = hand(a, 'poker-1').toAct === a.session.id ? a : b;
    act(toAct, 'poker-1', { game: 'holdem', action: { type: 'fold' } });
    expect(a.session.chips + b.session.chips).toBe(4000);
  });

  it('enforces high-limit blackjack minimums', () => {
    const a = player('Ann');
    sit(a, 'blackjack-2');
    act(a, 'blackjack-2', { game: 'blackjack', action: { type: 'bet', amount: 50 } });
    expect(a.last('error')?.message).toMatch(/100 to 5000/);
    act(a, 'blackjack-2', { game: 'blackjack', action: { type: 'bet', amount: 200 } });
    expect(['playing', 'result']).toContain(view(a, 'blackjack-2').phase);
  });

  it('limits each roulette bet', () => {
    const a = player('Ann');
    sit(a, 'roulette-1');
    act(a, 'roulette-1', {
      game: 'roulette',
      action: { type: 'bets', bets: [{ type: 'red', amount: 501 }] },
    });
    expect(a.last('error')?.message).toMatch(/1 to 500/);
    expect(a.session.chips).toBe(1000);
  });

  it('gives penny and high-limit slots different ranges', () => {
    const a = player('Ann');
    sit(a, 'slots-1');
    act(a, 'slots-1', { game: 'slots', action: { type: 'spin', bet: 100 } });
    expect(a.last('error')?.message).toMatch(/1 to 50/);
    a.send({ type: 'stand' });
    sit(a, 'slots-3');
    act(a, 'slots-3', { game: 'slots', action: { type: 'spin', bet: 5 } });
    expect(a.last('error')?.message).toMatch(/10 to 500/);
  });
});
