/**
 * Everyone's drinks, as this client sees them: the glass in each critter's
 * paw (with its liquid level), or the food they're eating (bitten down),
 * the sip or bite animation, and the drunk wobble or nap.
 * The server sends a status when anything changes; between updates, how drunk
 * someone is wears off locally with the same rule the server uses.
 */
import { PIER_STALL, findFood, type DrinkStatus } from '@chip-chums/shared';
import { showBubble } from '../characters/bubble';
import type { CharacterRig } from '../characters/character';
import { buildHeldCone } from '../characters/coneHeld';
import { buildGlass, type DrinkGlass } from '../characters/drinkGlass';
import { buildHeldFood, type HeldFood } from '../characters/foodHeld';
import { bitten, drinkStateAt, sipped } from './drinkLogic';

interface Entry {
  status: DrinkStatus;
  glass: DrinkGlass | null;
  food: HeldFood | null;
  /** The rig the glass hangs on (rigs can be rebuilt). */
  rig: CharacterRig | null;
  nextSnore: number;
}

export class Drinks {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly rigOf: (playerId: string) => CharacterRig | undefined,
    /** Server time now, in ms. */
    private readonly serverNow: () => number,
  ) {}

  status(playerId: string): DrinkStatus | undefined {
    return this.entries.get(playerId)?.status;
  }

  /** What a player's drink status means right now. */
  state(playerId: string) {
    const s = this.status(playerId);
    return s ? drinkStateAt(s, this.serverNow()) : { level: 0, asleep: false, speed: 1 };
  }

  set(playerId: string, status: DrinkStatus, time: number): void {
    const entry = this.entries.get(playerId) ?? {
      status,
      glass: null,
      food: null,
      rig: null,
      nextSnore: 0,
    };
    const before = this.entries.has(playerId) ? entry.status : undefined;
    entry.status = status;
    this.entries.set(playerId, entry);
    const rig = this.rigOf(playerId);
    if (rig && (sipped(before, status) || bitten(before, status))) rig.sip(time);
    this.syncGlass(entry, rig);
  }

  remove(playerId: string): void {
    const entry = this.entries.get(playerId);
    if (entry?.glass || entry?.food) entry.rig?.hold(null);
    this.entries.delete(playerId);
  }

  clear(): void {
    for (const id of [...this.entries.keys()]) this.remove(id);
  }

  /** Per frame: wobble, nap pose, and a snore bubble now and then. */
  update(time: number): void {
    const now = this.serverNow();
    for (const [id, entry] of this.entries) {
      const rig = this.rigOf(id);
      if (!rig) continue;
      if (rig !== entry.rig) this.syncGlass(entry, rig);
      const { level, asleep } = drinkStateAt(entry.status, now);
      rig.setDrunk(level, asleep);
      if (asleep && time >= entry.nextSnore) {
        entry.nextSnore = time + 2.5;
        showBubble(rig.root, { text: '💤' });
      }
    }
  }

  private syncGlass(entry: Entry, rig: CharacterRig | undefined): void {
    const held = entry.status.held;
    const food = entry.status.food;
    if (entry.rig && entry.rig !== rig) entry.rig.hold(null);
    if (food && rig) {
      // Food in the paw instead of a glass.
      entry.glass = null;
      const key = `${food.stall}:${food.item}`;
      if (!entry.food || entry.food.key !== key || entry.rig !== rig) {
        entry.food =
          food.stall === PIER_STALL.id
            ? buildHeldCone(key, food.item)
            : buildHeldFood(key, findFood(food.stall, food.item)?.item?.icon ?? '🍪');
        rig.hold(entry.food.group);
      }
      entry.food.setFill(food.fill);
      entry.rig = rig;
      return;
    }
    if (entry.food) {
      rig?.hold(null);
      entry.food = null;
    }
    if (!held || !rig) {
      if (entry.glass) rig?.hold(null);
      entry.glass = null;
      entry.rig = rig ?? null;
      return;
    }
    if (!entry.glass || entry.glass.drink !== held.drink || entry.rig !== rig) {
      entry.glass = buildGlass(held.drink);
      rig.hold(entry.glass.group);
    }
    entry.glass.setFill(held.fill);
    entry.rig = rig;
  }
}
