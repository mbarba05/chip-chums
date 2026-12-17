import type { TableLayout } from '@chip-chums/shared';
import type { Lobby } from '../lobby';
import { BlackjackTable } from './blackjackTable';
import { CrapsTable } from './crapsTable';
import { HoldemTable } from './holdemTable';
import { RouletteTable } from './rouletteTable';
import { SlotsTable } from './slotsTable';
import type { Table } from './table';
import { WheelTable } from './wheelTable';
import { PlinkoTable } from './plinkoTable';
import { HorsesTable } from './horsesTable';

export function createTable(layout: TableLayout, lobby: Lobby, now: () => number): Table {
  switch (layout.game) {
    case 'holdem':
      return new HoldemTable(layout, lobby, now);
    case 'blackjack':
      return new BlackjackTable(layout, lobby, now);
    case 'roulette':
      return new RouletteTable(layout, lobby, now);
    case 'slots':
      return new SlotsTable(layout, lobby, now);
    case 'craps':
      return new CrapsTable(layout, lobby, now);
    case 'wheel':
      return new WheelTable(layout, lobby, now);
    case 'plinko':
      return new PlinkoTable(layout, lobby, now);
    case 'horses':
      return new HorsesTable(layout, lobby, now);
  }
}
