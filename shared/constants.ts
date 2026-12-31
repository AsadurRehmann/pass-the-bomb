export const FUSE_MIN_S = 10;
export const FUSE_MAX_S = 20;

// Nobody explodes before a fair chance to do the task and throw. This is how
// long each task gets, choosing a target included, from when it appears.
// Set with design/time-tasks.mjs, which plays them with pretend people: enough for a
// slow one without a slip, and for an ordinary one with a slip. Only a burst balloon takes longer.
export const WINDOW_MS = { runaway: 7_000, stroop: 6_500, terms: 7_500, balloon: 7_500, popups: 7_000, wires: 7_000, feed: 7_000, fly: 7_000 } as const;
// In overtime the window shrinks to this, which an ordinary one still makes without a slip.
export const MIN_WINDOW_MS = { runaway: 5_000, stroop: 5_000, terms: 5_500, balloon: 5_500, popups: 5_500, wires: 5_000, feed: 5_000, fly: 5_000 } as const;
export const OVERTIME_THROWS = 5; // after the fuse has ended; then the bomb sticks
export const SHOW_LIMIT_MS = 3_000; // how long a slow phone may take to show the task
export const THROW_GRACE_MS = 500; // for a throw that was in time but still on its way

export const EXPLOSION_PAUSE_MS = 3_000;
export const NAME_MAX = 12;
export const MAX_PLAYERS = 40;
export const HOST_GRACE_MS = 10_000; // how long a playing host may be away before someone stands in
export const SCREEN_GRACE_MS = 60_000; // how long the big screen may be away before its game ends
// A hard stop for the chain of timers. A 40-player game uses up to about 480.
export const MAX_TIMERS = 1000;
export const RESEND_MS = 3_000; // how long a phone waits for an answer before asking again

// When each of the bomb's five moods starts, counted from the start of the
// round. The last one must come before FUSE_MIN_S, or the face gives away
// that the bomb is about to blow.
export const MOOD_STARTS_MS = [0, 2_200, 4_400, 6_600, 8_800] as const;

// After that the danger keeps rising in steps, also counted only from the start
// of the round. It never knows whether the fuse has ended.
export const DANGER_STARTS_MS = [0, 11_000, 14_000, 17_000, 21_000, 26_000, 32_000] as const;
