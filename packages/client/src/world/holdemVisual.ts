/**
 * Draws a Hold'em hand on the 3D table so anyone in the casino can watch:
 * the community cards and pot in the middle, and two cards in front of each
 * player in the hand (face down unless this viewer is allowed to see them).
 */
import type { HoldemView } from '@chip-chums/shared';
import * as THREE from 'three';
import { PALETTE } from '../style/toon';
import { cardParts } from '../ui/cards';
import { cardMesh, chipStack, type TableModel } from './tables';

const FELT_Y = 1.19;

export class HoldemVisual {
  private readonly layer = new THREE.Group();
  private lastKey = '';

  constructor(private readonly model: TableModel) {
    this.layer.name = 'hand';
    model.group.add(this.layer);
  }

  update(view: HoldemView): void {
    // Skip rebuilding when nothing visible changed (e.g. a timer update).
    const key =
      view.phase === 'waiting'
        ? 'waiting'
        : JSON.stringify([view.board, view.pot, view.players.map((p) => [p.id, p.folded, p.hole])]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.clear();
    if (view.phase === 'waiting') return;

    view.board.forEach((card, i) => {
      const { rank, suit } = cardParts(card);
      cardMesh(this.layer, rank, suit, -0.84 + i * 0.42, FELT_Y, 0.15);
    });
    if (view.pot > 0) {
      const chips = Math.min(12, 2 + Math.floor(Math.log2(1 + view.pot / view.blinds.bigBlind)));
      chipStack(this.layer, 1.25, FELT_Y - 0.02, 0.15, chips, PALETTE.gold);
    }

    // Cards in front of each player, between their chair and the middle.
    for (const p of view.players) {
      if (p.folded) continue;
      const seatIndex = view.seats.findIndex((s) => s?.id === p.id);
      const seat = this.model.seats[seatIndex];
      if (!seat) continue;
      const local = this.model.group.worldToLocal(seat.clone());
      const spot = local.multiplyScalar(0.58);
      const facing = Math.atan2(spot.x, spot.z);
      p.hole.forEach((card, i) => {
        const offset = (i - 0.5) * 0.24;
        const x = spot.x + Math.cos(facing) * offset;
        const z = spot.z - Math.sin(facing) * offset;
        const parts = card ? cardParts(card) : { rank: 'back', suit: '' };
        cardMesh(
          this.layer,
          parts.rank,
          parts.suit,
          x,
          FELT_Y + 0.003 * i,
          z,
          facing + (i - 0.5) * 0.15,
        );
      });
    }
  }

  /** Remove everything (e.g. after leaving the lobby). */
  reset(): void {
    this.lastKey = '';
    this.clear();
  }

  /** Geometry and materials are shared and cached, so removing the meshes is enough. */
  private clear(): void {
    this.layer.clear();
  }
}
