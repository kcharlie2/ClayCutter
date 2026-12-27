// Turns text and a font into outlines in mm, y up, reading left to right.
import * as opentype from 'opentype.js/dist/opentype.mjs';
import ClipperLib from 'clipper-lib';

/** Reads a TTF, OTF or WOFF file. */
export function readFont(buffer) {
  const tag = String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
  if (tag === 'wOF2') throw Error('WOFF2 fonts are not supported. Use the TTF or OTF file of this font.');
  if (tag === 'ttcf') throw Error('This file is a collection of several fonts. Use a single TTF or OTF file.');
  let font;
  try { font = opentype.parse(buffer); } catch { throw Error('This file could not be read as a font. Use a TTF, OTF or WOFF file.'); }
  return font;
}

const has = (font, c) => font.charToGlyphIndex(c) > 0;
function extent(font, chars) {
  let y0 = Infinity, y1 = -Infinity;
  for (const c of chars) if (has(font, c)) { const b = font.charToGlyph(c).getBoundingBox(); if (b.y2 > b.y1) { y0 = Math.min(y0, b.y1); y1 = Math.max(y1, b.y2); } }
  return { y0, y1 };
}
/** Heights in font units: `all` spans every capital from the lowest point to the highest, `cap` is a capital M. */
export function capitals(font) {
  let { y0, y1 } = extent(font, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  if (!(y1 > y0)) ({ y0, y1 } = { y0: 0, y1: font.unitsPerEm * 0.7 }); // a font without capitals
  const m = extent(font, 'M').y1;
  return { all: y1 - y0, cap: m > 0 && Number.isFinite(m) ? m : y1 - y0 };
}

// A glyph's curves as closed loops of points, at most `tol` mm off. `k` is mm per font unit.
function loops(commands, k, tol) {
  const out = []; let cur = [], x = 0, y = 0;
  const put = (px, py) => { cur.push([px * k, py * k]); x = px; y = py; };
  const end = () => { if (cur.length > 2) out.push(cur); cur = []; };
  const count = (...d) => Math.min(60, Math.max(1, Math.ceil(Math.sqrt(Math.max(...d) * k / tol / 4))));
  for (const c of commands) {
    if (c.type === 'M') { end(); put(c.x, c.y); }
    else if (c.type === 'L') put(c.x, c.y);
    else if (c.type === 'Q') {
      const [a, b] = [x, y], n = count(Math.hypot(a - 2 * c.x1 + c.x, b - 2 * c.y1 + c.y));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; put(u * u * a + 2 * u * t * c.x1 + t * t * c.x, u * u * b + 2 * u * t * c.y1 + t * t * c.y); }
    } else if (c.type === 'C') {
      const [a, b] = [x, y], n = count(3 * Math.hypot(a - 2 * c.x1 + c.x2, b - 2 * c.y1 + c.y2), 3 * Math.hypot(c.x1 - 2 * c.x2 + c.x, c.y1 - 2 * c.y2 + c.y));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; put(u ** 3 * a + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, u ** 3 * b + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y); }
    } else if (c.type === 'Z') end();
  }
  end();
  return out;
}

// ---------- bold, italic and underline ----------
// Text is a string, or runs of it: [{ text, b, i, u }], where b, i and u mark bold, italic and underlined.
const runsOf = text => (typeof text === 'string' ? [{ text }] : text);
export const plain = text => runsOf(text).map(r => r.text).join('');
/** The runs of each line. */
export function splitLines(text) {
  const lines = [[]];
  for (const r of runsOf(text)) r.text.replace(/\r/g, '').split('\n').forEach((t, i) => { if (i) lines.push([]); if (t) lines.at(-1).push({ ...r, text: t }); });
  return lines;
}

const SLANT = Math.tan(12 * Math.PI / 180);
const BOLD = 0.028; // added to each side of a stroke, in heights of a capital M
const UNDER = 0.1; // thickness of an underline, and the gap above it, in the same heights
/**
 * The best font for a run: a real bold or italic where there is one, and what is left to imitate.
 * @param faces a font, or { regular, b, i, bi } where all but the first may be missing
 */
function faceFor(faces, { b, i }) {
  if (faces.charToGlyph) return { font: faces, thicken: !!b, slant: !!i };
  if (b && i && faces.bi) return { font: faces.bi };
  if (b && faces.b) return { font: faces.b, slant: !!i };
  if (i && faces.i) return { font: faces.i, thicken: !!b };
  return { font: faces.regular, thicken: !!b, slant: !!i };
}

