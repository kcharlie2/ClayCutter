// The flat preview of text: the stamps at their finished size on a millimetre grid, drawn from outlines in mm, y up.
import { tenths } from '../inches.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const f = n => +n.toFixed(3);
const size = n => `${+n.toFixed(1)} mm (${tenths(n)} in)`;
const box = (x, y, w, h) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;

/** Where the ink of a stamp's lines starts and ends. */
export function bounds(lines) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lines) for (const p of l) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** @param pad space around the text to the edge of the plate, or 0 without one. @param flip draws the text backwards */
export function drawPreview(svg, stamps, { pad, border, flip }) {
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  if (!stamps.length) return svg.replaceChildren();
  const GAP = Math.max(4, pad), all = stamps.map(bounds), one = stamps.length === 1;
  const w = Math.max(...all.map(b => b.w)) + 2 * pad, h = all.reduce((s, b) => s + b.h + 2 * pad, 0) + GAP * (all.length - 1);
  const px = Math.max(Math.min((W - (one ? 130 : 48)) / w, (H - (one ? 130 : 48)) / h), 0.05); // screen pixels per mm
  const x0 = (W - w * px) / 2, y0 = (H - h * px) / 2, x1 = x0 + w * px, y1 = y0 + h * px;
  const step = [1, 5, 10, 50, 100].find(s => s * px >= 12) ?? 500, g = step * px, art = [];
  let y = 0;
  stamps.forEach((lines, i) => {
    const b = all[i], pw = b.w + 2 * pad, ph = b.h + 2 * pad, x = (w - pw) / 2, mid = (b.x0 + b.x1) / 2;
    if (pad) {
      art.push(el('path', { class: 'plate', d: box(x, y, pw, ph) }));
      if (border > 0) art.push(el('path', { class: 'ink', 'fill-rule': 'evenodd', d: box(x, y, pw, ph) + (2 * border < Math.min(pw, ph) ? box(x + border, y + border, pw - 2 * border, ph - 2 * border) : '') }));
    }
    const d = lines.flat().map(p => 'M' + p.map(([a, c]) => `${f(w / 2 + (flip ? mid - a : a - mid))} ${f(y + pad + b.y1 - c)}`).join('L') + 'Z').join('');
    art.push(el('path', { class: 'ink', d }));
    y += ph + GAP;
  });
  const across = y1 + 34, down = x1 + 34;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.replaceChildren(
    el('defs', {}, el('pattern', { id: 'text-grid', width: g, height: g, x: x0, y: y0, patternUnits: 'userSpaceOnUse' }, el('path', { d: `M${g} 0H0V${g}`, class: 'grid' }))),
    el('rect', { width: W, height: H, fill: 'url(#text-grid)' }),
    el('g', { transform: `translate(${x0} ${y0}) scale(${px})` }, ...art),
    ...(one ? [
      el('path', { class: 'dim', d: `M${x0} ${across}H${x1}M${x0} ${across - 5}v10M${x1} ${across - 5}v10M${down} ${y0}V${y1}M${down - 5} ${y0}h10M${down - 5} ${y1}h10` }),
      el('text', { x: W / 2, y: across + 20, 'text-anchor': 'middle' }, size(w)),
      el('text', { 'text-anchor': 'middle', transform: `translate(${down + 18} ${H / 2}) rotate(-90)` }, size(h)),
    ] : []),
  );
  return step;
}
