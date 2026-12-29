// All artwork is drawn here as SVG strings. No images, no icon sets.
const INK = '#16120e', CREAM = '#f3e6c8', RED = '#d3261a', MUSTARD = '#e9a91c';

// Small seeded random, so every screenshot is identical.
function rng(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// A jagged explosion shape. rough = how uneven the points are.
function burst(points, outer, inner, seed = 7, rough = 0.18, sx = 1, sy = 1) {
  const r = rng(seed), out = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rad = (i % 2 ? inner : outer) * (1 - rough / 2 + r() * rough);
    out.push((Math.cos(a) * rad * sx).toFixed(1) + ',' + (Math.sin(a) * rad * sy).toFixed(1));
  }
  return out.join(' ');
}

// Draw a shape twice, fat ink then thin colour, so joined parts share one outline.
function outlined(shape, fill, w = 12, line = 7) {
  const at = (c, sw) => `<g fill="${c}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${shape}</g>`;
  return at(INK, w + line * 2) + at(fill, w);
}

function glove(x, y, rot, kind = 'open', flip = 1) {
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

function boot(x, y, rot = 0, flip = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${flip} 1)" stroke="${INK}" stroke-width="7" stroke-linejoin="round">
    <path d="M-17 -34h34v24q34 2 36 28h-70z" style="fill: var(--boot, ${RED})"/>
    <path d="M-20 18h76v13h-76z" fill="${INK}"/>
    <path d="M-17 -24h34" stroke="${CREAM}" stroke-width="6"/>
  </g>`;
}

const hose = d => `<path d="${d}" fill="none" stroke="${CREAM}" stroke-width="27" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>`;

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
function bomb({ panic = 0, pose = 'stand', cls = '' } = {}) {
  const p = Math.max(0, Math.min(4, panic));
  const hot = p === 4;
  const ex = [30, 32, 37, 41, 44][p], ey = [30, 38, 46, 54, 62][p], pr = [17, 15, 12, 9, 6][p];
  const look = [[9, 4], [10, 0], [0, 6], [0, 0], [0, 0]][p];
  const eye = s => `<g transform="translate(${s * 47} -26)">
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
  ][p];
  const mouth = [
    `<path d="M-34 52Q14 74 50 38M42 30l16 12" fill="none" stroke="${CREAM}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M-36 58q12 -14 24 0t24 0t24 0" fill="none" stroke="${CREAM}" stroke-width="10" stroke-linecap="round"/>`,
    `<path d="M-44 80Q-34 48 -14 56T14 54T44 76" fill="none" stroke="${CREAM}" stroke-width="11" stroke-linecap="round"/>`,
    `<path d="M-58 46Q-30 36 0 46T58 42L62 82Q30 94 0 84T-60 88z" fill="${CREAM}"/><path d="M-59 66Q-30 58 0 66T60 63M-38 41v48M-14 44v41M12 48v38M36 45v44" fill="none" stroke="${INK}" stroke-width="5"/>`,
    `<path d="M-54 58Q0 22 54 58Q62 112 0 116Q-62 112 -54 58z" fill="${INK}" stroke="${INK}" stroke-width="9"/><path d="M-42 56Q0 32 42 56L38 66Q0 52 -38 66z" fill="${CREAM}"/><path d="M-26 104Q0 78 26 104Q0 114 -26 104z" fill="${MUSTARD}"/>`,
  ][p];
  const drop = (x, y, r, s = 1) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 -24Q18 4 0 14Q-18 4 0 -24z" fill="${CREAM}" stroke="${INK}" stroke-width="6"/>`;
  const sweat = p < 2 ? '' : drop(-150, -62, -50) + (p > 2 ? drop(154, -56, 50) + drop(-120, -118, -36, 0.8) : '') + (p > 3 ? drop(-172, -14, -76, 0.8) + drop(172, 2, 78, 0.9) : '');
  const id = 'b' + Math.random().toString(36).slice(2, 8);
  const { back, front } = POSES[pose];
  return `<svg class="bomb ${cls}" viewBox="-270 -300 540 550" aria-hidden="true" overflow="visible">
    <defs>
      <pattern id="${id}d" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><circle cx="6" cy="6" r="4.6" fill="${RED}"/></pattern>
      <clipPath id="${id}c"><circle r="131"/></clipPath>
    </defs>
    ${back}
    <g transform="rotate(22)">
      <path d="M0 -150C-6 -205 50 -200 44 -250" fill="none" stroke="${INK}" stroke-width="24" stroke-linecap="round"/>
      <path d="M0 -150C-6 -205 50 -200 44 -250" fill="none" stroke="${CREAM}" stroke-width="11"/>
      <path d="M0 -150C-6 -205 50 -200 44 -250" fill="none" stroke="${INK}" stroke-width="11" stroke-dasharray="4 10"/>
      <g class="spark" transform="translate(44 -258)"><polygon points="${burst(9, 52, 22, 5, 0.4)}" fill="${MUSTARD}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><polygon points="${burst(7, 24, 10, 3, 0.3)}" fill="${RED}"/></g>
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
function runawayButton() {
  return `<svg viewBox="-150 -80 300 190" aria-hidden="true" overflow="visible">
    ${hose('M-62 40Q-58 96 -112 84')}${hose('M46 40Q76 58 70 84')}
    <g transform="translate(-136 82) scale(.62)">${boot(0, 0, 80)}</g><g transform="translate(74 98) scale(.62)">${boot(0, 0, -16)}</g>
    <g transform="rotate(-7)">
      <path d="M-112 -48h236v98h-236z" fill="${INK}"/>
      <path d="M-124 -60h236v98h-236z" fill="${MUSTARD}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>
      <text x="-6" y="19" text-anchor="middle" class="svg-shout" font-size="88" fill="${INK}">PASS</text>
    </g>
  </svg>`;
}

function qrSvg() {
  return `<svg viewBox="-3 -3 ${QR.size + 6} ${QR.size + 6}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><path fill="#fffaf0" d="M-3 -3h${QR.size + 6}v${QR.size + 6}h-${QR.size + 6}z"/><path fill="${INK}" d="${QR.path}"/></svg>`;
}

// Make one line of type exactly fill its parent's width (up to a height limit).
function fit(el, maxHeight = Infinity) {
  el.style.fontSize = '100px';
  const room = el.parentElement.clientWidth;
  el.style.fontSize = Math.min((100 * room) / el.scrollWidth, maxHeight / 0.8) + 'px';
}

const NAMES = ['Priya', 'Marcus', 'Bartholomew', 'Jo', 'Ananya', 'Big Dave', 'Kwame', 'Sofia', 'Rohan', 'Mei', 'Tomasz', 'Aisha', 'Finn', 'Lakshmi', 'Not Steve', 'Yuki', 'Omar', 'Greta', 'Dev', 'Chloe', 'Ravi', 'Ines', 'Samira', 'Hugo', 'Nikhil', 'Zara', 'Pavel', 'Fatima', 'Leo', 'Meera', 'Captain Tea', 'Isla', 'Arjun', 'Wen', 'Noor', 'Kabir', 'Elif', 'Theo', 'Divya', 'Sam'];

// Drop art into any element with data-art="...".
document.querySelectorAll('[data-bomb]').forEach(el => {
  const [panic, pose] = el.dataset.bomb.split(' ');
  el.innerHTML = bomb({ panic: +panic, pose });
});
document.querySelectorAll('[data-qr]').forEach(el => { el.innerHTML = qrSvg(); });
document.querySelectorAll('[data-runaway]').forEach(el => { el.innerHTML = runawayButton(); });
