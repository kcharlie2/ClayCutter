// Making a rib: its settings, undo, uploads and downloads. Everything it uses on the page has an id or name that starts with rib-.
import { PRINTERS } from '../../src/bambu.js';
import { OPTIONS, DEFAULTS, clean } from '../../src/rib/options.js';
import { SHAPES } from '../../src/rib/shapes.js';
import { sample, extent, settle, fit, smooth, doublesBack, resample, length } from '../../src/rib/line.js';
import { outline, ribMesh } from '../../src/rib/rib.js';
import { pot as potOf } from '../../src/rib/pot.js';
import { toStl } from '../../src/stl.js';
import { linesFromSvg, linesFromPicture } from '../../src/rib/from-drawing.js';
import { INCH, tenths, small, boxed, toMm } from '../inches.js';
import { isPicture, readPicture } from '../picture.js';
import { createEditor } from './editor.js';
import { createModelView } from './model.js';

const $ = id => document.getElementById(`rib-${id}`), all = q => document.querySelectorAll(q);
const STORE = 'clay-rib-maker';
const SIZES = { height: { label: 'Height', min: 10, max: 300, step: 1 }, width: { label: 'Widest part', min: 10, max: 400, step: 1 }, foot: { label: 'Foot', min: 8, max: 250, step: 1 } };
const GROUPS = [
  ['Thickness and taper', ['thick', 'sides', 'edge', 'taper']],
  ['Body of the rib', ['body', 'above', 'hole', 'corner', 'soft']],
  ['Pot in the 3D view', ['wall', 'angle', 'shrink']],
];

// ---------- controls ----------
const slider = (id, { label, min, max, step, unit = 'mm' }) => `<div class="field${unit === 'mm' ? '' : ' alone'}" data-field="rib-${id}"><label for="rib-${id}">${label}</label>
  <span class="num"><input type="number" id="rib-${id}" min="${min}" step="any" inputmode="decimal"><i>${unit}</i></span>${unit === 'mm' ? `
  <span class="num"><input type="number" data-inch="rib-${id}" min="${min / INCH}" step="any" inputmode="decimal" aria-label="${label}, inches"><i>in</i></span>` : ''}
  <input type="range" data-id="rib-${id}" min="${min}" max="${max}" step="${step}" aria-label="${label}, slider"></div>`;
const choice = (id, { label, choices }) => `<div class="field" data-field="rib-${id}"><span>${label}</span><div class="seg" role="group" aria-label="${label}">${Object.entries(choices).map(([v, t]) => `<label><input type="radio" name="rib-${id}" value="${v}">${t}</label>`).join('')}</div></div>`;

/**
 * @param page.printing   returns the printer, nozzle and filament in use
 * @param page.changed    called when the pictures of the inputs are out of date
 * @param page.give       hands a file to the visitor: bytes, type, name
 * @param page.giveBambu  the same for a model that still has to become a Bambu Studio file
 */
