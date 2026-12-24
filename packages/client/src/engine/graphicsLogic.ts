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
}
export const DETAIL: Record<Exclude<Graphics, 'cartoon'>, Detail> = {
  high: { roomLamps: 12, streetLamps: 7, glow: true, samples: 4, shadowSize: 2048, shadowEvery: 1 },
  low: { roomLamps: 5, streetLamps: 3, glow: false, samples: 2, shadowSize: 1024, shadowEvery: 2 },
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
