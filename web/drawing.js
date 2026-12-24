// The flat preview: the drawing as the tool reads it, at its finished size on a
// millimetre grid, with drawn lines in one color and filled shapes in another. Clicking a line or shape leaves it out or brings it back.
import { tenths } from './inches.js';
import { inside, kindOf } from '../src/pieces.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const mm = n => `${+n.toFixed(1)} mm / ${tenths(n)} in`;
const REACH = 9; // how near a click has to be to a line, in pixels

/** @param toggle called with the number of the piece that was clicked */
export function createPreview(svg, toggle) {
  let shapes = [], view = null, at = null, hot = -1; // at: where the drawing sits on the screen
  const mark = el('path', { class: 'mark', 'vector-effect': 'non-scaling-stroke' });

  function setDrawing(items, pieces) {
    hot = -1;
    shapes = pieces.map(({ item, subs, idle }) => {
      const { fill, stroke, sw, rule, cap, join } = items[item], lines = subs.map(s => items[item].subs[s]);
      return { fill, stroke, sw, rule, cap, join, idle, lines, kind: kindOf(items[item]), d: lines.map(s => 'M' + s.pts.map(p => p.map(n => +n.toPrecision(7)).join(' ')).join('L') + (s.closed ? 'Z' : '')).join('') };
    });
  }

  /**
   * @param next {{full, bounds, size: number[], mirror: boolean, wall: number|null, on: boolean[], empty: boolean}}
   *   full is the box around the whole drawing and bounds the box around the parts in use, which measure `size` mm.
   *   wall is set for cutters, whose lines are cut at that thickness.
   */
  function draw(next) {
    view = next;
    const { full, bounds: b, size: [w, h], mirror, wall, on, empty } = view, W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const ux = b.w ? w / b.w : h / b.h, uy = b.h ? h / b.h : ux; // mm in one SVG unit
    const px = Math.max(Math.min((W - 130) / (full.w * ux || 1), (H - 130) / (full.h * uy || 1)), 0.1); // screen pixels per mm
    const sx = ux * px, sy = uy * px, left = (W - full.w * sx) / 2, top = (H - full.h * sy) / 2;
    at = { X: x => (mirror ? W - left - (x - full.x) * sx : left + (x - full.x) * sx), Y: y => top + (y - full.y) * sy, sx };
    const [x0, x1] = [at.X(b.x), at.X(b.x + b.w)].sort((p, q) => p - q), y0 = at.Y(b.y), y1 = at.Y(b.y + b.h);
    const step = [1, 5, 10, 50, 100].find(s => s * px >= 12) ?? 500, g = step * px;

    const fills = [], strokes = [], off = [];
    shapes.forEach((s, i) => {
      if (!on[i]) { off.push(el('path', { d: s.d, class: `off ${s.kind}`, 'vector-effect': 'non-scaling-stroke' })); return; }
      const cut = wall !== null && s.stroke === 'ink';
      if (s.fill && !cut) fills.push(el('path', { d: s.d, class: s.fill, 'fill-rule': s.rule }));
      if (cut) strokes.push(el('path', { d: s.d, class: 'line', 'stroke-width': Math.max(wall * px, 1), 'vector-effect': 'non-scaling-stroke', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      else if (s.stroke && wall === null) fills.push(el('path', { d: s.d, class: `line ${s.stroke}`, 'stroke-width': s.sw, 'stroke-linecap': s.cap, 'stroke-linejoin': s.join }));
    });
    const across = at.Y(full.y + full.h) + 34, down = W - left + 34;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren(
      el('defs', {}, el('pattern', { id: 'grid', width: g, height: g, x: x0, y: y0, patternUnits: 'userSpaceOnUse' }, el('path', { d: `M${g} 0H0V${g}`, class: 'grid' }))),
      el('rect', { width: W, height: H, fill: 'url(#grid)' }),
      el('g', { transform: `translate(${at.X(0)} ${at.Y(0)}) scale(${mirror ? -sx : sx} ${sy})` }, ...fills, ...off, ...strokes, mark),
      ...(empty ? [] : [
        el('path', { class: 'dim', d: `M${x0} ${across}H${x1}M${x0} ${across - 5}v10M${x1} ${across - 5}v10M${down} ${y0}V${y1}M${down - 5} ${y0}h10M${down - 5} ${y1}h10` }),
        el('text', { x: (x0 + x1) / 2, y: across + 20, 'text-anchor': 'middle' }, mm(w)),
        el('text', { 'text-anchor': 'middle', transform: `translate(${down + 18} ${(y0 + y1) / 2}) rotate(-90)` }, mm(h)),
      ]),
    );
    point(hot);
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
  return { setDrawing, draw };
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
