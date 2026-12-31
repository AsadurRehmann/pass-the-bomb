// All artwork is drawn here as SVG strings. No images, no icon sets.
export const INK = '#16120e', CREAM = '#f3e6c8', RED = '#d3261a', MUSTARD = '#e9a91c';

// Small seeded random, so every screenshot is identical.
export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// A jagged explosion shape. rough = how uneven the points are.
export function burst(points: number, outer: number, inner: number, seed = 7, rough = 0.18, sx = 1, sy = 1) {
  const r = rng(seed), out: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rad = (i % 2 ? inner : outer) * (1 - rough / 2 + r() * rough);
    out.push((Math.cos(a) * rad * sx).toFixed(1) + ',' + (Math.sin(a) * rad * sy).toFixed(1));
  }
  return out.join(' ');
}

// Draw a shape twice, fat ink then thin colour, so joined parts share one outline.
function outlined(shape: string, fill: string, w = 12, line = 7) {
  const at = (c: string, sw: number) => `<g fill="${c}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${shape}</g>`;
  return at(INK, w + line * 2) + at(fill, w);
}

export function glove(x: number, y: number, rot: number, kind: 'open' | 'point' | 'fist' = 'open', flip = 1) {
  const fingers = {
    open: 'M0 0L-30 -22M0 0L-15 -40M0 0L9 -42M0 0L32 -14',
    point: 'M0 0L4 -52M0 0L26 -12',
    fist: 'M-8 -8L10 -10M0 0L20 -14',
  }[kind];
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${flip} 1)">
    ${outlined(`<circle r="16"/><path d="${fingers}" fill="none"/>`, CREAM)}
    ${kind === 'open' ? '' : `<path d="M-12 -2q8 7 16 0" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`}
    <path d="M-17 22h34" stroke="${INK}" stroke-width="24" stroke-linecap="round"/>
    <path d="M-16 22h32" stroke="${RED}" stroke-width="11" stroke-linecap="round"/>
  </g>`;
}

export function boot(x: number, y: number, rot = 0, flip = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${flip} 1)" stroke="${INK}" stroke-width="7" stroke-linejoin="round">
    <path d="M-17 -34h34v24q34 2 36 28h-70z" style="fill: var(--boot, ${RED})"/>
    <path d="M-20 18h76v13h-76z" fill="${INK}"/>
    <path d="M-17 -24h34" stroke="${CREAM}" stroke-width="6"/>
  </g>`;
}

export const hose = (d: string) => `<path d="${d}" fill="none" stroke="${CREAM}" stroke-width="27" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>`;

export type Mood = 0 | 1 | 2 | 3 | 4;
export type Pose = keyof typeof POSES;
let drawn = 0;

const POSES = {
  stand: {
    back: hose('M-60 105Q-66 150 -62 178') + hose('M60 105Q66 150 62 178') + boot(-62, 210, 0, -1) + boot(62, 210),
    front: hose('M-122 40Q-196 60 -178 116Q-160 140 -122 112') + hose('M122 40Q196 60 178 116Q160 140 122 112') + glove(-118, 108, 80, 'fist') + glove(118, 108, -80, 'fist', -1),
  },
  point: {
    back: hose('M-60 105Q-66 150 -62 178') + hose('M60 105Q66 150 62 178') + boot(-62, 210, 0, -1) + boot(62, 210, 0, -1),
    front: hose('M122 40Q196 60 178 116Q160 140 122 112') + glove(118, 108, -80, 'fist', -1) + hose('M-126 0Q-166 -30 -206 -18') + glove(-228, -12, -100, 'point', -1),
  },
  panic: {
    back: hose('M-60 105Q-92 146 -66 178') + hose('M60 105Q92 146 66 178') + boot(-66, 210, 6, -1) + boot(66, 210, -6),
    front: hose('M-124 -10Q-196 -20 -184 -104') + hose('M124 -10Q196 -20 184 -104') + glove(-182, -136, -10, 'open') + glove(182, -136, 10, 'open', -1),
  },
  wring: {
    back: hose('M-60 105Q-58 150 -44 178') + hose('M60 105Q58 150 44 178') + boot(-48, 210, 0, -1) + boot(48, 210),
    front: hose('M-126 30Q-182 90 -120 128Q-80 146 -46 126') + hose('M126 30Q182 90 120 128Q80 146 46 126') + glove(-32, 118, 70, 'fist') + glove(32, 118, -70, 'fist', -1),
  },
  scream: {
    back: hose('M-60 105Q-92 146 -66 178') + hose('M60 105Q92 146 66 178') + boot(-66, 210, 6, -1) + boot(66, 210, -6),
    front: hose('M-128 10Q-226 60 -190 112Q-160 134 -124 92') + hose('M128 10Q226 60 190 112Q160 134 124 92') + glove(-112, 74, 20, 'open') + glove(112, 74, -20, 'open', -1),
  },
  fly: {
    back: hose('M-70 100Q-120 130 -150 118') + hose('M-20 125Q-60 178 -108 184') + boot(-180, 124, 74) + boot(-140, 194, 62),
    front: hose('M112 -50Q168 -84 196 -62') + hose('M126 30Q184 44 204 18') + glove(220, -76, 62, 'open') + glove(228, 0, 84, 'open', -1),
  },
};