export function createRib(page) {
  $('sizes').innerHTML = Object.entries(SIZES).map(e => slider(...e)).join('') + '<div class="check" data-field="rib-lock"><label for="rib-lock">Keep proportions</label><input type="checkbox" id="rib-lock"></div>';
  $('groups').innerHTML = GROUPS.map(([t, ids]) => `<fieldset><legend>${t}</legend>${ids.map(id => (OPTIONS[id].choices ? choice : slider)(id, OPTIONS[id])).join('')}</fieldset>`).join('');
  $('shapes').innerHTML = Object.entries(SHAPES).map(([id, { name, nodes }]) => {
    const l = sample(nodes), k = 170, half = s => l.map(([x, y]) => `${(80 + s * x).toFixed(1)} ${(k - y).toFixed(1)}`);
    return `<button type="button" data-shape="${id}"><svg viewBox="0 0 160 ${k}" aria-hidden="true"><path d="M${half(1).join('L')}L${half(-1).reverse().join('L')}Z"/></svg>${name}</button>`;
  }).join('');

  // ---------- state ----------
  let S = { nodes: SHAPES.vase.nodes, p: { ...DEFAULTS }, lock: true, name: 'round-vase' };
  let see = { see: 'both', cut: false };
  let made = null; // what was built from S: { P, line, shape, pot }
  let mesh = null, uploaded = null; // uploaded: { lines, at, real, picture, name }
  const undo = [], redo = [];
  let saved = '';

  const good = n => n && [n.x, n.y].every(v => Number.isFinite(v) && Math.abs(v) < 5000) && 'cl'.includes(n.k) && (n.s === 0 || n.s === 1);
  function load(d) {
    if (!d || !Array.isArray(d.nodes) || d.nodes.length < 2 || !d.nodes.every(good)) return;
    S = { nodes: d.nodes, p: clean({ ...DEFAULTS, ...d.p }), lock: d.lock !== false, name: String(d.name ?? 'rib') };
  }
  try { load(JSON.parse(localStorage.getItem(STORE))); } catch { /* first visit, or storage is off */ }
  saved = JSON.stringify(S);
  /** Closes a change, so that Undo goes back to before it. Quick nudges and slider moves count as one. */
  let lastKind = '', lastAt = 0;
  function commit(kind = '') {
    const now = JSON.stringify(S); if (now === saved) return;
    if (!(kind && kind === lastKind && Date.now() - lastAt < 1200)) undo.push(saved);
    if (undo.length > 200) undo.shift();
    lastKind = kind; lastAt = Date.now(); saved = now; redo.length = 0;
    try { localStorage.setItem(STORE, now); } catch { /* storage is optional */ }
    buttons();
  }
  function step(from, to) {
    if (!from.length) return;
    to.push(saved); saved = from.pop(); S = JSON.parse(saved); lastKind = '';
    try { localStorage.setItem(STORE, saved); } catch { /* storage is optional */ }
    editor.clear(); refresh(true); buttons();
  }
  const buttons = () => { $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; };

  // ---------- making things ----------
  const row = (sizes, unit) => `${sizes.map(n => (unit === 'in' ? tenths(n) : +n.toFixed(1))).join(' × ')} ${unit}`;
  const mmIn = n => `${+n.toFixed(1)} mm (${tenths(n)} in)`;
  function build() {
    const P = clean(S.p), line = sample(S.nodes), shape = outline(line, P);
    made = { P, line, shape, pot: potOf(line, P) };
  }
  let framed = '', queued = 0;
  function show3d() { // at most once a frame, as building takes a few milliseconds
    if (queued || !on) return;
    queued = requestAnimationFrame(() => {
      queued = 0; const { P, line, shape, pot } = made, e = extent(shape.poly);
      mesh = shape.cross ? null : ribMesh(shape, P);
      if (mesh && !mesh.ok) mesh = null;
      const key = [see.see, Math.round(shape.top / 15), Math.round(shape.right / 15)].join();
      if (mesh) view?.show({ mesh: mesh.v, pot, foot: line[0][0], left: e.x0, right: shape.right, high: shape.top, thick: P.thick, flat: P.sides === 'both' ? -P.thick / 2 : 0, angle: P.angle, ...see }, key !== framed && !busyHand);
      if (!busyHand) framed = key;
      report();
    });
  }
  let view, on = false; // the 3D view is only made once it is looked at, and null where there is no WebGL
  let busyHand = false; // while a point is dragged the camera holds still
  function report() {
    const { P, line, shape, pot } = made, e = extent(shape.poly), notes = [], size = [e.x1 - e.x0, shape.top, P.thick], k = 1 - P.shrink / 100;
    $('empty').hidden = !!mesh; $('stage').hidden = !mesh; $('save').disabled = $('save-bambu').disabled = $('save-svg').disabled = !mesh;
    if (!mesh) $('empty').textContent = `The line crosses itself${shape.cross ? ` about ${Math.round(shape.cross[1])} mm up` : ''}, so there is no rib to make yet. Move its points apart, or press Undo.`;
    else if (!view) { $('empty').hidden = false; $('stage').hidden = true; $('empty').textContent = 'This browser has 3D graphics turned off, so the rib cannot be shown. The download still works.'; }
    $('dims').textContent = `Rib ${row(size, 'mm')} (${row(size, 'in')})`;
    $('state').textContent = `The pot is ${mmIn(pot.H)} tall wet, ${mmIn(pot.H * k)} after firing. It holds about ${Math.round(pot.ml * k ** 3 / 10) * 10} ml (${(pot.ml * k ** 3 / 29.574).toFixed(0)} fl oz) when fired.`;
    const back = doublesBack(line);
    if (back !== null) notes.push(`The line turns back down at ${Math.round(back)} mm up. A rib can't follow that, so the pot comes out without it.`);
    if (P.sides === 'both') notes.push('A taper on both sides lifts the edge off the print bed, so it needs supports. One side prints flat.');
    const { nozzle, printer } = page.printing(), { name, room } = PRINTERS[printer];
    if (P.sides !== 'none' && P.edge < 2 * nozzle) notes.push(`An edge under ${+(2 * nozzle).toFixed(1)} mm is thinner than two lines of your ${nozzle} mm nozzle, so it may print rough.`);
    if (shape.shrunk) notes.push(shape.hole ? `The grip hole is ${+(2 * shape.hole.r).toFixed(1)} mm, as there is no room for a bigger one. Widen the body to fit it.` : 'There is no room for the grip hole. Widen the body to fit it.');
    if (size.some((v, i) => v > room[i])) notes.push(`This is too big for the Bambu Lab ${name}, which has room for ${room.join(' × ')} mm.`);
    $('save-bambu').textContent = `For Bambu ${name}`;
    if (P.angle > 0) notes.push(`Held at ${P.angle}°, the pot is ${mmIn(2 * pot.wide)} at its widest, not ${mmIn(2 * extent(line).x1)}.`);
    $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { textContent: n })));
  }

  // ---------- page ----------
  const sizeNow = () => { const { line } = made, e = extent(line); return { height: e.y1, width: 2 * e.x1, foot: 2 * line[0][0] }; };
  const roundFor = id => (id in SIZES ? tenths : small);
  function refresh(reframe) {
    if (reframe) framed = '';
    build();
    const values = { ...S.p, ...sizeNow() };
    for (const id of [...Object.keys(SIZES), ...Object.keys(OPTIONS)]) {
      const v = values[id];
      if (OPTIONS[id]?.choices) { document.querySelector(`[name=rib-${id}][value=${v}]`).checked = true; continue; }
      const inch = document.querySelector(`[data-inch=rib-${id}]`), range = document.querySelector(`[data-id=rib-${id}]`);
      if ($(id) !== document.activeElement) $(id).value = Number.isFinite(v) ? +v.toFixed(id in SIZES ? 1 : 2) : '';
      if (inch && inch !== document.activeElement) inch.value = boxed(v, roundFor(id));
      if (range !== document.activeElement) range.value = v;
    }
    $('lock').checked = S.lock;
    for (const id of ['edge', 'taper']) document.querySelector(`[data-field=rib-${id}]`).hidden = S.p.sides === 'none';
    editor.draw(); page.changed(); show3d();
    const s = sizeNow(), rim = made.line[made.line.length - 1][0] * 2;
    $('caption').textContent = `The pot is ${mmIn(s.height)} tall and ${mmIn(s.width)} at its widest. Foot ${mmIn(s.foot)}, rim ${mmIn(rim)}. The lighter band on the rib is its taper.`;
  }
  function change(id, v) {
    if (id === 'lock') S.lock = v;
    else if (id in OPTIONS) S.p = { ...S.p, [id]: v };
    else {
      if (!(v >= SIZES[id].min) || v > 2000) return;
      const now = sizeNow();
      if (id === 'foot') { const dx = Math.max((v - now.foot) / 2, 4 - Math.min(...S.nodes.map(n => n.x))); S.nodes = S.nodes.map(n => ({ ...n, x: n.x + dx })); }
      else { const k = v / now[id], kx = S.lock || id === 'width' ? k : 1, ky = S.lock || id === 'height' ? k : 1; S.nodes = S.nodes.map(n => ({ ...n, x: n.x * kx, y: n.y * ky })); }
    }
    refresh(); commit(id);
  }
  function useNodes(nodes, name) { S.nodes = nodes; if (name) S.name = name; editor.clear(); refresh(true); commit(); }
  function problem(text) { $('problem').hidden = !text; $('problem').textContent = text; }

  // ---------- drawing board ----------
  const TIPS = {
    move: 'Drag a point to move it. Drag the line itself to bend it. Tap either for more.',
    free: 'Draw the outside of the pot in one stroke, foot to rim.',
  };
  const tools = v => { document.querySelector(`[name=rib-tool][value=${v}]`).checked = true; };
  function boardState({ tool, node, piece, points }) {
    tools(tool);
    $('next').hidden = tool !== 'points'; $('point').hidden = !node; $('piece').hidden = piece === undefined;
    $('finish').disabled = points < 2;
    $('tip').hidden = !!node || piece !== undefined;
    $('tip').textContent = tool === 'points' ? (points ? 'Keep going to the rim. Tap the last point again to finish.' : 'Tap where the foot starts, then work up to the rim.') : TIPS[tool];
    if (node) {
      const { nodes } = S, i = nodes.findIndex(n => n.x === node.x && n.y === node.y), ends = i === 0 || i === nodes.length - 1;
      $('point-kind').hidden = ends; document.querySelector(`[name=rib-flow][value="${node.s}"]`).checked = true;
      for (const [id, v] of [['px', 2 * node.x], ['py', node.y]]) if ($(id) !== document.activeElement) $(id).value = +v.toFixed(1);
      $('py').disabled = i === 0; $('remove').disabled = nodes.length < 3;
    }
    if (piece !== undefined) document.querySelector(`[name=rib-kind][value=${S.nodes[piece].k}]`).checked = true;
  }
  const editor = createEditor($('flat'), {
    now: () => ({ nodes: S.nodes, line: made.line, shape: made.shape, slope: made.P.sides === 'none' ? 0 : made.P.taper }),
    edit(nodes) { S.nodes = nodes; busyHand = true; refresh(); },
    commit(kind) { busyHand = false; if (kind === 'drawn') { S.name = 'my'; uploaded = null; $('found').hidden = true; problem(''); } show3d(); commit(kind === 'nudge' ? kind : ''); },
    state: boardState,
  });
  for (const e of all('[name=rib-tool]')) e.addEventListener('change', () => editor.setTool(e.value));
  for (const e of all('[name=rib-next]')) e.addEventListener('change', () => { editor.kind = e.value; });
  for (const e of all('[name=rib-kind]')) e.addEventListener('change', () => editor.change({ k: e.value }));
  for (const e of all('[name=rib-flow]')) e.addEventListener('change', () => editor.change({ s: +e.value }));
  $('finish').addEventListener('click', editor.finish); $('cancel').addEventListener('click', editor.cancel);
  $('remove').addEventListener('click', editor.remove); $('split').addEventListener('click', editor.split);
  $('snap').addEventListener('change', e => { editor.snap = e.target.checked; });
  for (const id of ['px', 'py']) $(id).addEventListener('change', () => { if ($('px').value > 0 && $('py').value !== '') { editor.move($('px').value / 2, +$('py').value); busyHand = false; show3d(); commit(); } });
  $('undo').addEventListener('click', () => step(undo, redo)); $('redo').addEventListener('click', () => step(redo, undo));
  addEventListener('keydown', e => {
    if (!on || !(e.ctrlKey || e.metaKey) || e.target.matches('input[type=number]')) return;
    const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
    e.preventDefault(); if (k === 'y' || e.shiftKey) step(redo, undo); else step(undo, redo);
  });

  // ---------- shapes and uploads ----------
  $('shapes').addEventListener('click', e => { const id = e.target.closest('button')?.dataset.shape; if (id) { uploaded = null; $('found').hidden = true; problem(''); useNodes(SHAPES[id].nodes.map(n => ({ ...n })), id); } });
  const turned = g => { const foot = S.nodes[0].x; useNodes(settle(S.nodes.map(n => ({ ...n, ...g(n) })), foot)); };
  $('flip-x').addEventListener('click', () => turned(n => ({ x: -n.x })));
  $('flip-y').addEventListener('click', () => turned(n => ({ y: -n.y })));
  $('rotate').addEventListener('click', () => turned(n => ({ x: n.y, y: -n.x })));

  function useLine(i) {
    const u = uploaded, { pts, foot } = u.lines[u.at = i], e = extent(pts), high = e.y1 - e.y0, wide = e.x1 - e.x0;
    // Without real sizes, the drawing takes the height of the pot that is open now. Almost flat ones go by width.
    const want = sizeNow(), k = u.real ? 1 : high > wide * 0.15 ? want.height / high : want.width / 2 / wide;
    let p = pts.map(([x, y]) => [x * k, y * k]);
    if (u.picture) p = smooth(resample(p, Math.min(400, Math.max(60, Math.round(length(p) / 0.5)))), 4);
    useNodes(settle(fit(p, u.picture ? 0.5 : 0.15), foot > 0 ? foot * k : want.foot / 2), u.name);
    $('name').textContent = `${u.name}. ${u.real ? 'It kept the size it was drawn at.' : 'Set its real height below.'}`;
    $('found').hidden = u.lines.length < 2; $('found-text').textContent = `Line ${i + 1} of ${u.lines.length} in this drawing`;
  }
  let latest = 0;
  async function openFile(file) {
    const at = ++latest;
    try {
      const picture = isPicture(file), got = picture ? linesFromPicture(await readPicture(file)) : linesFromSvg(await file.text());
      if (at !== latest) return;
      uploaded = { ...got, picture, name: file.name.replace(/\.\w+$/, ''), at: 0 };
      problem(got.notes.join(' ')); useLine(0);
    } catch (e) { if (at === latest) problem(`${e.message} The line you had is still here.`); }
  }
  $('another').addEventListener('click', () => useLine((uploaded.at + 1) % uploaded.lines.length));
  $('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ''; });

  // ---------- settings ----------
  $('fields').addEventListener('input', ({ target: t }) => {
    const inch = t.dataset.inch, id = (inch || t.dataset.id || (t.type === 'radio' ? t.name : t.id)).slice('rib-'.length);
    if (!(id in OPTIONS) && !(id in SIZES) && id !== 'lock') return;
    if (t.type === 'number' && t.value === '') return;
    change(id, t.type === 'checkbox' ? t.checked : t.type === 'radio' ? t.value : inch ? toMm(+t.value) : +t.value);
  });
  $('fields').addEventListener('keydown', e => { // a whole inch at a time would be far too much
    const id = e.target.dataset.inch?.slice('rib-'.length), turn = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!id || !turn) return;
    e.preventDefault(); e.target.value = +Math.max(+e.target.min, +e.target.value + turn * (id in SIZES ? 0.1 : 0.01)).toFixed(3);
    e.target.dispatchEvent(new Event('input', { bubbles: true }));
  });
  $('fields').addEventListener('focusout', () => setTimeout(() => { S.p = clean(S.p); refresh(); commit(lastKind); })); // tidy what was typed

  // ---------- 3D view and files ----------
  for (const e of all('[name=rib-see]')) e.addEventListener('change', () => { see.see = e.value; $('cut-box').hidden = e.value === 'rib'; show3d(); });
  $('cut').addEventListener('change', e => { see.cut = e.target.checked; show3d(); });
  $('view').addEventListener('click', () => view?.frame());
  const fileName = () => { const e = extent(made.shape.poly); return `${S.name.replace(/[^\p{L}\p{N}_-]+/gu, '-')}-rib-${Math.round(e.x1 - e.x0)}x${Math.round(made.shape.top)}x${+made.P.thick.toFixed(1)}mm`; };
  $('save-bambu').addEventListener('click', async () => {
    const { P, shape } = made, e = extent(shape.poly);
    problem('');
    try { await page.giveBambu({ positions: mesh.v, overall: [e.x1 - e.x0, shape.top, P.thick] }, fileName()); } catch (e) { problem(e.message); $('problem').scrollIntoView({ block: 'nearest' }); }
  });
  $('save-svg').addEventListener('click', () => { // at real size, for cutting the rib from wood or sheet
    const { shape } = made, e = extent(shape.poly), w = e.x1 - e.x0, n = v => +v.toFixed(3), d = l => 'M' + l.map(([x, y]) => `${n(x - e.x0)} ${n(shape.top - y)}`).join('L') + 'Z';
    page.give(`<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(shape.top)}mm" viewBox="0 0 ${n(w)} ${n(shape.top)}"><path d="${d(shape.poly)}${shape.hole ? d(shape.hole.pts) : ''}" fill="none" stroke="#000" stroke-width="0.1"/></svg>`, 'image/svg+xml', `${fileName()}.svg`);
  });

  build(); refresh(); buttons(); editor.clear();
  return {
    openFile,
    /** What the pictures of the inputs are drawn from. */
    made: () => ({ ...made, p: made.P }),
    show(now) {
      on = now; if (!on) return;
      if (view === undefined) view = createModelView($('stage'));
      refresh(true);
    },
    printerChanged: show3d,
    download() { if (mesh) page.give(toStl(mesh.v), 'model/stl', `${fileName()}.stl`); },
    reset() { S.p = { ...DEFAULTS }; S.lock = true; refresh(); commit(); },
  };
}
