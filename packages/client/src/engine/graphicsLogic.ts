/** The graphics choices in the settings panel, and what each one costs (unit-tested). */

/** 'high' and 'low' are the realistic look; 'cartoon' is the old one. */
export type Graphics = 'high' | 'low' | 'cartoon';
export const GRAPHICS: Graphics[] = ['high', 'low', 'cartoon'];
export const GRAPHICS_LABELS: Record<Graphics, string> = {
  high: 'High',
  low: 'Low (faster)',
  cartoon: 'Old look',
};

/** What the realistic look spends at each setting. */
export interface Detail {
  /** How many lamps indoors, and street lamps, shine at once. */
  roomLamps: number;
  streetLamps: number;
  /** The soft glow round neon and lamps. */
  glow: boolean;
  /** Smoothing of jagged edges (samples per pixel). */
  samples: number;
  shadowSize: number;
  /** Redraw the shadows every this many frames. */
  shadowEvery: number;
  /** Soft shade where things meet (engine/contactShadows.ts). */
  contactShadows: boolean;
  /** Animals near you have coats of fur. */
  fur: boolean;
}
export const DETAIL: Record<Exclude<Graphics, 'cartoon'>, Detail> = {
  high: {
    roomLamps: 12,
    streetLamps: 7,
    glow: true,
    samples: 4,
    shadowSize: 2048,
    shadowEvery: 1,
    contactShadows: true,
    fur: true,
  },
  low: {
    roomLamps: 5,
    streetLamps: 3,
    glow: false,
    samples: 2,
    shadowSize: 1024,
    shadowEvery: 2,
    contactShadows: false,
    fur: false,
  },
};

/** Pixels drawn per screen pixel (each way): low draws fewer, and stretches them. */
export function pixelRatio(graphics: Graphics, device: number): number {
  return graphics === 'low' ? Math.min(device, 1) * 0.8 : Math.min(device, 2);
}

const STORAGE_KEY = 'chipChums.look';

export function parseGraphics(saved: string | null): Graphics {
  return GRAPHICS.includes(saved as Graphics) ? (saved as Graphics) : 'high';
}

export function loadGraphics(): Graphics {
  try {
    return parseGraphics(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'high'; // no storage
  }
}

export function saveGraphics(graphics: Graphics): void {
  try {
    localStorage.setItem(STORAGE_KEY, graphics);
  } catch {
    // It just won't be remembered.
  }
}

const PICKED_KEY = 'chipChums.lookPicked';

/** Did the player pick High in the settings themselves? Then it's never changed for them. */
export function pickedHigh(): boolean {
  try {
    return localStorage.getItem(PICKED_KEY) === 'high';
  } catch {
    return false;
  }
}

export function savePicked(graphics: Graphics): void {
  try {
    localStorage.setItem(PICKED_KEY, graphics);
  } catch {
    // It just won't be remembered.
  }
}

/** Slower than this (frames a second), on average, is too slow. Under 30: some screens stop there. */
const SLOW_FPS = 28;
/** For this long (ms), so one busy moment doesn't count. */
const SLOW_FOR = 10_000;
/** Getting going is always a bit slow: don't count the first few seconds (ms). */
const SETTLE = 5_000;
/** A gap this long (ms) isn't slowness: the tab was hidden, or the computer slept. */
const AWAY = 1_000;

/** Watches how long frames take, and says when the game has been running too slowly for a while. */
export class SlowWatch {
  private settled = 0;
  private time = 0;
  private frames = 0;

  reset(): void {
    this.settled = this.time = this.frames = 0;
  }

  /** Add a frame that took `ms`. True once it's been too slow for too long. */
  add(ms: number): boolean {
    if (ms > AWAY) {
      this.reset();
      return false;
    }
    if (this.settled < SETTLE) {
      this.settled += ms;
      return false;
    }
    this.time += ms;
    this.frames++;
    if (this.time < SLOW_FOR) return false;
    const fps = (this.frames * 1000) / this.time;
    this.time = this.frames = 0;
    return fps < SLOW_FPS;
  }
}
