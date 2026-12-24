import { OPTIONS, DEFAULT_SIZE, DEFAULT_MIRROR, DEFAULT_TYPE, TYPES, defaultFor } from '../src/options.js';
import { toStl } from '../src/stl.js';
import { GROUPS, NEEDS } from './controls.js';
import { guide, hasPicture } from './guide.js';
import { setItems, drawPreview } from './drawing.js';
import { createModelView } from './model.js';

const $ = id => document.getElementById(id);
const EXAMPLES = import.meta.glob('../examples/*.svg', { query: '?raw', import: 'default' });
const FIRST = '../examples/06-flower.svg';
const STORE = 'clay-cutter-maker';

// ---------- controls ----------
const slider = (id, label, unit, [min, max, step], hint) => `<div class="field" data-field="${id}"><label for="${id}">${label}</label>
  <input type="range" data-id="${id}" min="${min}" max="${max}" step="${step}" aria-label="${label}, slider">
  <span class="num"><input type="number" id="${id}" min="${min}" step="any" inputmode="decimal"><i>${unit}</i></span>${hint ? `<p class="hint">${hint}</p>` : ''}</div>`;
const check = (id, label) => `<div class="check" data-field="${id}"><label for="${id}">${label}</label><input type="checkbox" id="${id}"></div>`;

$('sizes').innerHTML = slider('x', 'Width (X)', 'mm', [1, 200, 0.5]) + slider('y', 'Height (Y)', 'mm', [1, 200, 0.5]) + check('lock', 'Keep proportions')
  + slider('scale', 'Scale', '×', [0.05, 5, 0.05], '<span id="natural"></span>');
$('groups').innerHTML = GROUPS.map(([title, fields]) => `<fieldset><legend>${title}</legend>${Object.entries(fields).map(([id, kind]) => {
  const { label, min } = OPTIONS[id];
  if (!kind) return check(id, label);
  if (Array.isArray(kind)) return slider(id, label, 'mm', [min, ...kind]);
  return `<div class="field" data-field="${id}"><label for="${id}">${label}</label><select id="${id}">${Object.entries(kind).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`;
}).join('')}</fieldset>`).join('');
for (const path of Object.keys(EXAMPLES)) $('example').add(new Option(nameOf(path).replace(/^\d+-/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()), path));

function nameOf(path) { return path.replace(/^.*[\\/]/, '').replace(/\.svg$/i, ''); }

// ---------- state ----------
// Each type keeps its own settings, because their defaults differ.
const fresh = type => ({
  sizing: 'size', lock: true, axis: 'x', x: 0, y: 0, scale: 1, mirror: DEFAULT_MIRROR[type],
  ...Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type)])),
});
let type = DEFAULT_TYPE, all = Object.fromEntries(TYPES.map(t => [t, fresh(t)]));
let drawing = null; // { name, sizes, warnings }
let model = null; // { positions, size, name, type, key }
let busy = false;

function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (TYPES.includes(d.type)) type = d.type;
    for (const t of TYPES) for (const k in all[t]) if (typeof d.all[t][k] === typeof all[t][k]) all[t][k] = d.all[t][k];
  } catch { /* first visit, or storage is off */ }
}
function remember() { try { localStorage.setItem(STORE, JSON.stringify({ type, all })); } catch { /* storage is optional */ } }

// Sizes follow the drawing: keep the longest side, or start from the default one.
function fitSize(t) {
  const s = all[t], [w, h] = drawing.sizes[t].natural, k = (Math.max(+s.x || 0, +s.y || 0) || DEFAULT_SIZE[t]) / Math.max(w, h);
  Object.assign(s, { x: w * k, y: h * k, lock: true, axis: w >= h ? 'x' : 'y' });
}
/** Finished width and height in mm. */
function sizeNow() {
  const s = all[type], n = drawing.sizes[type].natural;
  return s.sizing === 'scale' ? n.map(v => v * s.scale) : [+s.x, +s.y];
}
function options() {
  const s = all[type], o = { type, mirror: s.mirror };
  for (const id in OPTIONS) o[id] = s[id];
  if (s.sizing === 'scale') o.scale = s.scale;
  else {
    const n = drawing.sizes[type].natural;
    ['x', 'y'].forEach((a, i) => { if (n[i] > 0 && !(+s[a] > 0)) throw Error('Enter a width and height above 0.'); });
    if (s.lock) o[s.axis] = s[s.axis]; else Object.assign(o, { x: s.x, y: s.y });
  }
  return o;
}
const keyOf = o => JSON.stringify([drawing.name, drawing.at, o]);

