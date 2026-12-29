import type { ComponentType } from 'react';
import type { TaskKind } from '../../../shared/messages.ts';
import { rng } from '../art.ts';
import { Runaway } from './Runaway.tsx';
import { Stroop } from './Stroop.tsx';
import { Terms } from './Terms.tsx';

// Every task gets a seed and says when it is done or when the player slipped.
// After a slip the holding screen shakes and starts it again with a new seed.
export type TaskProps = { seed: number; onDone: () => void; onWrong: () => void };

export const TASKS: Record<TaskKind, ComponentType<TaskProps>> = { runaway: Runaway, stroop: Stroop, terms: Terms };

// The first few numbers from nearby seeds look alike, so throw them away.
export function dice(seed: number) {
  const next = rng(seed);
  next(); next(); next();
  return next;
}
export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  return list.map(value => ({ value, order: random() })).sort((a, b) => a.order - b.order).map(x => x.value);
}
