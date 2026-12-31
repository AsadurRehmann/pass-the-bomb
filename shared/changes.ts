// Sends only what changed. The server compares two public snapshots, and every
// screen puts the difference back on top of the one it has. Messages can arrive
// late, twice or in the wrong order, so each change names the version it builds on.
import type { Change, PublicPlayer, Snapshot } from './messages.ts';

type Plain = Omit<Snapshot, 'type' | 'version' | 'elapsedMs' | 'players' | 'deaths'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// null means the difference is not worth describing: send everything.
export function changeBetween(before: Snapshot, after: Snapshot): Change | null {
  if (before.phase === 'lobby' || after.phase === 'lobby' || before.version >= after.version) return null;
  if (!same(before.players.map(p => p.id), after.players.map(p => p.id)) || !same(before.deaths, after.deaths.slice(0, before.deaths.length))) return null;
  const { type: _t, version, elapsedMs, players, deaths, ...rest } = after;
  const set = Object.fromEntries(Object.entries(rest).filter(([key, value]) => !same(value, before[key as keyof Plain]))) as Partial<Plain>;
  const changed = players.flatMap((p, i) => {
    const parts = Object.entries(p).filter(([key, value]) => value !== before.players[i]![key as keyof PublicPlayer]);
    return parts.length ? [{ id: p.id, ...(Object.fromEntries(parts) as Partial<PublicPlayer>) }] : [];
  });
  const newDeaths = deaths.slice(before.deaths.length);
  return { type: 'change', from: before.version, version, elapsedMs, set, ...(changed.length && { players: changed }), ...(newDeaths.length && { deaths: newDeaths }) };
}

export function applyChange(old: Snapshot, change: Change): Snapshot {
  const patch = new Map(change.players?.map(p => [p.id, p]));
  return {
    ...old, ...change.set, version: change.version, elapsedMs: change.elapsedMs,
    players: patch.size ? old.players.map(p => ({ ...p, ...patch.get(p.id) })) : old.players,
    deaths: change.deaths ? [...old.deaths, ...change.deaths] : old.deaths,
  };
}

// Keeps the newest snapshot from a stream of both kinds of message.
export function follow() {
  let state: Snapshot | null = null;
  const early = new Map<number, Change>(); // arrived before the one they build on
  return {
    // The new snapshot, or null if this message brought nothing new yet.
    take(message: Snapshot | Change): Snapshot | null {
      const before = state;
      if (message.type === 'state') {
        if (!state || state.roomId !== message.roomId) early.clear();
        else if (state.version > message.version) return null;
        state = message;
      } else if (!state || message.version > state.version) early.set(message.from, message);
      while (state) {
        const next = early.get(state.version);
        if (!next) break;
        early.delete(state.version);
        state = applyChange(state, next);
      }
      for (const [from, change] of early) if (state && change.version <= state.version) early.delete(from);
      return state === before ? null : state;
    },
    // Something is missing in between. Ask for everything if it stays that way.
    behind: () => early.size > 0,
    forget() { state = null; early.clear(); },
  };
}