function change(id, value) {
  const s = all[type], n = drawing?.sizes[type].natural;
  if (id === 'type') type = value;
  else {
    if (id === 'sizing' && drawing && value !== s.sizing) { // carry the size over
      if (value === 'scale') s.scale = s[s.axis] / n[s.axis === 'x' ? 0 : 1] || 1;
      else if (!s.lock && s.scale > 0) Object.assign(s, { lock: true });
      if (value === 'size') Object.assign(s, { x: n[0] * s.scale, y: n[1] * s.scale });
    }
    s[id] = value;
    if (id === 'x' || id === 'y') s.axis = id;
    if (drawing && s.lock && ['x', 'y', 'lock'].includes(id)) { // the other side follows
      const k = s[s.axis] / n[s.axis === 'x' ? 0 : 1];
      if (s.axis === 'x') s.y = n[1] * k; else s.x = n[0] * k;
    }
  }
  remember(); render();
}

// ---------- page ----------
const tidy = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(2) : '') : v);
function render() {
  const s = all[type];
  for (const [name, value] of [['type', type], ['sizing', s.sizing]]) document.querySelector(`[name=${name}][value=${value}]`).checked = true;
  for (const id of ['x', 'y', 'scale', 'lock', 'mirror', ...Object.keys(OPTIONS)]) {
    const e = $(id);
    if (e.type === 'checkbox') { e.checked = s[id]; continue; }
    if (e !== document.activeElement) e.value = (id === 'x' || id === 'y') && s.lock && id !== s.axis && s[id] ? +s[id].toFixed(1) : tidy(s[id]);
    const range = document.querySelector(`[data-id=${id}]`);
    if (range && range !== document.activeElement) range.value = s[id];
  }
  for (const f of document.querySelectorAll('[data-field]')) {
    const id = f.dataset.field;
    f.hidden = OPTIONS[id] ? !OPTIONS[id].types.includes(type) || NEEDS[id]?.(s) === false : (id === 'scale') !== (s.sizing === 'scale');
  }
  for (const g of $('groups').children) g.hidden = !g.querySelector('[data-field]:not([hidden])');
  $('mirror-hint').textContent = s.mirror
    ? 'On: the model is flipped, so the pressed clay matches your drawing.'
    : 'Off: the model matches your drawing, so a one-way shape comes out flipped when pressed blade first.';
  if (drawing) {
    $('natural').textContent = `At 1× this drawing is ${drawing.sizes[type].natural.map(n => +n.toFixed(1)).join(' × ')} mm.`;
    drawFlat();
  }
  showGuide();
  showState();
}
function drawFlat() {
  if (!drawing) return;
  const s = all[type], size = sizeNow();
  if (!size.some(v => v > 0) || size.some(v => !(v >= 0))) return;
  const step = drawPreview($('flat'), { bounds: drawing.sizes[type].bounds, size, mirror: s.mirror, wall: type === 'cutter' ? Math.max(+s.wall || 0, 0) : null });
  if (step) $('caption').textContent = `Grid squares are ${step} mm.${type === 'cutter' ? ' Drawn lines show at the line thickness you set.' : ''}${s.mirror ? ' Shown mirrored, like the model.' : ''}`;
}
// The picture follows the input being used or pointed at, and otherwise shows the whole type.
let held = '', pointed = '';
function showGuide() {
  const usable = id => hasPicture(id) && (!OPTIONS[id] || OPTIONS[id].types.includes(type));
  const id = [pointed, held].find(usable) ?? '', g = guide(id, type, all[type]);
  $('guide-title').textContent = g.title;
  $('guide-view').textContent = g.view;
  $('guide-art').innerHTML = g.svg; // drawn from numbers and fixed words only
  $('guide-text').textContent = g.sentence + (id ? '' : ' Point at or touch any input to see what it changes.');
}
const wideScreen = matchMedia('(min-width: 1151px)');
const placeGuide = () => (wideScreen.matches ? $('drawing').append($('guide')) : $('form').prepend($('guide')));
function showState() {
  let key = null;
  if (drawing) try { key = keyOf(options()); } catch { /* reported when making the model */ }
  const current = model && model.key === key;
  $('make').disabled = busy || !drawing;
  $('make').textContent = busy ? 'Making the model…' : model && !current ? 'Update 3D model' : 'Make 3D model';
  $('model').classList.toggle('stale', !!model && !current);
  $('result').hidden = !model;
  $('empty').hidden = !!model;
  $('empty').textContent = busy ? 'Making the model…' : 'Your 3D model will show here.';
  $('save').disabled = !current;
  if (model) $('state').textContent = current ? `Drawing ${model.size.map(n => +n.toFixed(1)).join(' × ')} mm. The overall size includes the ${model.type === 'stamp' ? 'plate' : 'border'}.` : 'Settings have changed. Update the model to download it.';
}
function problem(text) { $('problem').hidden = !text; $('problem').textContent = text; if (text) $('problem').scrollIntoView({ block: 'nearest' }); }

