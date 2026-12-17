/**
 * Dealers: a critter behind every table in a visor and bow tie. They're only
 * for show (the server runs the game); each one watches its table's state and
 * deals, spins or rakes in chips when something happens there.
 */
import { SPECIES, craps, dealerSpot, type TableLayout, type TableView } from '@chip-chums/shared';
import type * as THREE from 'three';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterRig, type Gesture } from '../characters/character';

export interface DealerCue {
  gesture?: Gesture;
  line?: string;
}

const cardCount = (v: Extract<TableView, { game: 'blackjack' }>['state']) =>
  v.dealer.length +
  v.players.reduce((n, p) => n + p.hands.reduce((m, h) => m + h.cards.length, 0), 0);

/** What a dealer does when their table goes from `prev` to `next` (pure, for testing). */
export function dealerCue(prev: TableView | undefined, next: TableView): DealerCue | null {
  if (prev && prev.game !== next.game) prev = undefined;
  switch (next.game) {
    case 'holdem': {
      const p = prev?.game === 'holdem' ? prev.state : undefined;
      const n = next.state;
      if (n.phase === 'waiting') return null;
      const newHand = !p || p.phase === 'waiting' || p.handNumber !== n.handNumber;
      if (n.phase === 'playing' && newHand)
        return { gesture: 'deal', line: 'Shuffle up and deal!' };
      if (n.phase === 'playing' && p?.phase === 'playing' && n.board.length > p.board.length)
        return { gesture: 'deal' };
      if (n.phase === 'result' && p?.phase === 'playing') return { gesture: 'collect' };
      return null;
    }
    case 'blackjack': {
      const p = prev?.game === 'blackjack' ? prev.state : undefined;
      const n = next.state;
      if (n.phase === 'betting' && p && p.phase !== 'betting') return { line: 'Place your bets!' };
      if (n.phase === 'playing' && p?.phase !== 'playing') return { gesture: 'deal' };
      // The players are done: the dealer turns over the hole card.
      if (p && p.dealer[1] === null && n.dealer[1] && n.dealerTotal !== null)
        return { gesture: 'deal', line: `Dealer has ${n.dealerTotal}` };
      if (n.phase === 'playing' && p?.phase === 'playing' && cardCount(n) > cardCount(p))
        return { gesture: 'deal' };
      if (n.phase === 'result' && p?.phase === 'playing') return { gesture: 'collect' };
      return null;
    }
    case 'roulette': {
      const p = prev?.game === 'roulette' ? prev.state : undefined;
      const n = next.state;
      const spun = n.lastResult && n.lastResult.seed !== p?.lastResult?.seed;
      if (p && spun) return { gesture: 'spin', line: 'No more bets!' };
      if (n.phase === 'betting' && p?.phase === 'result') return { line: 'Place your bets!' };
      return null;
    }
    case 'craps': {
      const p = prev?.game === 'craps' ? prev.state : undefined;
      const n = next.state;
      const r = n.lastRoll;
      if (p && r && r.commitment !== p.lastRoll?.commitment)
        return { gesture: 'collect', line: craps.callRoll(r.dice, r.point) };
      if (
        n.phase === 'betting' &&
        p?.phase === 'rolling' &&
        n.point === null &&
        p.lastRoll?.sevenOut
      )
        return { line: 'New shooter coming out!' };
      return null;
    }
    case 'horses': {
      const p = prev?.game === 'horses' ? prev.state : undefined;
      const n = next.state;
      if (!p) return null;
      if (n.run && !p.run) return { line: 'And they’re off!' };
      if (n.returned && !p.returned && n.run)
        return { gesture: 'collect', line: `${n.field[n.run.order[0]!]!.name} wins it!` };
      if (n.race !== p.race) return { line: 'Bets are open for the next race!' };
      return null;
    }
    case 'slots':
    case 'wheel':
    case 'plinko':
      return null;
  }
}

/** A different critter at every table, picked from the table's position in the layout. */
const FURS = ['#9aa0b5', '#a8743f', '#ff9f3a', '#f5f0e6', '#4b4b5e', '#e8b4c8', '#c97a4a'];
const VESTS = ['#8a2340', '#24163a', '#1f5f6f'];

export class Dealer {
  readonly rig: CharacterRig;
  private view: TableView | undefined;
  private readonly phase: number;

  constructor(
    readonly table: TableLayout,
    index: number,
    parent: THREE.Object3D,
  ) {
    const spot = dealerSpot(table)!;
    this.rig = buildCharacter({
      species: SPECIES[(index * 2 + 1) % SPECIES.length]!,
      fur: FURS[index % FURS.length]!,
      outfit: VESTS[index % VESTS.length]!,
      accessories: ['dealerVisor', 'bowTie'],
    });
    this.rig.root.name = `dealer-${table.id}`;
    this.rig.root.position.set(spot.x, 0, spot.z);
    this.rig.root.rotation.y = spot.rotY;
    parent.add(this.rig.root);
    this.phase = index * 1.7;
  }

  /** The table's state changed: deal, spin or rake in chips if that calls for it. */
  react(view: TableView, time: number): void {
    const cue = dealerCue(this.view, view);
    this.view = view;
    if (cue?.gesture) this.rig.gesture(cue.gesture, time);
    if (cue?.line) showBubble(this.rig.root, { text: cue.line });
  }

  update(time: number): void {
    this.rig.animate(time, 0);
    // Glance around the table now and then.
    this.rig.head.rotation.y += Math.sin(time * 0.45 + this.phase) * 0.35;
  }
}
