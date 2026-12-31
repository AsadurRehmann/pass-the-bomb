// Everything that travels over the WebSocket, in both directions.

import type { Cause } from './certificates.ts';

export type TaskKind = 'runaway' | 'stroop' | 'terms' | 'balloon' | 'popups' | 'wires' | 'feed' | 'fly';
export type Phase = 'lobby' | 'live' | 'exploded' | 'over';

// What goes on a death certificate. Only sent once the player is out, so it says
// nothing about a fuse that is still burning.
export type Death = {
  playerId: string;
  cause: Cause;
  task: TaskKind | null; // null if the bomb was stuck, or they never held it
  heldMs: number | null; // null if they were out without holding the bomb
  fromId: string | null;
  move: 'start' | 'pass' | 'forced';
  line: string | null; // from certificates.ts, with its {name} still to fill in
};

export type PublicPlayer = { id: string; name: string; alive: boolean; connected: boolean };

// The whole public state of a room. It never contains anything about the fuse.
export type Snapshot = {
  type: 'state';
  version: number;
  roomId: string;
  phase: Phase;
  players: PublicPlayer[];
  roundId: string | null;
  passSeq: number;
  passes: number; // made by players in this game, not counting forced moves
  holderId: string | null;
  // How the bomb reached the holder, and from whom.
  move: 'start' | 'pass' | 'forced';
  fromId: string | null;
  task: { kind: TaskKind; seed: number } | null;
  stuck: boolean; // too many throws: this holder cannot pass the bomb on
  elapsedMs: number; // since the round started
  victimId: string | null;
  goneIds: string[]; // out this round because they never reconnected
  deaths: Death[]; // in this game, in order
  winnerId: string | null;
  // Why a game ended early without a winner: the big screen went away, or the
  // hard limit was reached.
  stopped: 'no-host' | 'too-long' | null;
  bigScreen: boolean; // a projector hosts, rather than one of the players
  hostId: string | null; // the player with the controls now, if a player hosts
};

// Only what is different from the snapshot with version `from`.
export type Change = {
  type: 'change';
  from: number;
  version: number;
  elapsedMs: number;
  set: Partial<Omit<Snapshot, 'type' | 'version' | 'elapsedMs' | 'players' | 'deaths'>>;
  players?: (Partial<PublicPlayer> & { id: string })[];
  deaths?: Death[]; // new ones, to add at the end
};

// Everything here is safe to repeat. A pass is named by its round and passSeq, a
// join by its key, and the others only work in one phase. roomId only says
// where to look: who is asking always comes from the connection itself.
export type ClientMessage =
  | { type: 'host'; roomId?: string; secret?: string } // a projector, no seat
  | { type: 'host'; name: string } // a new room, hosted from a player's seat
  | { type: 'join'; roomId: string; name: string; key?: string } // key: random, so asking again gets the same seat
  | { type: 'rejoin'; roomId: string; playerId: string; secret: string }
  | { type: 'start'; roomId?: string }
  | { type: 'again'; roomId?: string } // same room, new game
  | { type: 'shown'; roomId?: string; roundId: string; passSeq: number } // the holder can see their task
  | { type: 'solved'; roomId?: string; roundId: string; passSeq: number } // and has finished it, for the certificate only
  | { type: 'pass'; roomId?: string; roundId: string; passSeq: number; targetId: string }
  | { type: 'sync'; roomId: string } // send me everything again
  | { type: 'ping'; roomId?: string }; // with a room, also looks for lost timers there

export type ErrorCode = 'no-room' | 'started' | 'full' | 'name-taken' | 'bad-name' | 'too-few' | 'bad-seat' | 'not-here';

export type ServerMessage =
  | Snapshot
  | Change
  | { type: 'refused'; roundId: string; passSeq: number; targetId: string; state: Snapshot } // that pass did not count
  | { type: 'hosting'; roomId: string; secret: string }
  | { type: 'joined'; roomId: string; playerId: string; secret: string }
  | { type: 'error'; code: ErrorCode }
  | { type: 'replaced' } // this seat was opened somewhere else
  | { type: 'pong' };