// ---------- worker ----------
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const waiting = new Map(); let count = 0;
worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); data.error === undefined ? w.ok(data.result) : w.no(Error(data.error)); };
worker.onerror = () => { for (const w of waiting.values()) w.no(Error('This page could not start its model maker. Reload it, or try a newer browser.')); waiting.clear(); };
const ask = (job, data) => new Promise((ok, no) => { waiting.set(++count, { ok, no }); worker.postMessage({ id: count, job, ...data }); });

const view = createModelView($('stage'));
let framed = '', latest = 0;

async function open(getText, name) {
  const at = ++latest;
  try {
    const read = await ask('open', { text: await getText() });
    if (at !== latest) return; // a newer drawing was chosen meanwhile
    drawing = { name, at, sizes: read.sizes };
    model = null; view?.clear();
    setItems(read.items);
    TYPES.forEach(fitSize);
    $('name').textContent = name;
    problem(read.warnings.join(' '));
    render();
  } catch (e) {
    if (at === latest) problem(e.message + (drawing ? ' The previous drawing is still open.' : ''));
  }
}

async function make() {
  if (busy || !drawing) return;
  const from = drawing; let o;
  try { o = options(); } catch (e) { return problem(e.message); }
  const key = keyOf(o);
  busy = true; problem(''); showState();
  try {
    const m = await ask('make', { options: o });
    if (from !== drawing) return;
    model = { ...m, name: from.name, type: o.type, key };
    $('dims').textContent = `${m.overall.map(n => +n.toFixed(1)).join(' × ')} mm`;
    const notes = [...m.notes];
    if (o.type !== 'stamp' && Math.min(o.edge, o.wall) < 0.4) notes.push('The cutting edge is under 0.4 mm, the width of a common printer nozzle. It may not print.');
    if (!view) notes.push('This browser has 3D graphics turned off, so the model cannot be shown. The download still works.');
    $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { textContent: n })));
    const shape = [from.at, o.type, ...m.overall.map(Math.round)].join();
    view?.show(m.positions, m.overall, shape !== framed); // keep the angle while only details change
    framed = shape;
    if (matchMedia('(max-width: 760px)').matches) $('model').scrollIntoView();
  } catch (e) { if (from === drawing) problem(e.message); } finally { busy = false; showState(); }
}

// ---------- events ----------
$('form').addEventListener('submit', e => { e.preventDefault(); make(); });
$('form').addEventListener('input', ({ target: t }) => {
  const id = t.dataset.id || (t.type === 'radio' ? t.name : t.id);
  if (id !== 'type' && !(id in all[type])) return;
  held = id === 'type' ? '' : id; pointed = '';
  change(id, t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.type === 'number' ? (t.value === '' ? NaN : +t.value) : t.value);
});
const inputOf = t => { const f = t.closest?.('[data-field], .check'); return f ? f.dataset.field ?? f.querySelector('input').id : ''; };
$('form').addEventListener('focusin', e => { const id = inputOf(e.target); if (id) { held = id; showGuide(); } });
$('form').addEventListener('pointerover', e => { // a mouse only has to point
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const id = inputOf(e.target); if (id !== pointed) { pointed = id; showGuide(); }
});
$('form').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !e.buttons && pointed) { pointed = ''; showGuide(); } });
wideScreen.addEventListener('change', placeGuide);
$('form').addEventListener('focusout', () => setTimeout(render)); // tidy what was typed
$('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) open(() => f.text(), nameOf(f.name)); e.target.value = ''; });
$('example').addEventListener('change', e => { const p = e.target.value; if (p) open(EXAMPLES[p], nameOf(p)); e.target.value = ''; });
$('reset').addEventListener('click', () => { all[type] = fresh(type); if (drawing) fitSize(type); remember(); render(); });
$('view').addEventListener('click', () => view?.frame());
$('save').addEventListener('click', () => {
  const kind = { cutter: 'cutter', stamp: 'stamp', cutterstamp: 'cutter-stamp' }[model.type];
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([toStl(model.positions)], { type: 'model/stl' })),
    download: `${model.name.replace(/[^\p{L}\p{N}_-]+/gu, '-')}-${kind}-${model.size.map(Math.round).join('x')}mm.stl`,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});
let depth = 0;
const drag = on => { depth = on ? depth + 1 : Math.max(0, depth - 1); document.body.classList.toggle('drag', depth > 0); };
addEventListener('dragenter', e => { e.preventDefault(); drag(true); });
addEventListener('dragleave', () => drag(false));
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 1; drag(false); const f = e.dataTransfer.files[0]; if (f) open(() => f.text(), nameOf(f.name)); });
new ResizeObserver(drawFlat).observe($('flat'));

placeGuide(); restore(); render();
open(EXAMPLES[FIRST], nameOf(FIRST));
