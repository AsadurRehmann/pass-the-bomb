import { rng } from '../art.ts';

// How a try ended. The task shows its own reaction to it.
export type End = 'won' | 'lost' | null;

// Every task gets a seed and says when it is done or when the player slipped.
// tries counts the slips so far. A second try is shorter, because starting all over
// would cost more time than anyone is given.
export type TaskProps = { seed: number; tries: number; end: End; onDone: () => void; onWrong: () => void };

// The first few numbers from nearby seeds look alike, so throw them away.
export function dice(seed: number) {
  const next = rng(seed);
  next(); next(); next();
  return next;
}
export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  return list.map(value => ({ value, order: random() })).sort((a, b) => a.order - b.order).map(x => x.value);
}

// How far a point is from a box, 0 inside it. Thumbs are wide, so near counts.
export const distance = (x: number, y: number, r: DOMRect) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
