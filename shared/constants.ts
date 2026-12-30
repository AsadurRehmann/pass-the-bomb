export const FUSE_MIN_S = 10;
export const FUSE_MAX_S = 20;
export const HOLD_LIMIT_MS = 8_000;
export const EXPLOSION_PAUSE_MS = 3_000;
export const NAME_MAX = 12;
export const MAX_PLAYERS = 40;
export const HOST_GRACE_MS = 10_000; // how long a playing host may be away before someone stands in
export const SCREEN_GRACE_MS = 60_000; // how long the big screen may be away before its game ends
// A hard stop for the chain of timers. A 40-player game uses about 230.
export const MAX_TIMERS = 1000;
export const RESEND_MS = 3_000; // how long a phone waits for an answer before asking again

// When each of the bomb's five moods starts, counted from the start of the
// round. The last one must come before FUSE_MIN_S, or the face gives away
// that the bomb is about to blow.
export const MOOD_STARTS_MS = [0, 2_200, 4_400, 6_600, 8_800] as const;
