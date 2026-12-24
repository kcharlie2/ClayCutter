// The flat preview: the drawing as the tool reads it, at its finished size on a millimetre grid.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const mm = n => `${+n.toFixed(1)} mm`;

let shapes = [];
export function setItems(items) {
  // A drawing with only white in it is treated as ink, as the model does.
  const allPaper = !items.some(i => i.fill === 'ink' || i.stroke === 'ink'), tone = t => (t && allPaper ? 'ink' : t);
  shapes = items.map(i => ({
    fill: tone(i.fill), stroke: tone(i.stroke), sw: i.sw, rule: i.rule, cap: i.cap, join: i.join,
    d: i.subs.map(s => 'M' + s.pts.map(p => p.map(n => +n.toPrecision(7)).join(' ')).join('L') + (s.closed ? 'Z' : '')).join(''),
  }));
}

/** @param view {{bounds, size: number[], mirror: boolean, wall: number|null}} wall is set for cutters, whose lines are cut at that thickness */
export function drawPreview(svg, { bounds: b, size: [w, h], mirror, wall }) {
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  const px = Math.max(Math.min((W - 130) / (w || 1), (H - 130) / (h || 1)), 0.1); // screen pixels per mm
  const x0 = (W - w * px) / 2, y0 = (H - h * px) / 2, x1 = x0 + w * px, y1 = y0 + h * px;
  const step = [1, 5, 10, 50, 100].find(s => s * px >= 12) ?? 500, g = step * px;
  const sx = b.w ? w * px / b.w : 1, sy = b.h ? h * px / b.h : 1;

  const fills = [], strokes = [];
  for (const s of shapes) {
    const cut = wall !== null && s.stroke === 'ink';
    if (s.fill && !cut) fills.push(el('path', { d: s.d, class: s.fill, 'fill-rule': s.rule }));
    if (cut) strokes.push(el('path', { d: s.d, class: 'line', 'stroke-width': Math.max(wall * px, 1), 'vector-effect': 'non-scaling-stroke', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    else if (s.stroke && wall === null) fills.push(el('path', { d: s.d, class: `line ${s.stroke}`, 'stroke-width': s.sw, 'stroke-linecap': s.cap, 'stroke-linejoin': s.join }));
  }
  const place = `translate(${mirror ? x1 : x0} ${y0}) scale(${mirror ? -sx : sx} ${sy}) translate(${-b.x} ${-b.y})`;
  const across = y1 + 34, down = x1 + 34;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.replaceChildren(
    el('defs', {}, el('pattern', { id: 'grid', width: g, height: g, x: x0, y: y0, patternUnits: 'userSpaceOnUse' }, el('path', { d: `M${g} 0H0V${g}`, class: 'grid' }))),
    el('rect', { width: W, height: H, fill: 'url(#grid)' }),
    el('g', { transform: place }, ...fills, ...strokes),
    el('path', { class: 'dim', d: `M${x0} ${across}H${x1}M${x0} ${across - 5}v10M${x1} ${across - 5}v10M${down} ${y0}V${y1}M${down - 5} ${y0}h10M${down - 5} ${y1}h10` }),
    el('text', { x: (x0 + x1) / 2, y: across + 20, 'text-anchor': 'middle' }, mm(w)),
    el('text', { 'text-anchor': 'middle', transform: `translate(${down + 18} ${(y0 + y1) / 2}) rotate(-90)` }, mm(h)),
  );
  return step;
}
