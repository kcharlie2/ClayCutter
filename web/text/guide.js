// Pictures that show what each input of a text stamp does, drawn from the settings in use, so they
// change as a slider moves. Only what the input changes is in the accent color.
import { OPTIONS, defaultFor } from '../../src/text/options.js';
import { small } from '../inches.js';

const W = 360, H = 190;
const f = n => +n.toFixed(2);
const mm = n => `${f(n)} mm / ${small(n)} in`;
const text = (x, y, t, cls = 'name', anchor = 'start', extra = '') => `<text x="${f(x)}" y="${f(y)}" class="${cls}" text-anchor="${anchor}" ${extra}>${t}</text>`;
const path = (d, cls) => `<path d="${d}" class="${cls}"/>`;
const rect = (x0, y0, x1, y1, cls) => path(`M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1)}H${f(x0)}Z`, cls);
const both = 'marker-start="url(#tip)" marker-end="url(#tip)"', end = 'marker-end="url(#tip)"';
const arrow = (x0, y0, x1, y1, marks = both) => `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" class="arrow" ${marks}/>`;
/** An up-and-down measurement at x, with its label beside it. Short ones get arrows from outside. */
function tall(x, y0, y1, from, name, value) {
  const [a, b] = [Math.min(y0, y1), Math.max(y0, y1)], mid = (a + b) / 2;
  return path(`M${f(from)} ${f(a)}H${f(x + 5)}M${f(from)} ${f(b)}H${f(x + 5)}`, 'ext')
    + (b - a < 24 ? arrow(x, a - 18, x, a, end) + arrow(x, b + 18, x, b, end) : arrow(x, a, x, b))
    + text(x + 10, mid - 3, name) + text(x + 10, mid + 14, value, 'value');
}
/** A side-to-side measurement at y, labelled above it. */
const wide = (y, x0, x1, from, name, value) => path(`M${f(x0)} ${f(from)}V${f(y - 5)}M${f(x1)} ${f(from)}V${f(y - 5)}`, 'ext')
  + (x1 - x0 < 24 ? arrow(x0 - 20, y, x0, y, end) + arrow(x1 + 20, y, x1, y, end) : arrow(x0, y, x1, y))
  + text(x1 + 26, y - 3, name) + text(x1 + 26, y + 14, value, 'value');

// ---------- side view, sliced in half, as it is printed ----------
function side(type, s, hot = '') {
  if (type === 'letters' && s.style === 'balloon') return domes(s, hot);
  const letters = type === 'letters', L = letters ? 0 : s.lowerExtrude, B = letters ? 0 : s.baseHeight, pad = letters ? 0 : s.basePad;
  const rise = s.style === 'balloon' ? 1.5 * s.puff / 100 : 0, wall = Math.max(0, s.extrudeHeight - rise), E = wall + rise; // a balloon top on straight sides
  const top = L + B + E, half = 9 + pad, k = Math.min(9, 118 / top, 100 / half), X = x => 118 + x * k, Y = z => 168 - z * k;
  const strokes = [[-9, -6], [-1.5, 1.5], [6, 9]], tone = id => (hot === id ? 'hot' : 'solid');
  let out = '';
  for (const [a, b] of strokes) {
    out += rect(X(a), Y(L + B + wall), X(b), Y(L + B), tone('extrudeHeight'));
    if (rise) out += path(`M${f(X(a))} ${f(Y(L + B + wall))}A${f(1.5 * k)} ${f(rise * k)} 0 0 1 ${f(X(b))} ${f(Y(L + B + wall))}Z`, hot === 'puff' ? 'hot' : tone('extrudeHeight'));
    if (!letters) out += rect(X(a), Y(L), X(b), Y(0), tone('lowerExtrude'));
  }
  if (!letters) {
    const edge = Math.min(s.lowerBorder, half);
    out += rect(X(-half), Y(L + B), X(half), Y(L), tone('baseHeight'));
    for (const d of [-1, 1]) out += rect(X(d * half), Y(L), X(d * (half - edge)), Y(0), tone('lowerBorder'));
  }
  return { out, X, Y, L, B, E, rise, top, half, right: X(half) };
}
// Balloon letters: each stroke is half an ellipse, half a circle at 100%.
function domes(s, hot) {
  const r = 2.4, rise = r * s.puff / 100, k = Math.min(13, 118 / rise), X = x => 118 + x * k, Y = z => 168 - z * k, lit = ['style', 'puff', 'extrudeHeight'].includes(hot);
  const out = [-1, 0, 1].map(i => path(`M${f(X(i * 5.4 - r))} 168A${f(r * k)} ${f(rise * k)} 0 0 1 ${f(X(i * 5.4 + r))} 168Z`, lit ? 'hot' : 'solid')).join('');
  return { out, X, Y, L: 0, B: 0, E: rise, rise, top: rise, half: 5.4 + r, right: X(5.4 + r), last: X(5.4) };
}
const SIDE = 'Side view, sliced in half';

