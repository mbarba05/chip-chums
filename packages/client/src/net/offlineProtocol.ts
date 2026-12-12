/** Messages between the page and the offline server's Web Worker. */
import type { MemorySnapshot } from '@chip-chums/server/offline';

export type ToWorker =
  | { type: 'start'; snapshot: MemorySnapshot | null }
  | { type: 'message'; text: string }
  | { type: 'stop' };

export type FromWorker =
  | { type: 'message'; text: string }
  | { type: 'close'; code: number; reason: string }
  | { type: 'save'; snapshot: MemorySnapshot };