// Panic goes 0 (smug) to 4 (screaming). In the game it follows time since the
// round started, which everyone can see. It must never follow the time left.
export function bomb(p: Mood, pose: Pose) {
  const hot = p === 4;
  const ex = [30, 32, 37, 41, 44][p]!, ey = [30, 38, 46, 54, 62][p]!, pr = [17, 15, 12, 9, 6][p]!;
  const look = ([[9, 4], [10, 0], [0, 6], [0, 0], [0, 0]] as const)[p];
  const eye = (s: number) => `<g transform="translate(${s * 47} -26)">
      <ellipse rx="${ex}" ry="${ey}" fill="${CREAM}"/>
      <circle cx="${look[0]}" cy="${look[1]}" r="${pr}" fill="${INK}"/>
      ${p < 3 ? `<path d="M${look[0]} ${look[1]}l${pr + 3} -${pr}v${pr}z" fill="${CREAM}"/>` : ''}
      ${p === 0 ? `<path d="M-40 -40h80v36h-80z" fill="${INK}"/><path d="M-33 -4h66" stroke="${CREAM}" stroke-width="7" stroke-linecap="round"/>` : ''}
      ${p >= 3 ? `<path d="M${-ex + 9} ${ey * 0.45}l14 -8M${ex - 9} ${ey * 0.45}l-14 -8M${-ex + 8} ${-ey * 0.3}l13 6" stroke="${RED}" stroke-width="4" stroke-linecap="round"/>` : ''}
    </g>`;
  const brows = [
    'M-84 -62L-22 -56M24 -64Q54 -84 84 -66',
    'M-86 -76Q-56 -92 -24 -76M24 -84Q54 -98 84 -80',
    'M-84 -84L-30 -102M84 -84L30 -102',
    'M-78 -92L-28 -114M78 -92L28 -114',
    '',
  ][p]!;
  const mouth = [
    `<path d="M-34 52Q14 74 50 38M42 30l16 12" fill="none" stroke="${CREAM}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M-36 58q12 -14 24 0t24 0t24 0" fill="none" stroke="${CREAM}" stroke-width="10" stroke-linecap="round"/>`,
    `<path d="M-44 80Q-34 48 -14 56T14 54T44 76" fill="none" stroke="${CREAM}" stroke-width="11" stroke-linecap="round"/>`,
    `<path d="M-58 46Q-30 36 0 46T58 42L62 82Q30 94 0 84T-60 88z" fill="${CREAM}"/><path d="M-59 66Q-30 58 0 66T60 63M-38 41v48M-14 44v41M12 48v38M36 45v44" fill="none" stroke="${INK}" stroke-width="5"/>`,
    `<path d="M-54 58Q0 22 54 58Q62 112 0 116Q-62 112 -54 58z" fill="${INK}" stroke="${INK}" stroke-width="9"/><path d="M-42 56Q0 32 42 56L38 66Q0 52 -38 66z" fill="${CREAM}"/><path d="M-26 104Q0 78 26 104Q0 114 -26 104z" fill="${MUSTARD}"/>`,
  ][p]!;
  const drop = (x: number, y: number, r: number, s = 1) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 -24Q18 4 0 14Q-18 4 0 -24z" fill="${CREAM}" stroke="${INK}" stroke-width="6"/>`;
  const sweat = p < 2 ? '' : drop(-150, -62, -50) + (p > 2 ? drop(154, -56, 50) + drop(-120, -118, -36, 0.8) : '') + (p > 3 ? drop(-172, -14, -76, 0.8) + drop(172, 2, 78, 0.9) : '');
  const id = `b${drawn++}`;
  const { back, front } = POSES[pose];
  return `<svg class="bomb" viewBox="-270 -300 540 550" aria-hidden="true" overflow="visible">
    <defs>
      <pattern id="${id}d" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><circle cx="6" cy="6" r="4.6" fill="${RED}"/></pattern>
      <clipPath id="${id}c"><circle r="131"/></clipPath>
    </defs>
    ${back}
    <g transform="rotate(22)">
      <path d="M0 -150C-6 -205 50 -200 44 -250" fill="none" stroke="${INK}" stroke-width="24" stroke-linecap="round"/>
      <path d="M0 -150C-6 -205 50 -200 44 -250" fill="none" stroke="${CREAM}" stroke-width="11"/>
      <path d="M0 -150C-6 -205 50 -200 44 -250" fill="none" stroke="${INK}" stroke-width="11" stroke-dasharray="4 10"/>
      <g transform="translate(44 -258)"><g class="spark"><polygon points="${burst(9, 52, 22, 5, 0.4)}" fill="${MUSTARD}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><polygon points="${burst(7, 24, 10, 3, 0.3)}" fill="${RED}"/></g></g>
    </g>
    <circle r="141" fill="${CREAM}"/><circle r="134" fill="${INK}"/>${hot ? `<circle r="122" fill="${RED}"/>` : ''}
    <g clip-path="url(#${id}c)"><path d="M150 -90A150 150 0 0 1 -90 150L-60 116A140 140 0 0 0 112 -60z" fill="${hot ? INK : `url(#${id}d)`}"/></g>
    <path d="M-117 -8A117 117 0 0 1 -108 -46M-114 22v.1" fill="none" stroke="${CREAM}" stroke-width="13" stroke-linecap="round"/>
    ${eye(-1)}${eye(1)}
    <path d="${brows}" fill="none" stroke="${CREAM}" stroke-width="${p < 2 ? 11 : 13}" stroke-linecap="round"/>
    <g transform="rotate(22)"><path d="M-40 -158h80v36q-40 14 -80 0z" fill="${MUSTARD}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/><path d="M-22 -150v24M0 -150v27M22 -150v24" stroke="${INK}" stroke-width="5"/></g>
    ${mouth}${front}${sweat}
  </svg>`;
}

// The Pass button from the runaway task. It has legs because it is leaving.
export function runawayButton(tired = false) {
  const eye = (x: number) => `<ellipse cx="${x}" cy="-66" rx="19" ry="22" fill="${CREAM}" stroke="${INK}" stroke-width="7"/>${tired
    ? `<path d="M${x - 18} -72h36v-18h-36z" fill="${MUSTARD}" stroke="${INK}" stroke-width="6"/><circle cx="${x}" cy="-60" r="6" fill="${INK}"/>`
    : `<circle cx="${x + 7}" cy="-66" r="8" fill="${INK}"/>`}`;
  const sweat = (x: number, y: number) => `<path transform="translate(${x} ${y})" d="M0 -20Q15 4 0 12Q-15 4 0 -20z" fill="${CREAM}" stroke="${INK}" stroke-width="6"/>`;
  return `<svg viewBox="-150 -100 300 210" aria-hidden="true" overflow="visible">
    ${tired ? hose('M-62 40Q-72 70 -66 84') + hose('M46 40Q54 70 50 84') : hose('M-62 40Q-58 96 -112 84') + hose('M46 40Q76 58 70 84')}
    ${tired ? `<g transform="translate(-66 92) scale(.62)">${boot(0, 0, 0, -1)}</g><g transform="translate(52 92) scale(.62)">${boot(0, 0)}</g>` : `<g transform="translate(-136 82) scale(.62)">${boot(0, 0, 80)}</g><g transform="translate(74 98) scale(.62)">${boot(0, 0, -16)}</g>`}
    <g transform="rotate(${tired ? 3 : -7})">${eye(-28)}${eye(16)}
      <path d="M-112 -48h236v98h-236z" fill="${INK}"/>
      <path d="M-124 -60h236v98h-236z" fill="${MUSTARD}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>
      <text x="-6" y="19" text-anchor="middle" class="svg-shout" font-size="88" fill="${INK}">PASS</text>
    </g>${tired ? sweat(-132, -60) + sweat(134, -66) : ''}
  </svg>`;
}

// ---- The tasks ----

// Every ink has its own pattern too, so nobody has to tell colours apart.
export type Ink = 'Red' | 'Yellow' | 'Black' | 'White';
const GROUND: Record<Ink, string> = { Red: RED, Yellow: MUSTARD, Black: INK, White: '#fffaf0' };
const inkPattern = (id: string, ink: Ink, size = 1) => `<pattern id="${id}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(${ink === 'Red' ? 45 : 0}) scale(${size})">
  <path d="M0 0h14v14H0z" fill="${GROUND[ink]}"/>${ink === 'Red' ? `<path d="M0 0h4.5v14H0z" fill="${CREAM}"/>` : ink === 'Yellow' ? `<circle cx="7" cy="7" r="3.4" fill="${INK}"/>` : ''}</pattern>`;

export function swatch(ink: Ink) {
  const id = `i${drawn++}`;
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><defs>${inkPattern(id, ink)}</defs><path d="M3 3h34v34H3z" fill="url(#${id})" stroke="${INK}" stroke-width="6"/></svg>`;
}

export function inkWord(word: string, ink: Ink) {
  const id = `i${drawn++}`, w = word.length * 47 + 24;
  // Black ink needs a pale outline and no shadow, or the letters run into one blob.
  const edge = ink === 'Black' ? CREAM : INK;
  const text = (dx: number, dy: number, fill: string) => `<text x="${w / 2 + dx}" y="${88 + dy}" text-anchor="middle" class="svg-shout" font-size="104" fill="${fill}" stroke="${edge}" stroke-width="9" stroke-linejoin="round" paint-order="stroke">${word}</text>`;
  return `<svg viewBox="0 0 ${w} 104" role="img" aria-label="${word}, printed in ${ink.toLowerCase()} ink" overflow="visible"><defs>${inkPattern(id, ink, 1.15)}</defs>${ink === 'Black' ? '' : text(6, 6, INK)}${text(0, 0, `url(#${id})`)}</svg>`;
}

// One wire. Cut, its two ends spring apart.
export function wire(ink: Ink, wobble: number, cut: boolean) {
  const id = `i${drawn++}`;
  const line = (d: string) => `<path d="${d}" stroke="${INK}" stroke-width="30"/><path d="${d}" stroke="url(#${id})" stroke-width="19"/>`;
  const whole = `M50 -6C${50 - wobble} 50 ${50 + wobble} 110 50 176`;
  const spark = `<polygon transform="translate(50 86)" class="snip" points="${burst(8, 34, 13, 4, 0.4)}" fill="${MUSTARD}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 100 170" preserveAspectRatio="none" aria-hidden="true"><defs>${inkPattern(id, ink)}</defs><g fill="none" stroke-linecap="butt">
    ${cut ? line(`M50 -6C${50 - wobble} 20 40 40 18 62`) + line(`M50 176C${50 + wobble} 150 60 130 84 112`) : line(whole)}</g>${cut ? spark : ''}</svg>`;
}

const BALLOON = 'M150 262C70 214 38 160 38 112A112 104 0 0 1 262 112C262 160 230 214 150 262z';
export const balloonOutline = `<path d="${BALLOON}" fill="none" stroke="${INK}" stroke-width="7" stroke-dasharray="17 12" stroke-linecap="round"/>`;
export const balloon = (face: 'calm' | 'ready' | 'scared') => `
  <path d="M132 284l18 -26 18 26z" fill="${RED}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>
  <path d="${BALLOON}" fill="${RED}" stroke="${INK}" stroke-width="9"/>
  <path d="M74 96Q84 48 126 38" fill="none" stroke="${CREAM}" stroke-width="13" stroke-linecap="round"/>
  ${face === 'ready' ? `<path d="M104 128q14 -18 28 0M168 128q14 -18 28 0" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M112 156q38 46 76 0z" fill="${CREAM}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`
    : `<ellipse cx="118" cy="124" rx="19" ry="${face === 'scared' ? 27 : 20}" fill="${CREAM}" stroke="${INK}" stroke-width="6"/><ellipse cx="182" cy="124" rx="19" ry="${face === 'scared' ? 27 : 20}" fill="${CREAM}" stroke="${INK}" stroke-width="6"/><circle cx="118" cy="126" r="${face === 'scared' ? 5 : 9}" fill="${INK}"/><circle cx="182" cy="126" r="${face === 'scared' ? 5 : 9}" fill="${INK}"/>
       ${face === 'scared' ? `<ellipse cx="150" cy="180" rx="17" ry="21" fill="${INK}"/>` : `<circle cx="150" cy="172" r="10" fill="${INK}"/>`}`}`;
export const popped = `<g class="pop"><polygon transform="translate(150 150)" points="${burst(12, 150, 74, 9, 0.4)}" fill="${MUSTARD}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M104 130l30 -22 8 34zM182 108l26 34 -34 4zM120 190l34 -6 -6 32z" fill="${RED}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/></g>`;

export type Food = 'donut' | 'banana' | 'cheese' | 'fish' | 'chilli';
const FOODS: Record<Food, string> = {
  donut: `<circle cx="50" cy="50" r="37" fill="${MUSTARD}"/><path d="M50 17c20 0 32 14 32 31 -8 9 -13 -2 -19 5s-9 -4 -14 2 -12 -4 -16 2 -10 -5 -15 -8C18 31 32 17 50 17z" fill="${RED}"/><circle cx="50" cy="49" r="11" fill="${CREAM}"/>`,
  banana: `<path d="M22 14C16 60 44 88 86 80L88 70C60 68 42 50 34 14z" fill="${MUSTARD}"/><path d="M22 14l12 0M80 81l8 -11" /><path d="M30 34C36 58 52 72 72 76" fill="none" stroke-width="4"/>`,
  cheese: `<path d="M10 58L62 18Q88 26 90 58z" fill="${CREAM}"/><path d="M10 58h80v26H10z" fill="${MUSTARD}"/><circle cx="32" cy="71" r="6" fill="${INK}"/><circle cx="62" cy="68" r="8" fill="${INK}"/>`,
  fish: `<path d="M66 50L92 28v44z" fill="${CREAM}"/><path d="M8 50Q36 14 72 50Q36 86 8 50z" fill="${CREAM}"/><circle cx="26" cy="46" r="4" fill="${INK}"/><path d="M42 36q9 14 0 28M54 40q7 10 0 20" fill="none"/>`,
  chilli: `<path d="M34 28C62 22 88 46 84 90C64 82 28 66 34 28z" fill="${RED}"/><path d="M40 28Q34 14 20 14" fill="none" stroke-width="10"/><path d="M52 40Q66 48 70 62" fill="none" stroke="${CREAM}" stroke-width="6"/>`,
};
export const food = (kind: Food) => `<svg viewBox="0 0 100 100" aria-hidden="true"><g stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">${FOODS[kind]}</g></svg>`;

// The bomb with its mouth open, for feeding.
export function hungry(state: 'wait' | 'open' | 'chew' | 'spit') {
  const mouth = {
    wait: `<path d="M-52 38Q0 20 52 38Q50 88 0 90Q-50 88 -52 38z" fill="${RED}" stroke="${CREAM}" stroke-width="8" stroke-linejoin="round"/>`,
    open: `<path d="M-74 22Q0 -4 74 22Q78 112 0 114Q-78 112 -74 22z" fill="${RED}" stroke="${CREAM}" stroke-width="8" stroke-linejoin="round"/><path d="M-60 26Q0 6 60 26L56 40Q0 22 -56 40z" fill="${CREAM}"/>`,
    chew: `<path d="M-46 60q12 -14 23 0t23 0t23 0t23 0" fill="none" stroke="${CREAM}" stroke-width="10" stroke-linecap="round"/><circle cx="-76" cy="46" r="17" fill="${RED}"/><circle cx="76" cy="46" r="17" fill="${RED}"/>`,
    spit: `<path d="M-50 42Q0 30 50 42L40 66H-40z" fill="${INK}" stroke="${CREAM}" stroke-width="8" stroke-linejoin="round"/><path d="M-22 58h44v34q-22 22 -44 0z" fill="${RED}" stroke="${CREAM}" stroke-width="7" stroke-linejoin="round"/>`,
  }[state];
  const shut = state === 'chew' || state === 'spit';
  const eye = (s: number) => shut ? `<path d="M${s * 46 - 24} ${state === 'chew' ? -28 : -40}${state === 'chew' ? 'q24 -26 48 0' : `l48 ${s * -0} m-48 ${s > 0 ? 12 : -8}l48 ${s > 0 ? -20 : 20}`}" fill="none" stroke="${CREAM}" stroke-width="11" stroke-linecap="round"/>`
    : `<ellipse cx="${s * 46}" cy="-34" rx="33" ry="37" fill="${CREAM}"/><circle cx="${s * 46}" cy="-22" r="14" fill="${INK}"/>`;
  return `<svg viewBox="-150 -170 300 310" aria-hidden="true" overflow="visible">
    <path d="M38 -150C44 -180 70 -176 84 -164" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>
    <circle r="136" fill="${CREAM}"/><circle r="129" fill="${INK}"/><path d="M-112 -10A112 112 0 0 1 -100 -50" fill="none" stroke="${CREAM}" stroke-width="12" stroke-linecap="round"/>
    <g transform="rotate(20)"><path d="M-38 -152h76v32q-38 14 -76 0z" fill="${MUSTARD}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/></g>
    ${eye(-1)}${eye(1)}${mouth}</svg>`;
}

export function fly(state: 'sit' | 'dizzy' | 'flat') {
  if (state === 'flat') return `<svg viewBox="-60 -60 120 120" aria-hidden="true"><polygon points="${burst(9, 52, 25, 6, 0.5)}" fill="${RED}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M-16 -8l12 12M-4 -8l-12 12M8 -8l12 12M20 -8l-12 12" stroke="${CREAM}" stroke-width="6" stroke-linecap="round"/></svg>`;
  const eye = (x: number) => state === 'dizzy' ? `<circle cx="${x}" cy="-14" r="13" fill="${CREAM}" stroke="${INK}" stroke-width="5"/><path d="M${x - 5} -19l10 10M${x + 5} -19l-10 10" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>` : `<circle cx="${x}" cy="-14" r="13" fill="${RED}" stroke="${INK}" stroke-width="5"/><circle cx="${x + 2}" cy="-13" r="4" fill="${INK}"/>`;
  return `<svg viewBox="-60 -60 120 120" aria-hidden="true" overflow="visible">
    <path d="M-16 24l-16 20M0 28v22M16 24l16 20" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
    <g class="wings"><ellipse cx="-34" cy="-2" rx="25" ry="14" transform="rotate(24 -34 -2)" fill="${CREAM}" stroke="${INK}" stroke-width="6"/><ellipse cx="34" cy="-2" rx="25" ry="14" transform="rotate(-24 34 -2)" fill="${CREAM}" stroke="${INK}" stroke-width="6"/></g>
    <ellipse cy="10" rx="22" ry="25" fill="${INK}"/><path d="M-15 14h30" stroke="${MUSTARD}" stroke-width="6"/>${eye(-12)}${eye(13)}</svg>`;
}
export const swatter = `<svg viewBox="0 0 120 200" aria-hidden="true"><path d="M60 96v96" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path d="M60 98v92" stroke="${CREAM}" stroke-width="6" stroke-linecap="round"/><path d="M14 8h92v86H14z" fill="${MUSTARD}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M37 12v78M60 12v78M83 12v78M18 36h84M18 64h84" stroke="${INK}" stroke-width="5"/></svg>`;