// ---------- views from above ----------
const TOP = 'From above';
const word = (x, y, t, size, cls = 'solid', anchor = 'middle', extra = '') => `<text x="${f(x)}" y="${f(y)}" text-anchor="${anchor}" class="big ${cls}" style="font-size:${f(size)}px" ${extra}>${t}</text>`;
const flipped = (x, y, t, size, cls) => `<g transform="translate(${2 * x} 0) scale(-1 1)">${word(x, y, t, size, cls)}</g>`;

// Each returns [view, sentence, drawing].
const PICTURES = {
  stamp: s => { const { out, X, Y, L, B, top, right } = side('stamp', s, 'extrudeHeight'); return [SIDE, 'The text presses into the clay. The same text stands out on the back, the right way round, so you can see where you are stamping.', out + text(right + 14, Y((L + B + top) / 2) + 5, 'Presses the clay') + text(right + 14, Y((L + B) / 2) + 5, 'Back you can read')]; },
  letters: s => { const { out, right, Y, top } = side('letters', s, 'extrudeHeight'); return [SIDE, 'Just the letters, with no plate. Each one prints as its own piece.', out + text(right + 14, Y(top / 2) + 5, 'Letters')]; },
  style: (s, type) => {
    const v = side(type, s, 'extrudeHeight'), puffed = s.style === 'balloon';
    return [SIDE, !puffed ? 'Flat on top with straight sides.' : type === 'stamp' ? 'The letters end in a rounded top, like half a foil balloon, so they press rounded letters into the clay. The back stays flat and readable.'
      : 'Puffed up like a foil balloon cut in half: widest at the flat bottom, rounded over the top. The middle of every stroke is the same height.', v.out + text(v.right + 14, v.Y((v.L + v.B + v.top) / 2) + 5, puffed ? 'Balloon' : 'Flat')];
  },
  puff: (s, type) => {
    const v = side(type, { ...s, style: 'balloon' }, 'puff');
    return [SIDE, 'How far the tops swell up. At 100% a typical stroke is half a circle, as tall as half its width. All strokes rise to the same height.', v.out + tall(v.right + 16, v.Y(v.top), v.Y(v.top - v.rise), v.last ? v.last + 3 : v.X(7.5) + 3, 'Puffiness', `${f(s.puff)}%`)];
  },
  marks: () => {
    const name = (x, t) => text(x, 145, t, 'sub', 'middle');
    return [TOP, 'Select any letters and press a button, or press one before you type. A font without its own bold or italic has it made by thickening or slanting the letters. An underlined line gets a little more room below it.',
      word(65, 100, 'Clay', 44, 'hot heavy') + name(65, 'Bold') + `<g transform="translate(180 100) skewX(-12) translate(-180 -100)">${word(180, 100, 'Clay', 44, 'hot')}</g>` + name(180, 'Italic')
      + word(295, 100, 'Clay', 44, 'hot') + rect(250, 111, 340, 116, 'hot') + name(295, 'Underline')];
  },
  font: () => {
    const sheet = (x, y, t, family) => rect(x, y, x + 74, y + 44, 'far') + word(x + 37, y + 31, t, 26, 'solid', 'middle', `font-family="${family}"`);
    const row = (y, family) => word(275, y, 'Clay', 36, 'hot', 'middle', `font-family="${family}"`);
    return ['Files to fonts', 'Add your own fonts, as many at once as you like. Pick or drop TTF, OTF and WOFF files, the zip files they were downloaded in, or a whole folder. They stay in this browser until you remove them, and are not sent anywhere.',
      sheet(20, 22, 'Aa', 'site-rye, serif') + sheet(50, 72, 'Aa', 'site-lobster, cursive') + sheet(80, 122, 'zip', 'monospace') + arrow(172, 95, 212, 95, end) + row(58, 'site-rye, serif') + row(107, 'site-lobster, cursive') + row(156, 'site-bebas-neue, sans-serif')];
  },
  each: () => {
    const plate = (x0, y0, x1, y1) => rect(x0, y0, x1, y1, 'far');
    return [TOP, 'One stamp keeps all the lines together. One stamp per line makes a separate stamp from each line, for a whole list of glazes or names at once.',
      plate(30, 45, 150, 129) + word(90, 82, 'SAGE', 34, 'hot') + word(90, 118, 'MINT', 34, 'hot') + text(90, 155, 'One stamp', 'sub', 'middle')
      + plate(210, 36, 330, 81) + word(270, 70, 'SAGE', 34, 'hot') + plate(210, 93, 330, 138) + word(270, 127, 'MINT', 34, 'hot') + text(270, 160, 'One per line', 'sub', 'middle')];
  },
  letterSize: s => [TOP, 'The height all the capitals fit in, from the lowest point to the highest. Letters like g and p reach lower.', word(110, 130, 'ABC', 88, 'hot') + tall(215, 130 - 63, 130, 200, 'Letter height', mm(s.letterSize))],
  lineSpacing: s => { const p = Math.min(Math.max(s.lineSpacing, 0.3), 3.2) * 29; return [TOP, 'The distance from one line to the next, compared with the height of a capital M.', word(100, 60, 'ONE', 40) + word(100, 60 + p, 'TWO', 40) + tall(170, 60, 60 + p, 150, 'Line spacing', `${f(s.lineSpacing)}×`)]; },
  align: s => { const x = { left: 90, center: 180, right: 270 }[s.align], a = { left: 'start', center: 'middle', right: 'end' }[s.align]; return [TOP, 'Where shorter lines sit. Spaces typed at the start or end of a line also move it.', path(`M${x} 20V170`, 'ext') + word(x, 85, 'POTTER', 44, 'hot', a) + word(x, 140, 'CO', 44, 'hot', a)]; },
  mirror: s => [TOP, 'On, the stamp is backwards, so the pressed clay reads correctly.', (s.mirror ? flipped : word)(95, 105, 'Clay', 52, 'hot') + (s.mirror ? word : flipped)(265, 105, 'Clay', 52, 'solid') + arrow(162, 90, 196, 90, end) + text(95, 145, 'Stamp', 'name', 'middle') + text(265, 145, 'In the clay', 'sub', 'middle')],
  extrudeHeight: (s, type) => { const v = side(type, s, 'extrudeHeight'); return [SIDE, type === 'stamp' ? (s.style === 'balloon' ? 'How far the letters stand up from the plate to the top of the curve. Letters that puff up more than this sit straight on the plate.' : 'How far the text stands up from the plate, so how deep it can press.') : 'How thick the letters are.', v.out + tall(v.right + 16, v.Y(v.top), v.Y(v.L + v.B), v.X(9) + 3, 'Letter depth', mm(s.extrudeHeight))]; },
  baseHeight: s => { const v = side('stamp', s, 'baseHeight'); return [SIDE, 'The plate that holds the letters together. A thicker one bends less.', v.out + tall(v.right + 16, v.Y(v.L + v.B), v.Y(v.L), v.right + 3, 'Plate thickness', mm(s.baseHeight))]; },
  basePad: s => { const v = side('stamp', s); return [SIDE, 'How far the plate reaches past the text on every side.', v.out + rect(v.X(9), v.Y(v.L + v.B), v.right, v.Y(v.L), 'hot') + wide(Math.max(24, v.Y(v.top) - 14), v.X(9), v.right, v.Y(v.L + v.B), 'Space', mm(s.basePad))]; },
  lowerExtrude: s => { const v = side('stamp', s, 'lowerExtrude'); return [SIDE, s.lowerExtrude > 0 ? 'How far the text stands out on the back, where you read it while stamping.' : 'At 0 the back is flat and blank.', v.out + tall(v.right + 16, v.Y(v.L), v.Y(0), v.right + 3, 'Text on the back', mm(s.lowerExtrude))]; },
  lowerBorder: s => { const v = side('stamp', s, 'lowerBorder'), e = Math.min(s.lowerBorder, v.half); return [SIDE, s.lowerBorder > 0 ? 'The rim around the back. It shows the edge of the stamp and holds the plate up while it prints.' : 'At 0 there is no rim, so the edge of the plate prints over thin air.', v.out + wide(Math.max(24, v.Y(v.top) - 14), v.X(v.half - e), v.right, v.Y(v.L + v.B), 'Border', mm(s.lowerBorder))]; },
};
const NAMES = { font: 'Your own fonts', stamp: 'Text stamp', letters: 'Letters only', align: 'Alignment', each: 'One stamp or several', style: 'Style', marks: 'Bold, italic and underline', mirror: 'Mirror left to right' };

export const hasPicture = id => id in PICTURES;

/** The picture and words for an input. An empty id gives the type itself. */
export function guide(id, type, settings) {
  const s = { ...settings };
  for (const k in OPTIONS) { const { min } = OPTIONS[k]; s[k] = Number.isFinite(s[k]) && s[k] !== '' ? Math.max(s[k], min) : defaultFor(k, type) ?? defaultFor(k, 'stamp'); }
  const [view, sentence, art] = PICTURES[id || type](s, type);
  return { title: NAMES[id || type] ?? OPTIONS[id].label, view, sentence, svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${view}. ${sentence}"><defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" class="hot"/></marker></defs>${art}</svg>` };
}
