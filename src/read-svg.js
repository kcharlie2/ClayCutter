// Reads SVG text into flattened outlines. Needs no browser, so the command
// line tool and the web page share it.
import { DOMParser } from '@xmldom/xmldom';
import svgpath from 'svgpath';

const PX = 25.4 / 96;
const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, q: 0.25, px: PX, '': PX };
const INHERIT = { fill: 'black', stroke: 'none', 'stroke-width': '1', 'fill-rule': 'nonzero', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', visibility: 'visible', 'fill-opacity': '1', 'stroke-opacity': '1', color: 'black' };
const SKIP = new Set(['defs', 'symbol', 'clipPath', 'mask', 'marker', 'pattern', 'style', 'script', 'metadata', 'foreignObject', 'linearGradient', 'radialGradient', 'filter', 'title', 'desc']);
const kids = n => Array.from(n.childNodes ?? []).filter(c => c.nodeType === 1);
const nameOf = n => n.localName || n.nodeName.replace(/^.*:/, '');

// A length in user units; physical units are converted at 96 px to the inch.
function len(v, fallback = 0) {
  const m = /^\s*([-+]?[\d.]+(?:e[-+]?\d+)?)\s*([a-z]*)/i.exec(v ?? '');
  return m ? +m[1] * (m[2] ? (MM[m[2].toLowerCase()] ?? PX) / PX : 1) : fallback;
}
const alphaOf = v => (String(v).trim().endsWith('%') ? parseFloat(v) / 100 : parseFloat(v));

/** 'ink', 'paper' (white, which knocks out) or '' for unpainted. */
function tone(paint, alpha, color) {
  let p = String(paint).trim().toLowerCase();
  if (p === 'currentcolor') p = String(color).trim().toLowerCase();
  if (p === 'none' || p === 'transparent' || alpha < 0.05) return '';
  if (p === 'white' || p === 'snow') return 'paper';
  let rgb, a = 1, m;
  if ((m = /^#([0-9a-f]{3,8})$/.exec(p))) {
    const h = m[1].length < 6 ? [...m[1]].map(c => c + c).join('') : m[1];
    rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    if (h.length === 8) a = parseInt(h.slice(6), 16) / 255;
  } else if ((m = /^rgba?\(([^)]*)\)/.exec(p))) {
    const v = m[1].split(/[\s,/]+/).filter(Boolean);
    rgb = v.slice(0, 3).map(c => (c.endsWith('%') ? parseFloat(c) * 2.55 : +c));
    if (v[3]) a = alphaOf(v[3]);
  }
  if (a < 0.05) return '';
  return rgb && Math.min(...rgb) > 238 ? 'paper' : 'ink';
}

// ---------- CSS: tag, .class, #id and compounds of them ----------
const decls = text => Object.fromEntries((text ?? '').split(';').map(d => { const i = d.indexOf(':'); return i < 0 ? null : [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).replace(/!important/i, '').trim()]; }).filter(Boolean));
function readCss(css, warnings) {
  const rules = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--|-->/g, '').replace(/@[^{};]*;/g, '').replace(/@[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  for (const [, sels, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const raw of sels.split(',')) {
    const sel = raw.trim();
    if (!/^(\*|[\w-]+)?([.#][\w-]+)*$/.test(sel) || !sel) { warnings.add(`The style rule "${sel}" is not supported and was skipped.`); continue; }
    const tag = /^[\w-]+/.exec(sel)?.[0], ids = [...sel.matchAll(/#([\w-]+)/g)].map(m => m[1]), classes = [...sel.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
    rules.push({ tag, ids, classes, weight: ids.length * 1e4 + classes.length * 100 + (tag ? 1 : 0), set: decls(body) });
  }
  return rules.sort((a, b) => a.weight - b.weight);
}

// ---------- matrices [a b c d e f] ----------
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function transformOf(text) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, name, args] of (text ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = args.split(/[\s,]+/).filter(Boolean).map(parseFloat), r = v[0] * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    if (name === 'matrix') m = mul(m, v);
    else if (name === 'translate') m = mul(m, [1, 0, 0, 1, v[0], v[1] ?? 0]);
    else if (name === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (name === 'rotate') m = mul(mul(mul(m, [1, 0, 0, 1, v[1] ?? 0, v[2] ?? 0]), [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -(v[1] ?? 0), -(v[2] ?? 0)]);
    else if (name === 'skewX') m = mul(m, [1, 0, Math.tan(r), 1, 0, 0]);
    else if (name === 'skewY') m = mul(m, [1, Math.tan(r), 0, 1, 0, 0]);
  }
  return m;
}

// ---------- shapes ----------
function pathOf(e, tag) {
  const g = (k, d = 0) => len(e.getAttribute(k), d);
  const oval = (cx, cy, rx, ry) => (rx > 0 && ry > 0 ? `M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z` : '');
  switch (tag) {
    case 'path': return e.getAttribute('d') || '';
    case 'circle': return oval(g('cx'), g('cy'), g('r'), g('r'));
    case 'ellipse': return oval(g('cx'), g('cy'), g('rx'), g('ry'));
    case 'line': return `M${g('x1')} ${g('y1')}L${g('x2')} ${g('y2')}`;
    case 'polyline': case 'polygon': {
      const v = (e.getAttribute('points') || '').match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? [];
      return v.length < 4 ? '' : 'M' + v.slice(0, v.length & ~1).join(' ') + (tag === 'polygon' ? 'Z' : '');
    }
    case 'rect': {
      const x = g('x'), y = g('y'), w = g('width'), h = g('height');
      if (!(w > 0 && h > 0)) return '';
      const rx = Math.min(g('rx', g('ry')), w / 2), ry = Math.min(g('ry', g('rx')), h / 2);
      if (!(rx > 0 && ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      const a = `A${rx} ${ry} 0 0 1 `;
      return `M${x + rx} ${y}H${x + w - rx}${a}${x + w} ${y + ry}V${y + h - ry}${a}${x + w - rx} ${y + h}H${x + rx}${a}${x} ${y + h - ry}V${y + ry}${a}${x + rx} ${y}Z`;
    }
  }
  return null;
}

// Path text to subpaths of absolute lines and cubics, in root units.
function curvesOf(d, m, warnings) {
  const path = svgpath(d);
  if (path.err) warnings.add('Part of a path could not be read: ' + path.err);
  const subs = []; let sub = null, x = 0, y = 0, sx = 0, sy = 0;
  const begin = () => { if (!sub) subs.push(sub = { segs: [], start: [x, y], closed: false }); return sub.segs; };
  path.abs().unshort().unarc().matrix(m).iterate(s => {
    const [c, ...v] = s;
    if (c === 'M') { [x, y] = v; [sx, sy] = v; sub = null; return; }
    if (c === 'Z' || c === 'z') { if (sub) sub.closed = true; sub = null; x = sx; y = sy; return; }
    const segs = begin(), p = [x, y];
    if (c === 'L') segs.push([p, v]);
    else if (c === 'H') segs.push([p, [v[0], y]]);
    else if (c === 'V') segs.push([p, [x, v[0]]]);
    else if (c === 'C') segs.push([p, v.slice(0, 2), v.slice(2, 4), v.slice(4)]);
    else if (c === 'Q') { const q = v.slice(0, 2), e = v.slice(2); segs.push([p, [0, 1].map(i => p[i] + (q[i] - p[i]) * 2 / 3), [0, 1].map(i => e[i] + (q[i] - e[i]) * 2 / 3), e]); }
    [x, y] = segs[segs.length - 1].at(-1);
  });
  return subs;
}

function flatten(sub, tol) {
  const pts = [sub.start];
  const add = p => { const l = pts[pts.length - 1]; if (p.every(Number.isFinite) && (l[0] !== p[0] || l[1] !== p[1])) pts.push(p); };
  for (const s of sub.segs) {
    if (s.length === 2) { add(s[1]); continue; }
    const [a, b, c, d] = s;
    const bend = Math.max(Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]), Math.hypot(b[0] - 2 * c[0] + d[0], b[1] - 2 * c[1] + d[1]));
    const n = Math.min(200, Math.max(1, Math.ceil(Math.sqrt(0.75 * bend / tol)))); // keeps the chord error under tol
    for (let i = 1; i < n; i++) { const t = i / n, u = 1 - t; add([0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); }
    add(d);
  }
  const a = pts[0], b = pts[pts.length - 1], same = pts.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
  if (same) pts.pop();
  return { pts, closed: sub.closed || same };
}

/**
 * @returns {{items: {fill, stroke, sw, rule, cap, join, subs: {pts, closed}[]}[], unit: number, warnings: string[]}}
 *   unit is the size of one root user unit in mm.
 */
export function readSvg(text) {
  let root;
  try { root = new DOMParser({ onError: (level, m) => { if (level === 'fatalError') throw Error(m); } }).parseFromString(text.replace(/^\uFEFF/, '').trim(), 'image/svg+xml').documentElement; } catch { /* reported below */ }
  if (!root || nameOf(root) !== 'svg') throw Error('That is not a readable SVG file.');
  const warnings = new Set(), byId = new Map(); let css = '';
  (function scan(n) { const id = n.getAttribute('id'); if (id && !byId.has(id)) byId.set(id, n); if (nameOf(n) === 'style') css += n.textContent + '\n'; kids(n).forEach(scan); })(root);
  const rules = readCss(css, warnings);

  const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const [, n, u = ''] = /^\s*([\d.]+)\s*([a-z%]*)\s*$/i.exec(root.getAttribute('width') || '') ?? [];
  const wide = n > 0 && u.toLowerCase() in MM ? n * MM[u.toLowerCase()] : 0;
  const unit = vb.length === 4 && vb[2] > 0 && wide ? wide / vb[2] : PX;

  const found = [];
  (function walk(e, parent, m, alpha, depth, viaUse) {
    const tag = nameOf(e);
    if (tag === 'text') warnings.add('Text is skipped. Convert it to paths (outlines) in your drawing app first.');
    if (tag === 'image') warnings.add('Embedded pictures are skipped. Only vector shapes are used.');
    if (depth > 60 || SKIP.has(tag) && !(viaUse && tag === 'symbol')) return;
    const own = {}, classes = (e.getAttribute('class') || '').split(/\s+/), id = e.getAttribute('id');
    for (const k of [...Object.keys(INHERIT), 'opacity', 'display']) if (e.hasAttribute(k)) own[k] = e.getAttribute(k);
    for (const r of rules) if ((!r.tag || r.tag === tag) && r.ids.every(i => i === id) && r.classes.every(c => classes.includes(c))) Object.assign(own, r.set);
    Object.assign(own, decls(e.getAttribute('style')));
    if (own.display === 'none') return;
    const st = {};
    for (const k in INHERIT) st[k] = own[k] && own[k] !== 'inherit' ? own[k] : parent[k];
    if (own.opacity) alpha *= alphaOf(own.opacity);
    m = mul(m, transformOf(own.transform ?? e.getAttribute('transform')));
    if (e.hasAttribute('clip-path') || own['clip-path'] || e.hasAttribute('mask')) warnings.add('Clipping and masks are ignored, so hidden parts may show.');
    if (tag === 'use' || tag === 'svg' && depth) m = mul(m, [1, 0, 0, 1, len(e.getAttribute('x')), len(e.getAttribute('y'))]);
    if (tag === 'use') {
      const to = byId.get((e.getAttribute('href') || e.getAttribute('xlink:href') || '').replace(/^#/, ''));
      if (to) walk(to, st, m, alpha, depth + 1, true);
      return;
    }
    const d = pathOf(e, tag);
    if (d === null) { for (const k of kids(e)) walk(k, st, m, alpha, depth + 1); return; }
    if (!d || st.visibility !== 'visible') return;
    const sw = len(st['stroke-width'], 1) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const item = { fill: tag === 'line' ? '' : tone(st.fill, alpha * alphaOf(st['fill-opacity']), st.color), stroke: sw > 0 ? tone(st.stroke, alpha * alphaOf(st['stroke-opacity']), st.color) : '', sw, rule: st['fill-rule'], cap: st['stroke-linecap'], join: st['stroke-linejoin'] };
    if (item.fill || item.stroke) found.push([item, curvesOf(d, m, warnings)]);
  })(root, INHERIT, [1, 0, 0, 1, 0, 0], 1, 0);

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [, subs] of found) for (const s of subs) for (const g of s.segs) for (const [x, y] of g) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const tol = Math.max(x1 - x0, y1 - y0) / 10000;
  const items = found.map(([item, subs]) => ({ ...item, subs: subs.map(s => flatten(s, tol)).filter(s => s.pts.length > 1) })).filter(i => i.subs.length);
  if (!items.length) throw Error([...warnings][0] ?? 'No visible lines or shapes were found in this SVG.');
  return { items, unit, warnings: [...warnings] };
}
