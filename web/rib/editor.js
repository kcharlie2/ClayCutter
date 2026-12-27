// The drawing board: shows the working edge between pot and rib, and lets people move, add and draw points.
import { sample, pieces, fit, settle, smooth, length } from '../../src/rib/line.js';

const f = n => +n.toFixed(2), d = (pts, X, Y) => 'M' + pts.map(p => f(X(p[0])) + ' ' + f(Y(p[1]))).join('L');

/**
 * @param on.now     returns { nodes, line, shape, slope }: the line, and the rib's outline from src/rib.js
 * @param on.edit    called with new nodes while they change
 * @param on.commit  called when a change is complete, so that it can be undone
 * @param on.state   called when the selection or the tool changes
 */
export function createEditor(svg, on) {
  let tool = 'move', pick = null, view = null, drag = null, pending = null, hover = null, stroke = null, kind = 'c', snap = false;
  const node = () => (pick?.node !== undefined ? on.now().nodes[pick.node] : null);
  const at = e => { const r = svg.getBoundingClientRect(), { s, left, base } = view; return [Math.max(1, (e.clientX - r.left - left) / s), Math.max(0, (base - (e.clientY - r.top)) / s)]; };
  const grid = v => (snap ? Math.round(v) : Math.round(v * 10) / 10);
  const say = () => { on.state({ tool, node: node(), piece: pick?.piece, points: pending?.length ?? 0 }); draw(); };

  function draw() {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const { nodes, line, shape, slope } = on.now(), old = tool !== 'move';
    if (!drag && !stroke && !(pending?.length)) { // the scale holds still while something moves
      const wide = Math.max(shape.right, 60), high = Math.max(shape.top, 60), s = Math.min((W - 52) / wide, (H - 62) / high);
      view = { s, left: Math.max(26, (W - wide * s) / 2), base: H - 34 };
    }
    const { s, left, base } = view, X = x => left + x * s, Y = y => base - y * s;
    const step = [5, 10, 20, 50, 100].find(n => n * s >= 24) ?? 200, out = [];
    let g = ''; for (let x = 0; X(x) < W; x += step) g += `M${f(X(x))} 0V${base}`; for (let y = step; Y(y) > 0; y += step) g += `M${f(left)} ${f(Y(y))}H${W}`;
    out.push(`<path class="grid" d="${g}"/>`);
    const top = line[line.length - 1];
    out.push(`<g class="${old ? 'old' : ''}"><path class="clay" d="${d([[0, 0], ...line, [0, top[1]]], X, Y)}Z"/>`,
      `<clipPath id="rib-in"><path d="${d(shape.poly, X, Y)}Z"/></clipPath><path class="plate" d="${d(shape.poly, X, Y)}Z${shape.hole ? d(shape.hole.pts, X, Y) + 'Z' : ''}"/>`,
      slope > 0 ? `<path class="slope" clip-path="url(#rib-in)" stroke-width="${f(2 * slope * s)}" d="${d(shape.work, X, Y)}"/>` : '',
      `<path class="edge" d="${d(line, X, Y)}"/></g>`);
    out.push(`<line class="axis" x1="${f(left)}" x2="${f(left)}" y1="0" y2="${base}"/><line class="wheel" x1="0" x2="${W}" y1="${base}" y2="${base}"/>`,
      `<text x="${f(left)}" y="${base + 20}" text-anchor="${left < 60 ? 'start' : 'middle'}">Center of the pot</text>`);
    if (!old) {
      const free = left + (left < 60 ? 122 : 66), end = X(shape.right) - 6; // the first label ends before `free`; this one is about 145 wide
      out.push(`<text x="${f(Math.max(end, free + 145))}" y="${base + 20}" text-anchor="end">Rib rests on the wheel</text>`);
      pieces(nodes).forEach((p, i) => out.push(pick?.piece === i ? `<path class="edge on" d="${d(p, X, Y)}"/>` : '', `<path class="hit" data-piece="${i}" d="${d(p, X, Y)}"/>`));
      nodes.forEach((n, i) => {
        const x = f(X(n.x)), y = f(Y(n.y)), c = `class="node${pick?.node === i ? ' on' : ''}"`;
        out.push(n.s || i === 0 || i === nodes.length - 1 ? `<circle ${c} cx="${x}" cy="${y}" r="7"/>` : `<rect ${c} x="${f(x - 6.5)}" y="${f(y - 6.5)}" width="13" height="13"/>`, `<circle class="grab" data-node="${i}" cx="${x}" cy="${y}" r="17"/>`);
      });
      const n = node(); if (n && drag) label(n.x, n.y);
    }
    if (pending) {
      const ghost = hover && pending.length ? [...pending, { x: hover[0], y: hover[1], s: 0, k: 'l' }] : pending;
      if (ghost.length > 1) out.push(`<path class="edge" d="${d(sample(tidy(ghost)), X, Y)}"/>`);
      for (const n of pending) out.push(`<circle class="node" cx="${f(X(n.x))}" cy="${f(Y(n.y))}" r="7"/>`);
      if (hover) label(...hover);
    }
    if (stroke?.length > 1) out.push(`<path class="edge" d="${d(stroke, X, Y)}"/>`);
    function label(x, y) { const right = X(x) < W - 190; out.push(`<text class="big" x="${f(X(x) + (right ? 16 : -16))}" y="${f(Math.max(18, Y(y) - 12))}" text-anchor="${right ? 'start' : 'end'}">${f(2 * x)} mm across, ${f(y)} up</text>`); }
    svg.innerHTML = out.join('');
  }

  // A point flows smoothly only where one of its pieces is curved.
  const tidy = list => list.map((n, i) => ({ ...n, s: i && i < list.length - 1 && (list[i - 1].k === 'c' || n.k === 'c') ? 1 : 0 }));

  function insert(i, x, y) {
    const nodes = on.now().nodes.map(n => ({ ...n })), k = nodes[i].k;
    nodes.splice(i + 1, 0, { x, y, s: k === 'c' ? 1 : 0, k }); pick = { node: i + 1 };
    on.edit(nodes);
  }
  function remove() {
    const { nodes } = on.now(); if (!node() || nodes.length < 3) return;
    const next = nodes.filter((_, i) => i !== pick.node).map(n => ({ ...n })), low = next[0].y;
    next.forEach(n => { n.y = Math.max(0, n.y - low); }); pick = null; on.edit(next); on.commit(); say();
  }
  /** Moves the selected point. The foot stays on the wheel. */
  function move(x, y) {
    const nodes = on.now().nodes.map(n => ({ ...n })), n = nodes[pick.node];
    n.x = Math.max(1, x); n.y = pick.node === 0 ? 0 : Math.max(0, y);
    if (pick.node === nodes.length - 1) n.y = Math.max(n.y, 10);
    on.edit(nodes);
  }
  function accept(nodes) {
    const low = Math.min(...nodes.map(n => n.y)), high = Math.max(...nodes.map(n => n.y));
    pending = stroke = hover = null; tool = 'move'; pick = null;
    if (high - low >= 10) { const foot = nodes[0].y <= nodes[nodes.length - 1].y ? nodes[0] : nodes[nodes.length - 1]; on.edit(settle(nodes, Math.max(4, foot.x))); on.commit('drawn'); say(); return true; }
    say(); return false;
  }
  function finish() { if (tool === 'points' && pending?.length > 1) accept(tidy(pending)); }
  function setTool(t) { tool = t; pick = hover = stroke = drag = null; pending = t === 'points' ? [] : null; svg.classList.toggle('drawing', t !== 'move'); say(); }

  svg.addEventListener('pointerdown', e => {
    if (e.button) return;
    if (tool !== 'move') { // while drawing, a finger must not scroll or start two strokes
      svg.setPointerCapture(e.pointerId); const [x, y] = at(e).map(grid);
      if (tool === 'free') { stroke = [at(e)]; return; }
      const last = pending[pending.length - 1];
      if (last && Math.hypot(last.x - x, last.y - y) * view.s < 8) { if (pending.length > 1) finish(); return; }
      pending.push({ x, y, s: 0, k: kind }); hover = null; say(); return;
    }
    const { node: n, piece: p } = e.target.dataset;
    pick = n !== undefined ? { node: +n } : p !== undefined ? { piece: +p } : null;
    if (pick) { svg.setPointerCapture(e.pointerId); const [x, y] = at(e), q = node(); drag = { x: e.clientX, y: e.clientY, off: q ? [q.x - x, q.y - y] : [0, 0], moved: false }; }
    say();
  });
  svg.addEventListener('pointermove', e => {
    if (stroke) { const p = at(e), l = stroke[stroke.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) * view.s > 2) { stroke.push(p); draw(); } return; }
    if (pending) { hover = at(e).map(grid); draw(); return; }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true; const [x, y] = at(e);
    if (pick.piece !== undefined) insert(pick.piece, grid(x), grid(y)); else move(grid(x + drag.off[0]), grid(y + drag.off[1]));
    on.state({ tool, node: node(), points: 0 });
  });
  const up = e => {
    if (stroke) { const p = stroke; stroke = null; if (e.type === 'pointercancel' || length(p) < 12 || !accept(fit(smooth(p, 6), 1))) { stroke = null; say(); } svg.classList.toggle('drawing', tool !== 'move'); return; }
    if (drag) { const { moved } = drag; drag = null; if (moved) on.commit(); say(); }
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => { if (hover) { hover = null; draw(); } });
  svg.addEventListener('dblclick', e => { const p = e.target.dataset.piece; if (tool === 'move' && p !== undefined) { insert(+p, ...at(e).map(grid)); on.commit(); say(); } });
  svg.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 5 : snap ? 1 : 0.5, by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key], count = on.now().nodes.length;
    if (tool === 'points') { if (e.key === 'Enter') finish(); else if (e.key === 'Escape') setTool('move'); else if (e.key === 'Backspace') { pending.pop(); say(); } else return; svg.classList.toggle('drawing', tool !== 'move'); }
    else if (e.key === ']' || e.key === '[') { pick = { node: ((pick?.node ?? (e.key === ']' ? -1 : count)) + (e.key === ']' ? 1 : -1) + count) % count }; say(); }
    else if (by && node()) { const n = node(); move(n.x + by[0], n.y + by[1]); on.commit('nudge'); say(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && node()) remove();
    else if (e.key === 'Escape') { pick = null; if (tool !== 'move') setTool('move'); say(); }
    else return;
    e.preventDefault();
  });
  new ResizeObserver(draw).observe(svg);

  return {
    draw, remove, setTool, move, cancel: () => setTool('move'),
    finish() { finish(); svg.classList.toggle('drawing', tool !== 'move'); },
    clear() { if (tool !== 'move') setTool('move'); pick = null; say(); },
    set kind(v) { kind = v; if (pending?.length) pending[pending.length - 1].k = v; draw(); },
    set snap(v) { snap = v; },
    /** Changes the selected point or piece. */
    change(set) {
      const i = pick?.node ?? pick?.piece; if (i === undefined) return;
      const nodes = on.now().nodes.map(n => ({ ...n })); Object.assign(nodes[i], set);
      if (set.s && nodes[i - 1]?.k === 'l' && nodes[i].k === 'l') nodes[i].k = nodes[i - 1].k = 'c'; // two straight pieces can't flow into each other
      on.edit(nodes); on.commit(); say();
    },
    split() {
      const i = pick?.piece; if (i === undefined) return;
      const p = pieces(on.now().nodes)[i], m = p[Math.floor(p.length / 2)]; insert(i, f(m[0]), f(m[1])); on.commit(); say();
    },
  };
}
