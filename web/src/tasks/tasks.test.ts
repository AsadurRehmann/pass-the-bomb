import { describe, expect, it, vi } from 'vitest';
import { MIN_WINDOW_MS, WINDOW_MS } from '../../../shared/constants.ts';
import { route } from '../route.ts';
import { order } from './Feed.tsx';
import { TASKS } from './index.ts';
import { questions } from './Stroop.tsx';
import { contract } from './Terms.tsx';
import { bundles } from './Wires.tsx';

// These need a browser. The puzzles do not.
vi.mock('../sound.ts', () => ({ noises: {}, squeak: () => {} }));
vi.mock('../parts.tsx', () => ({ Art: () => null, Bomb: () => null, reducedMotion: () => true }));

const seeds = Array.from({ length: 500 }, (_, i) => i * 977 + 1);
const each = (check: (seed: number, tries: number) => void) => { for (const seed of seeds) for (const tries of [0, 1]) check(seed, tries); };

describe('every task can be solved, whatever the seed', () => {
  it('ink trap: two different answers, one of them right, never the same ink twice running', () => each((seed, tries) => {
    const { rounds, swapIn } = questions(seed, tries);
    expect(rounds).toHaveLength(tries ? 1 : 2);
    for (const r of rounds) {
      expect(r.ink).not.toBe(r.word);
      expect([...r.answers].sort()).toEqual([r.ink, r.word].sort());
    }
    if (rounds[1]) expect(rounds[1].ink).not.toBe(rounds[0]!.ink);
    expect(rounds[swapIn]).toBeDefined(); // the buttons swap in exactly one of them
  }));

  it('wires: exactly one of three is safe to cut', () => each((seed, tries) => {
    for (const { ink, wires } of bundles(seed, tries)) {
      expect(wires).toHaveLength(3);
      expect(wires.filter(w => w.ink !== ink)).toHaveLength(1);
    }
  }));

  it('feeding: the wanted food is on the plate, and never the same one twice', () => each((seed, tries) => {
    const { plate, wants } = order(seed, tries);
    expect(new Set(plate).size).toBe(3);
    expect(new Set(wants).size).toBe(wants.length);
    for (const w of wants) expect(plate).toContain(w);
  }));

  it('terms: one fake comes before the real button, and no clause is repeated', () => each(seed => {
    const c = contract(seed);
    expect(c.fakeAt).toBeLessThan(c.agreeAt);
    expect(c.agreeAt).toBeLessThan(c.clauses.length);
    expect(c.fake).not.toBe('I agree');
    expect(new Set(c.clauses).size).toBe(c.clauses.length);
  }));

  it('the right answer is not always in the same place', () => {
    const left = seeds.filter(s => questions(s, 0).rounds[0]!.answers[0] === questions(s, 0).rounds[0]!.ink).length;
    expect(left / seeds.length).toBeGreaterThan(0.4);
    expect(left / seeds.length).toBeLessThan(0.6);
    const spots = [0, 1, 2].map(i => seeds.filter(s => bundles(s, 0)[0]!.wires[i]!.ink !== bundles(s, 0)[0]!.ink).length / seeds.length);
    for (const share of spots) expect(share).toBeGreaterThan(0.25);
  });
});

it('every task the server deals has a screen, and its windows make sense', () => {
  expect(Object.keys(TASKS).sort()).toEqual(Object.keys(WINDOW_MS).sort());
  for (const kind of Object.keys(TASKS) as (keyof typeof TASKS)[]) {
    expect(MIN_WINDOW_MS[kind]).toBeGreaterThanOrEqual(4_000); // the owner's floor
    expect(WINDOW_MS[kind]).toBeGreaterThan(MIN_WINDOW_MS[kind]);
  }
});

it('#practice opens the practice page, not a room with that code', () => {
  expect(route('#practice')).toEqual({ screen: 'practice' });
});
