/**
 * The mod menu's server side (see shared world/mod.ts): money, moving about, and not getting
 * hurt, for testing. Only the accounts named in MOD_ACCOUNTS get it. The check is here, on
 * every command: the menu on the player's screen is only buttons.
 */
import {
  HOUSES,
  MOD_MAX_BALANCE,
  MOD_PLACES,
  SOBER,
  doorstep,
  forSale,
  houseById,
  type landing,
  type ClientMessage,
  type House,
} from '@chip-chums/shared';
import type { Session } from './session';

export type ModCommand = Extract<ClientMessage, { type: 'mod' }>['command'];

/** Account ids from a comma-separated setting. */
export const modAccounts = (setting: string | undefined): ReadonlySet<string> =>
  new Set((setting ?? '').split(',').flatMap((id) => id.trim() || []));

export interface ModHost {
  refuse(session: Session, why: string): void;
  log(session: Session, chipsDelta: number, cashDelta: number): void;
  /** Why this player can't be moved right now, if they can't. */
  stuck(session: Session): string | null;
  /** Put them somewhere in town (and out of any home they're in). */
  moveTo(session: Session, at: { x: number; z: number; rotY: number; level: number }): void;
  landing(
    session: Session,
    at: { x: number; z: number; level?: number },
  ): ReturnType<typeof landing>;
  heal(session: Session): void;
  /** Tell the lobby how they are (sober now). */
  status(session: Session): void;
  /** Every job open to them again. */
  rested(session: Session): void;
  /** Change the time or the weather, for everyone in the lobby. */
  sky(session: Session, to: Pick<Extract<ModCommand, { op: 'sky' }>, 'hour' | 'weather'>): void;
}

/** On a house's doorstep, facing the door. */
const atDoor = (house: House) => ({ ...doorstep(house, 'door'), rotY: house.rotY + Math.PI });

export class ModTools {
  constructor(
    private readonly accounts: ReadonlySet<string>,
    private readonly host: ModHost,
  ) {}

  allowed(session: Session): boolean {
    const { id } = session.account;
    return !session.isNpc && id !== null && this.accounts.has(id);
  }

  /** Tell a mod (and nobody else) that they are one, and what they have switched on. */
  tell(session: Session): void {
    if (!this.allowed(session)) return;
    session.send({ type: 'modMenu', speed: session.modSpeed, sturdy: session.modSturdy });
  }

  handle(session: Session, c: ModCommand): void {
    const { host } = this;
    if (!this.allowed(session)) return host.refuse(session, 'That’s only for mods');
    switch (c.op) {
      case 'give': {
        const { account } = session;
        const up = (have: number, more = 0) =>
          Math.max(have, Math.min(MOD_MAX_BALANCE, have + more));
        const was = { chips: account.chips, cash: account.cash };
        account.setWallet(up(was.chips, c.chips), up(was.cash, c.cash));
        return host.log(session, account.chips - was.chips, account.cash - was.cash);
      }
      case 'go': {
        const why = host.stuck(session);
        if (why) return host.refuse(session, why);
        const to = this.whereTo(session, c.place);
        if (!to) return host.refuse(session, 'You don’t have a house yet');
        const at = host.landing(session, to);
        if (!at) return host.refuse(session, 'No room to stand there');
        return host.moveTo(session, { ...at, rotY: to.rotY });
      }
      case 'switch':
        if (c.speed !== undefined) session.modSpeed = c.speed;
        if (c.sturdy !== undefined) session.modSturdy = c.sturdy;
        return this.tell(session);
      case 'fixMe':
        host.heal(session);
        session.intoxication = SOBER;
        session.asleepUntil = 0;
        return host.status(session);
      case 'restJobs':
        return host.rested(session);
      case 'sky':
        return host.sky(session, c);
    }
  }

  private whereTo(session: Session, place: Extract<ModCommand, { op: 'go' }>['place']) {
    const mine = houseById(session.account.home?.houseId ?? '');
    if (place === 'home') return mine && atDoor(mine);
    // Any house that isn't yours.
    if (place === 'forsale') return atDoor(HOUSES.find((h) => h !== mine && forSale(h))!);
    return MOD_PLACES[place];
  }
}