const C = ClipperLib, U = 1000;
/** One letter's loops, cleaned so that outlines run one way and holes the other, then thickened and slanted. */
function shape(loops, grow, cap, slant) {
  const c = new C.Clipper(), clean = new C.Paths();
  c.AddPaths(loops.map(p => p.map(([x, y]) => ({ X: Math.round(x * U), Y: Math.round(y * U) }))), C.PolyType.ptSubject, true);
  c.Execute(C.ClipType.ctUnion, clean, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  let out = clean;
  if (grow) {
    const o = new C.ClipperOffset(3, 0.02 * U); out = new C.Paths();
    o.AddPaths(clean, C.JoinType.jtMiter, C.EndType.etClosedPolygon);
    o.Execute(out, grow * U);
  }
  // Thickening also adds height, so squeeze it back to between the same lines.
  const squeeze = cap / (cap + 2 * grow);
  return out.map(p => p.map(q => { const y = grow ? (q.Y / U + grow) * squeeze : q.Y / U; return [q.X / U + grow + (slant ? y * SLANT : 0), y]; }));
}

/**
 * Lays out one stamp's text.
 * @param faces a font, or { regular, b, i, bi }
 * @param text a string, or runs of it marked bold, italic or underlined
 * @returns {{lines: number[][][][], missing: string[]}} the loops of each line, and characters the font lacks
 */
export function layout(faces, text, { letterSize, lineSpacing, align, style }) {
  const tol = style === 'balloon' ? Math.min(0.015, letterSize * 0.00015) : 0.015; // mm; the rounded surface shows finer steps
  const base = faces.charToGlyph ? faces : faces.regular, { all, cap: capUnits } = capitals(base);
  const cap = capUnits * letterSize / all; // mm
  const missing = new Set(), rows = [], made = new Map(); let down = 0;
  for (const line of splitLines(text)) {
    const chars = line.flatMap(r => { const face = faceFor(faces, r); return [...r.text.replace(/\t/g, '    ').normalize('NFC')].map(c => ({ c, u: !!r.u, key: `${!!r.b}${!!r.i}`, ...face })); });
    const shapes = [], bars = []; let x = 0, before = null, lead = 0, trail = 0, inked = false;
    for (const { c, u, key, font, thicken, slant } of chars) {
      // Every version of a font is set at the same scale, so they line up.
      const k = letterSize / all * base.unitsPerEm / font.unitsPerEm, from = x, grow = thicken ? BOLD * cap : 0;
      if (/\s/.test(c)) {
        x += (font.charToGlyph(' ').advanceWidth || font.unitsPerEm / 4) * k; before = null;
        if (!u) { if (!inked) lead += x - from; trail += x - from; }
      } else if (!has(font, c)) { missing.add(c); before = null; continue; }
      else {
        const g = font.charToGlyph(c), id = key + c;
        if (before?.key === key) x += (font.getKerningValue(before.g, g) || 0) * k;
        if (!made.has(id)) made.set(id, shape(loops(g.path.commands, k, tol), grow, cap, slant));
        for (const p of made.get(id)) shapes.push(p.map(([a, b]) => [a + x, b - down]));
        x += g.advanceWidth * k + 2 * grow; before = { key, g }; inked = true; trail = 0;
      }
      if (u) { // carries on from the last letter's line, if there is one
        if (bars.at(-1)?.[1] === from) bars.at(-1)[1] = x; else bars.push([from, x]);
        inked = true; trail = 0;
      }
    }
    const top = -down - UNDER * cap;
    for (const [a, b] of bars) shapes.push([[a, top - UNDER * cap], [b, top - UNDER * cap], [b, top], [a, top]]);
    down += lineSpacing * cap + (bars.length ? 2 * UNDER * cap : 0); // room for the underline
    if (!shapes.length) continue;
    // The line reaches from its first ink to its last, plus any spaces typed at either end.
    const xs = shapes.flat().map(p => p[0]);
    rows.push({ shapes, x0: xs.reduce((a, b) => Math.min(a, b)) - lead, x1: xs.reduce((a, b) => Math.max(a, b)) + trail });
  }
  const place = { left: r => -r.x0, center: r => -(r.x0 + r.x1) / 2, right: r => -r.x1 }[align];
  return { lines: rows.map(r => { const dx = place(r); return r.shapes.map(s => s.map(([x, y]) => [x + dx, y])); }), missing: [...missing] };
}
