// The flat preview: the drawing as the tool reads it, at its finished size on a
// millimetre grid, with drawn lines in one color and filled shapes in another. Clicking a line or shape leaves it out or brings it back.
// For a roller a second picture shows its surface unrolled flat, with every copy of the drawing on it.
import { tenths } from './inches.js';
import { inside, kindOf } from '../src/pieces.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const mm = n => `${+n.toFixed(1)} mm / ${tenths(n)} in`;
const REACH = 9; // how near a click has to be to a line, in pixels

// The millimetre grid behind a picture, lined up with x0, y0, with `px` screen pixels to a mm.
function ground(svg, px, x0, y0) {
  const step = [1, 5, 10, 50, 100].find(s => s * px >= 12) ?? 500, g = step * px, id = `${svg.id}-grid`;
  return { step, grid: [
    el('defs', {}, el('pattern', { id, width: g, height: g, x: x0, y: y0, patternUnits: 'userSpaceOnUse' }, el('path', { d: `M${g} 0H0V${g}`, class: 'grid' }))),
    el('rect', { width: svg.clientWidth, height: svg.clientHeight, fill: `url(#${id})` }),
  ] };
}
// A width below and a height to the right, each from one end to the other at a distance.
const measures = ([x0, x1, across], [y0, y1, down], w, h) => [
  el('path', { class: 'dim', d: `M${x0} ${across}H${x1}M${x0} ${across - 5}v10M${x1} ${across - 5}v10M${down} ${y0}V${y1}M${down - 5} ${y0}h10M${down - 5} ${y1}h10` }),
  el('text', { x: (x0 + x1) / 2, y: across + 20, 'text-anchor': 'middle' }, w),
  el('text', { 'text-anchor': 'middle', transform: `translate(${down + 18} ${(y0 + y1) / 2}) rotate(-90)` }, h),
];

/**
 * @param toggle called with the number of the piece that was clicked
 * @param surface the picture for the unrolled surface of a roller
 */
export function createPreview(svg, toggle, surface) {
  let shapes = [], view = null, at = null, hot = -1; // at: where the drawing sits on the screen
  const mark = el('path', { class: 'mark', 'vector-effect': 'non-scaling-stroke' });

  function setDrawing(items, pieces) {
    hot = -1;
    shapes = pieces.map(({ item, subs, idle }) => {
      const { fill, stroke, sw, rule, cap, join } = items[item], lines = subs.map(s => items[item].subs[s]);
      return { fill, stroke, sw, rule, cap, join, idle, lines, kind: kindOf(items[item]), d: lines.map(s => 'M' + s.pts.map(p => p.map(n => +n.toPrecision(7)).join(' ')).join('L') + (s.closed ? 'Z' : '')).join('') };
    });
  }

  // The drawing's lines and shapes as they go on the page.
  function parts(px) {
    const { wall, on } = view, fills = [], strokes = [], off = [];
    shapes.forEach((s, i) => {
      if (!on[i]) { off.push(el('path', { d: s.d, class: `off ${s.kind}`, 'vector-effect': 'non-scaling-stroke' })); return; }
      const cut = wall !== null && s.stroke === 'ink';
      if (s.fill && !cut) fills.push(el('path', { d: s.d, class: s.fill, 'fill-rule': s.rule }));
      if (cut) strokes.push(el('path', { d: s.d, class: 'line', 'stroke-width': Math.max(wall * px, 1), 'vector-effect': 'non-scaling-stroke', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      else if (s.stroke && wall === null) fills.push(el('path', { d: s.d, class: `line ${s.stroke}`, 'stroke-width': s.sw, 'stroke-linecap': s.cap, 'stroke-linejoin': s.join }));
    });
    return { fills, strokes, off };
  }
  /**
   * @param next {{full, bounds, size: number[], mirror: boolean, wall: number|null, on: boolean[], empty: boolean}}
   *   full is the box around the whole drawing and bounds the box around the parts in use, which measure `size` mm.
   *   wall is set for cutters, whose lines are cut at that thickness.
   */
  function draw(next) {
    view = next;
    const { full, bounds: b, size: [w, h], mirror, empty } = view, W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const ux = b.w ? w / b.w : h / b.h, uy = b.h ? h / b.h : ux; // mm in one SVG unit
    const px = Math.max(Math.min((W - 130) / (full.w * ux || 1), (H - 130) / (full.h * uy || 1)), 0.1); // screen pixels per mm
    const sx = ux * px, sy = uy * px, left = (W - full.w * sx) / 2, top = (H - full.h * sy) / 2;
    at = { X: x => (mirror ? W - left - (x - full.x) * sx : left + (x - full.x) * sx), Y: y => top + (y - full.y) * sy, sx };
    const [x0, x1] = [at.X(b.x), at.X(b.x + b.w)].sort((p, q) => p - q), y0 = at.Y(b.y), y1 = at.Y(b.y + b.h);
    const { step, grid } = ground(svg, px, x0, y0), { fills, strokes, off } = parts(px);
    const across = at.Y(full.y + full.h) + 34, down = W - left + 34;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren(
      ...grid,
      el('g', { transform: `translate(${at.X(0)} ${at.Y(0)}) scale(${mirror ? -sx : sx} ${sy})` }, ...fills, ...off, ...strokes, mark),
      ...(empty ? [] : measures([x0, x1, across], [y0, y1, down], mm(w), mm(h))),
    );
    point(hot);
    return step;
  }

  /**
   * Draws what goes on a roller, after `draw`.
   * @param roller its size from src/roller.js, with its `tiles` and whether the drawing is `turned` on its side
   */
  function drawRoller(roller) {
    const { bounds: b, size: [w, h], mirror, empty } = view, W = surface.clientWidth, H = surface.clientHeight;
    if (!W || !H) return;
    const px = Math.max(Math.min((W - 130) / roller.around, (H - 100) / roller.length), 0.01), cx = W / 2, cy = (H - 30) / 2;
    const left = cx - roller.around * px / 2, right = 2 * cx - left, top = cy - roller.length * px / 2, bottom = 2 * cy - top, band = (roller.length - roller.filled) / 2 * px;
    const ux = b.w ? w / b.w : h / b.h, sx = ux * px * (mirror ? -1 : 1), sy = (b.h ? h / b.h : ux) * px, mx = b.x + b.w / 2, my = b.y + b.h / 2;
    // From the drawing's own units to the screen, for the copy in the middle of `t`.
    const place = t => { const x = cx + t.x * px, y = cy - t.y * px; return `matrix(${(roller.turned ? [0, -sx, sy, 0, x - my * sy, y + mx * sx] : [sx, 0, 0, sy, x - mx * sx, y - my * sy]).join(' ')})`; };
    const { step, grid } = ground(surface, px, left, top), { fills, strokes } = parts(px), box = { x: left, y: top, width: right - left, height: bottom - top };
    surface.setAttribute('viewBox', `0 0 ${W} ${H}`);
    surface.replaceChildren(...grid,
      el('defs', {}, el('clipPath', { id: 'roller' }, el('rect', { ...box, y: top + band, height: box.height - 2 * band })), el('g', { id: 'copy' }, ...fills, ...strokes)),
      el('rect', { ...box, class: 'surface' }),
      ...(empty ? [] : [el('g', { 'clip-path': 'url(#roller)' }, ...roller.tiles.map(t => el('use', { href: '#copy', transform: place(t) }))),
        ...measures([left, right, bottom + 20], [top, bottom, right + 34], `${mm(roller.around)} around`, mm(roller.length))]));
    return step;
  }

  function point(i) {
    hot = i;
    mark.setAttribute('d', shapes[i]?.d ?? '');
    svg.style.cursor = i < 0 ? '' : 'pointer';
  }
  const canPick = () => view && shapes.filter(s => !s.idle).length > 1;
  // The piece under the pointer: the nearest line, or else the shape around it.
  function find(e) {
    if (!canPick()) return -1;
    const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, found = [];
    shapes.forEach((s, i) => {
      if (s.idle) return;
      const lines = s.lines.map(l => ({ closed: l.closed || !!s.fill, pts: l.pts.map(([a, b]) => [at.X(a), at.Y(b)]) }));
      const area = view.on[i] && (view.wall !== null ? s.fill && s.stroke !== 'ink' : s.fill === 'ink' || s.fill && !s.stroke);
      const thick = view.wall === null && s.stroke ? s.sw * at.sx / 2 : 0, d = Math.max(0, distance(lines, x, y) - thick);
      if (area && inside(lines.map(l => l.pts), x, y)) found.push({ i, d: Math.min(d, REACH) });
      else if (d <= REACH) found.push({ i, d });
    });
    const near = Math.min(...found.map(f => f.d));
    // Of lines drawn on top of each other, take the uppermost that is still in use.
    const best = found.filter(f => f.d <= near + 0.5).sort((p, q) => view.on[q.i] - view.on[p.i] || q.i - p.i)[0];
    return best ? best.i : -1;
  }
  svg.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { const i = find(e); if (i !== hot) point(i); } });
  svg.addEventListener('pointerleave', () => point(-1));
  svg.addEventListener('click', e => { const i = find(e); if (i >= 0) toggle(i); });
  // From the keyboard: arrows go through the pieces, and Space or Enter switches one.
  svg.addEventListener('keydown', e => {
    if (!canPick()) return;
    const turn = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (turn) { let i = hot < 0 && turn < 0 ? 0 : hot; do i = (i + turn + shapes.length) % shapes.length; while (shapes[i].idle); point(i); } else if ((e.key === ' ' || e.key === 'Enter') && hot >= 0) toggle(hot); else return;
    e.preventDefault();
    svg.dispatchEvent(new CustomEvent('piece', { detail: hot }));
  });
  svg.addEventListener('blur', () => point(-1));
  return { setDrawing, draw, drawRoller };
}

function distance(lines, x, y) {
  let best = Infinity;
  for (const { pts, closed } of lines) for (let i = closed ? 0 : 1; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i || pts.length) - 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return best;
}
