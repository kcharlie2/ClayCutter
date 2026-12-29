import { OPTIONS, DEFAULT_SIZE, DEFAULT_MIRROR, DEFAULT_TYPE, TYPES, defaultFor } from '../src/options.js';
import { toStl } from '../src/stl.js';
import { toBambu, PRINTERS } from '../src/bambu.js';
import { GROUPS, NEEDS, PRINTER } from './controls.js';
import { rollerSize, tiles } from '../src/roller.js';
import { kindOf } from '../src/pieces.js';
import { INCH, tenths, small, boxed, toMm } from './inches.js';
import { isPicture, readPicture } from './picture.js';
import { createPopup } from './popup.js';
import { createPreview } from './drawing.js';
import { createModelView } from './model.js';
import { growth, guide, hasPicture } from './guide.js';
import { createRib } from './rib/app.js';
import * as ribGuide from './rib/guide.js';
import { createText } from './text/app.js';
import * as textGuide from './text/guide.js';

const $ = id => document.getElementById(id);
const EXAMPLES = import.meta.glob('../examples/*.svg', { query: '?raw', import: 'default' });
// Examples that show a setting off open with it on.
const SHOWS = {
  '../examples/10-stamped-border.svg': { type: 'cutterstamp', outerBorder: 'stamp' },
  '../examples/11-snowflake-tray.svg': { type: 'tray', trayShape: 'outline', trayDesign: 'raised', scallops: true },
  '../examples/12-vine-roller.svg': { type: 'roller', rollerAround: 'width', rollerRepeat: 1, rollerRows: 1, rollerGap: 0, rollerRowGap: 0 },
};
const FIRST = '../examples/06-flower.svg';
const STORE = 'clay-cutter-maker';

// ---------- controls ----------
const slider = (id, label, unit, [min, max, step], hint) => `<div class="field${unit === 'mm' ? '' : ' alone'}" data-field="${id}"><label for="${id}">${label}</label>
  <span class="num"><input type="number" id="${id}" min="${min}" step="any" inputmode="decimal"${unit === 'mm' ? ` aria-label="${label}, mm"` : ''}><i>${unit}</i></span>${unit === 'mm' ? `
  <span class="num"><input type="number" data-inch="${id}" min="${min / INCH}" step="any" inputmode="decimal" aria-label="${label}, inches"><i>in</i></span>` : ''}
  <input type="range" data-id="${id}" min="${min}" max="${max}" step="${step}" aria-label="${label}, slider">${hint ? `<p class="hint">${hint}</p>` : ''}</div>`;
const check = (id, label) => `<div class="check" data-field="${id}"><label for="${id}">${label}</label><input type="checkbox" id="${id}"></div>`;

$('sizes').innerHTML = slider('x', 'Width (X)', 'mm', [1, 200, 0.5]) + slider('y', 'Height (Y)', 'mm', [1, 200, 0.5]) + check('lock', 'Keep proportions')
  + slider('scale', 'Scale', '×', [0.05, 5, 0.05], '<span id="natural"></span>');
const groups = list => list.map(([title, fields]) => `<fieldset><legend>${title}</legend>${Object.entries(fields).map(([id, kind]) => {
  const { label, min, unit = 'mm' } = OPTIONS[id];
  if (!kind) return check(id, label);
  if (Array.isArray(kind)) return slider(id, label, unit, [min, ...kind]) + (id === 'rollerHole' ? '<p class="hint" id="hole" role="status"></p>' : '') + (id === 'scallopCount' ? slider('scallopSpacing', 'Spacing', 'mm', [2, 60, 0.5]) : '');
  return `<div class="field" data-field="${id}"><label for="${id}">${label}</label><select id="${id}">${Object.entries(kind).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>${id === 'nozzle' ? '<p class="hint" id="thin" role="status"></p>' : ''}</div>`;
}).join('')}</fieldset>`).join('');
const forPrinter = ([, fields]) => PRINTER.some(id => id in fields); // these stay for a rib too
$('groups').innerHTML = groups(GROUPS.filter(g => !forPrinter(g)));
$('printing').innerHTML = groups(GROUPS.filter(forPrinter));
for (const path of Object.keys(EXAMPLES)) $('example').add(new Option(nameOf(path).replace(/^\d+-/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()), path));

function nameOf(path) { return path.replace(/^.*[\\/]/, '').replace(/\.(svg|png|jpe?g|webp|gif|bmp|avif|heic|heif|tiff?)$/i, ''); }

// ---------- state ----------
// Each type keeps its own settings, because their defaults differ.
const fresh = type => ({
  sizing: 'size', lock: true, axis: 'x', x: 0, y: 0, scale: 1, mirror: DEFAULT_MIRROR[type],
  ...Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type)])),
});
let type = DEFAULT_TYPE, all = Object.fromEntries(TYPES.map(t => [t, fresh(t)]));
const OWN = ['rib', 'text']; // these have their own settings and previews, in web/rib/ and web/text/. Ids on the page start with the same word
let own = ''; // which of those is being made, if any; `type` keeps the last of the others
let drawing = null; // { name, at, full, sizes, pieces, on, empty }: the whole drawing's sizes, those of the parts in use, and which are
let model = null; // { positions, size, name, type, key }
let busy = false;

function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (TYPES.includes(d.type)) type = d.type;
    own = d.rib === true ? 'rib' : OWN.includes(d.own) ? d.own : ''; // rib: from when that was the only one
    for (const t of TYPES) for (const k in all[t]) if (typeof d.all[t]?.[k] === typeof all[t][k]) all[t][k] = d.all[t][k];
    if (!(d.v >= 1)) { // from when tapers were the extra thickness in mm, and rollers started without one
      for (const s of Object.values(all)) for (const [id, high] of [['wallTaper', s.bladeHeight], ['stampTaper', s.relief]]) s[id] = Math.min(OPTIONS[id].max, Math.round(Math.atan(s[id] / 2 / high) * 1800 / Math.PI) / 10) || 0;
      const saved = d.all.roller?.stampTaper;
      if (!(saved > 0)) all.roller.stampTaper = defaultFor('stampTaper', 'roller');
    }
    if (d.v === 2 && all.roller.rollerEnds === 0) all.roller.rollerEnds = 3; // for a short while rollers started without a margin
    if (!(d.v >= 3) && d.all.roller) { // from when the hole was in mm
      const s = all.roller, across = s.sizing === 'size' ? 2 * rollerSize(s, [+s.x, +s.y]).radius : 0;
      s.rollerHole = s.rollerHole === 8 || !(across > 0) ? defaultFor('rollerHole', 'roller') : Math.min(OPTIONS.rollerHole.max, Math.round(100 * s.rollerHole / across));
    }
    const { space } = d.all.cutterstamp; // from when this was a setting of its own
    if (space > 0) Object.assign(all.cutterstamp, { outerBorder: 'stamp', gap: all.cutterstamp.gap + space });
  } catch { /* first visit, or storage is off */ }
}
function remember() { try { localStorage.setItem(STORE, JSON.stringify({ v: 3, type, own, all })); } catch { /* storage is optional */ } }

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
const keyOf = o => JSON.stringify([drawing.name, drawing.at, drawing.on.map(Number).join(''), o]);
// The printer's settings leave the model as it is, so changing one does not make it outdated.
const modelKey = o => keyOf({ ...o, ...Object.fromEntries(PRINTER.map(id => [id, 0])) });

// How long the outer edge is before scallops, in mm. The number of scallops is what is kept; the spacing follows from it.
let long = 0;
const spacing = () => long / all[type].scallopCount;
function change(id, value) {
  if (['scallopCount', 'rollerRepeat', 'rollerRows'].includes(id)) value = Math.round(value);
  if (id === 'scallopSpacing') {
    const { min, max } = OPTIONS.scallopCount;
    if (!(value > 0 && long > 0)) return;
    id = 'scallopCount'; value = Math.min(Math.max(Math.round(long / value), min), max);
  }
  const s = all[type], n = drawing?.sizes[type].natural;
  if (id === 'type') { own = OWN.includes(value) ? value : ''; if (!own) type = value; }
  else {
    if (id === 'sizing' && drawing && value !== s.sizing) { // carry the size over
      if (value === 'scale') s.scale = s[s.axis] / n[s.axis === 'x' ? 0 : 1] || 1;
      else if (!s.lock && s.scale > 0) Object.assign(s, { lock: true });
      if (value === 'size') Object.assign(s, { x: n[0] * s.scale, y: n[1] * s.scale });
    }
    for (const t of PRINTER.includes(id) ? TYPES : [type]) all[t][id] = value;
    if (id === 'x' || id === 'y') s.axis = id;
    if (drawing && s.lock && ['x', 'y', 'lock'].includes(id)) { // the other side follows
      const k = s[s.axis] / n[s.axis === 'x' ? 0 : 1];
      if (s.axis === 'x') s.y = n[1] * k; else s.x = n[0] * k;
    }
  }
  remember(); render();
}

// ---------- page ----------
const split = id => OWN.filter(name => id.startsWith(`${name}-`)).map(name => [name, id.slice(name.length + 1)])[0]; // 'rib-hole' to ['rib', 'hole'], and nothing for the other types
const popup = createPopup($('form'), {
  has(id) { const [name, rest] = split(id) ?? []; return name ? { rib: ribGuide, text: textGuide }[name].hasPicture(rest) : hasPicture(id); },
  draw(id, of) {
    const [name, rest] = OWN.includes(of) ? [of, ''] : split(id) ?? [];
    if (name === 'rib') return ribGuide.guide(rest, parts.rib.made());
    if (name === 'text') { const { type, settings } = parts.text.now(); return textGuide.guide(rest, type, settings); }
    return guide(id, of ?? type, { ...all[type], scallopSpacing: spacing(), ...drawing?.tracing });
  },
});
const roundFor = id => (id === 'x' || id === 'y' ? tenths : small);
const row = (sizes, unit) => `${sizes.map(n => (unit === 'in' ? tenths(n) : +n.toFixed(1))).join(' × ')} ${unit}`;
const tidy = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(2) : '') : v);
function render() {
  const s = all[type];
  for (const [name, value] of [['type', own || type], ['sizing', s.sizing]]) document.querySelector(`[name=${name}][value=${value}]`).checked = true;
  const shows = { ...s, scallopSpacing: spacing() };
  for (const id of ['x', 'y', 'scale', 'lock', 'mirror', 'scallopSpacing', ...Object.keys(OPTIONS)]) {
    const e = $(id);
    if (e.type === 'checkbox') { e.checked = s[id]; continue; }
    if (e !== document.activeElement) e.value = (id === 'x' || id === 'y') && s.lock && id !== s.axis && s[id] ? +s[id].toFixed(1) : tidy(shows[id]);
    const inch = document.querySelector(`[data-inch=${id}]`);
    if (inch && inch !== document.activeElement) inch.value = boxed(+shows[id], roundFor(id));
    const range = document.querySelector(`[data-id=${id}]`);
    if (range && range !== document.activeElement) range.value = shows[id];
  }
  for (const f of document.querySelectorAll(':is(#art-fields, #printing) [data-field]')) {
    const id = f.dataset.field;
    if (TRACING.includes(id)) continue; // shown together, below
    f.hidden = id === 'scallopSpacing' ? !NEEDS[id](s) || !(long > 0) : id === 'kinds' ? !drawing : id === 'lines' ? !drawing || usable().length < 2 : OPTIONS[id] ? !OPTIONS[id].types.includes(type) || NEEDS[id]?.(s, type) === false : (id === 'scale') !== (s.sizing === 'scale');
    for (const e of f.querySelectorAll('input, select')) e.disabled = f.hidden; // or the browser refuses to submit the form over a number nobody can see
  }
  for (const g of $('groups').children) g.hidden = !g.querySelector('[data-field]:not([hidden])');
  const name = PRINTERS[s.printer].name, print = { name, ...{ h2d: { disk: 'USB drive', where: ' (FAT32 or exFAT)' }, p1s: { disk: 'microSD card', where: ' (FAT32), not inside a folder' } }[s.printer] };
  $('save-bambu').textContent = `Download for Bambu ${name}`;
  for (const e of document.querySelectorAll('[data-print]')) e.textContent = print[e.dataset.print];
  showMode();
  if (own) { parts[own].printerChanged(); return popup.refresh(); }
  $('mirror-hint').textContent = s.mirror
    ? 'On: the model is flipped, so the pressed clay matches your drawing.'
    : type === 'tray' ? 'Off: the model matches your drawing, so the clay comes out flipped when the design faces down.' : 'Off: the model matches your drawing, so a one-way shape comes out flipped when pressed blade first.';
  renderTracing();
  if (drawing) {
    $('natural').textContent = `At 1× this drawing is ${row(drawing.sizes[type].natural, 'mm')} (${row(drawing.sizes[type].natural, 'in')}).`;
    $('lines-count').textContent = `Using ${usable().filter(i => drawing.on[i]).length} of ${usable().length} lines and shapes`;
    // Which colors the preview shows. A cutter follows a shape's stroke and leaves its fill out.
    const items = usable().map(i => drawing.items[drawing.pieces[i].item]), grows = growth(type, s);
    const shown = { line: items.some(i => i.stroke === 'ink'), shape: items.some(i => i.fill === 'ink' && (type !== 'cutter' || i.stroke !== 'ink')) };
    for (const [kind, name] of [['line', 'Drawn lines'], ['shape', 'Filled shapes']]) {
      const [b, note] = $(`kind-${kind}`).querySelectorAll('b, span span');
      $(`kind-${kind}`).hidden = !shown[kind]; b.textContent = `${name}:`; note.textContent = grows[kind];
    }
    drawFlat();
  }
  popup.refresh();
  showState();
  checkWalls();
}
/** Shows the parts of the page for a rib or text stamp, or those for the other types. */
let shownOwn = '';
function showMode() {
  if (shownOwn === own) return;
  shownOwn = own;
  const chosen = document.querySelector('[name=type]:checked'), was = chosen.getBoundingClientRect().top;
  for (const id of ['drawing', 'art-fields', 'model', 'make', 'thin']) $(id).hidden = !!own;
  for (const name of OWN) for (const id of ['drawing', 'fields', 'model', 'bar']) $(`${name}-${id}`).hidden = own !== name;
  $('art-fields').disabled = !!own; for (const name of OWN) $(`${name}-fields`).disabled = own !== name; // or the browser refuses to submit the form over a number nobody can see
  $(own ? `${own}-result` : 'result').append($('usb'));
  document.body.dataset.own = own;
  for (const name of OWN) parts[name].show(own === name);
  scrollBy(0, chosen.getBoundingClientRect().top - was); // on a phone the preview above is not equally tall
}
// Looks for walls that are too thin for the nozzle, a moment after the last change.
let thin = '', checked = null, checking = 0;
function checkWalls() {
  let o = null, key = null;
  if (drawing) try { key = keyOf(o = options()); } catch { /* reported when making the model */ }
  if (key === checked) return;
  checked = key;
  clearTimeout(checking);
  const say = found => {
    if (key !== checked) return;
    thin = found.thin; $('thin').textContent = thin;
    if (found.long !== long) { long = found.long; render(); } else showState();
  }, nothing = { thin: '', long: 0 };
  if (!o) return say(nothing);
  checking = setTimeout(() => ask('check', { options: o }).then(say, () => say(nothing)), 150);
}
function drawFlat() {
  if (!drawing) return;
  const s = all[type], size = sizeNow();
  if (!size.some(v => v > 0) || size.some(v => !(v >= 0))) return;
  const many = usable().length > 1;
  const r = type === 'roller' ? rollerSize(s, size) : null, roller = r && r.length > 0 && Math.max(r.around, r.length) < 1e4 && Math.min(r.pitch, r.rise) > 0 ? r : null, across = roller && row([2 * roller.radius], 'mm') + ` (${row([2 * roller.radius], 'in')})`;
  $('unrolled').hidden = !roller; // before drawing, as it takes room from the drawing
  const step = preview.draw({ full: drawing.full[type].bounds, bounds: drawing.sizes[type].bounds, size, on: drawing.on, empty: drawing.empty, mirror: s.mirror, wall: type === 'cutter' ? Math.max(+s.wall || 0, 0) : null });
  if (step) $('caption').textContent = `${many ? 'Click a line to leave it out or bring it back. ' : ''}Grid squares are ${step} mm.${type === 'cutter' ? ' Drawn lines show at the line thickness you set.' : ''}${s.mirror ? ' Shown mirrored, like the model.' : ''}`;
  $('hole').textContent = !roller ? '' : roller.hole > 0 ? `${row([roller.hole], 'mm')} (${row([roller.hole], 'in')}) across${roller.hole < roller.wanted ? ', as wide as there is room for' : ''}.` : roller.wanted > 0 ? 'Left out, as this roller is too thin for it.' : 'None, so the roller is solid.';
  if (!roller) return;
  const squares = preview.drawRoller({ ...roller, tiles: tiles(roller), turned: s.rollerAround === 'height' });
  if (squares) $('surface-caption').textContent = `The roller's surface unrolled flat; the left and right edges meet. The roller is ${across} across, without the pattern. Grid squares are ${squares} mm.${roller.columns > roller.asked ? ` It has ${roller.columns} columns, as shifted ones only meet up when their number is even.` : ''}${roller.error ? ` ${roller.error}` : ''}`;
}
function showState() {
  let key = null;
  if (drawing) try { key = modelKey(options()); } catch { /* reported when making the model */ }
  const current = model && model.key === key;
  $('make').disabled = busy || !drawing;
  $('make').textContent = busy ? 'Making the model…' : model && !current ? 'Update 3D model' : 'Make 3D model';
  $('model').classList.toggle('stale', !!model && !current);
  $('result').hidden = !model;
  $('empty').hidden = !!model;
  $('empty').textContent = busy ? 'Making the model…' : 'Your 3D model will show here.';
  $('save').disabled = $('save-bambu').disabled = !current;
  if (model) $('notes').replaceChildren(...[...model.notes, ...(current && thin ? [thin] : [])].map(n => Object.assign(document.createElement('li'), { textContent: n })));
  if (model) $('state').textContent = current ? `Drawing ${row(model.size, 'mm')} (${row(model.size, 'in')}). The overall size ${{ stamp: 'includes the plate', tray: 'is for the parts as they are laid out', roller: 'is for the roller standing on its end, with the pattern' }[model.names ? 'tray' : model.type] ?? 'includes the border'}${all[type].scallops && type !== 'tray' && !model.names ? ' and scallops' : ''}.` : 'Settings have changed. Update the model to download it.';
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

/** @param source gives { text } of an SVG, or a picture as { image } */
async function open(source, name) {
  const at = ++latest;
  try {
    const given = await source();
    if (at !== latest) return; // a newer drawing was chosen meanwhile
    const read = await ask('open', { ...given, tracing: { speck: 0.5, even: false } });
    if (at !== latest) return;
    show(read, name, at);
  } catch (e) {
    if (at === latest) problem(e.message + (drawing ? ' The previous drawing is still open.' : ''));
  }
}
function show(read, name, at) {
  // tracing: the settings that turned a picture into this drawing, or null for an SVG
  drawing = { name, at, full: read.sizes, sizes: read.sizes, items: read.items, pieces: read.pieces, on: read.pieces.map(() => true), empty: false, ready: null, tracing: read.tracing };
  model = null; view?.clear(); $('key').hidden = true;
  preview.setDrawing(read.items, read.pieces);
  TYPES.forEach(fitSize);
  $('name').textContent = name;
  problem(read.warnings.join(' '));
  render();
}
const openFile = f => open(async () => (isPicture(f) ? { image: await readPicture(f) } : { text: await f.text() }), nameOf(f.name));
const openExample = path => open(async () => {
  const text = await EXAMPLES[path](), { type: kind = type, ...settings } = SHOWS[path] ?? {};
  type = kind; Object.assign(all[type], settings);
  return { text };
}, nameOf(path));

// ---------- pictures ----------
const TRACING = ['cutoff', 'speck', 'swap', 'even'];
let retrace = 0;
/** Traces the picture again. The lines that were switched off come back, since the shapes are new. */
function changeTracing(id, value) {
  // A new kind of picture needs its own cutoff.
  drawing.tracing = { ...drawing.tracing, [id]: value, ...(id === 'swap' || id === 'even' ? { cutoff: null } : {}) };
  renderTracing();
  clearTimeout(retrace);
  const { name, tracing } = drawing, at = ++latest;
  retrace = setTimeout(async () => {
    if (at !== latest) return;
    try { const read = await ask('open', { tracing }); if (at === latest) show(read, name, at); } catch (e) { if (at === latest) problem(e.message); }
  }, 60);
}
function renderTracing() {
  const t = drawing?.tracing;
  $('tracing').hidden = !t;
  if (!t) return;
  for (const id of ['swap', 'even']) $(id).checked = t[id];
  for (const id of ['cutoff', 'speck']) if (t[id] !== null) { $(id).value = t[id]; document.querySelector(`output[for=${id}]`).textContent = `${+t[id].toFixed(1)}%`; }
}

// ---------- lines and shapes in use ----------
const preview = createPreview($('flat'), i => use(drawing.on.map((v, k) => (k === i ? !v : v))), $('surface'));
const usable = () => drawing.pieces.flatMap((p, i) => (p.idle ? [] : [i]));
/** Switches pieces on or off. The rest of the drawing keeps its size, so width and height follow what is left. */
function use(on) {
  const from = drawing;
  from.on = on; problem(''); render(); // show it at once
  from.ready = ask('choose', { on }).then(sizes => {
    if (from !== drawing || from.on !== on) return; // overtaken by a newer choice
    from.empty = !sizes;
    if (sizes) {
      for (const t of TYPES) {
        const s = all[t], old = from.sizes[t].natural, now = sizes[t].natural;
        const kx = old[0] > 0 ? s.x / old[0] : s.y / old[1], ky = old[1] > 0 ? s.y / old[1] : kx;
        Object.assign(s, { x: now[0] * kx, y: now[1] * ky });
        if (!(now[s.axis === 'x' ? 0 : 1] > 0)) s.axis = s.axis === 'x' ? 'y' : 'x';
      }
      from.sizes = sizes; remember();
    }
    render();
  }).catch(e => { if (from === drawing && from.on === on) { from.empty = true; problem(e.message); render(); } });
}

async function make() {
  if (busy || !drawing) return;
  const from = drawing; let o;
  await from.ready; // sizes may still be on their way
  if (busy || from !== drawing) return;
  try { o = options(); } catch (e) { return problem(e.message); }
  const key = modelKey(o);
  busy = true; problem(''); showState();
  try {
    const m = await ask('make', { options: o });
    if (from !== drawing) return;
    $('dims').replaceChildren(row(m.overall, 'mm'), Object.assign(document.createElement('span'), { textContent: row(m.overall, 'in') }));
    const notes = [...m.notes];
    if (!view) notes.push('This browser has 3D graphics turned off, so the model cannot be shown. The download still works.');
    model = { ...m, notes, name: from.name, type: o.type, only: { one: '-part-1', two: '-part-2' }[o.type === 'tray' && o.trayParts] ?? '', key };
    const shape = [from.at, o.type, ...m.overall.map(Math.round)].join();
    view?.show(m.positions, m.overall, shape !== framed, m.parts); // keep the angle while only details change
    framed = shape;
    $('key').hidden = !view || !m.parts;
    for (const e of $('key').children) e.hidden = e.dataset.of !== o.type || !m.parts?.includes(+e.dataset.part);
    if (matchMedia('(max-width: 760px)').matches) $('model').scrollIntoView();
  } catch (e) { if (from === drawing) problem(e.message); } finally { busy = false; showState(); }
}

// ---------- events ----------
$('form').addEventListener('submit', e => { e.preventDefault(); if (own) parts[own].download(); else make(); });
$('form').addEventListener('input', ({ target: t }) => {
  const inch = t.dataset.inch, id = inch || t.dataset.id || (t.type === 'radio' ? t.name : t.id);
  if (TRACING.includes(id)) return changeTracing(id, t.type === 'checkbox' ? t.checked : +t.value);
  if (id !== 'type' && id !== 'scallopSpacing' && !(id in all[type])) return;
  change(id, t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.type === 'number' ? (t.value === '' ? NaN : inch ? toMm(+t.value) : +t.value) : t.value);
});
// Up and down in an inch box: a whole inch at a time would be far too much.
$('form').addEventListener('keydown', e => {
  const id = e.target.dataset.inch, turn = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (!id || !turn || split(id)) return;
  e.preventDefault();
  const step = roundFor(id) === tenths ? 0.1 : 0.01;
  e.target.value = +Math.max(+e.target.min, +e.target.value + turn * step).toFixed(3);
  e.target.dispatchEvent(new Event('input', { bubbles: true }));
});
$('form').addEventListener('focusout', () => setTimeout(render)); // tidy what was typed
$('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ''; });
$('example').addEventListener('change', e => { const p = e.target.value; if (p) openExample(p); e.target.value = ''; });
$('reset').addEventListener('click', () => { if (own) return parts[own].reset(); all[type] = fresh(type); for (const t of TYPES) for (const id of PRINTER) all[t][id] = all[type][id]; if (drawing) fitSize(type); remember(); render(); });
$('use-all').addEventListener('click', () => use(drawing.on.map(() => true)));
$('use-none').addEventListener('click', () => use(drawing.on.map((_, i) => drawing.pieces[i].idle)));
$('flat').addEventListener('piece', e => { $('flat-status').textContent = `${kindOf(drawing.items[drawing.pieces[e.detail].item]) === 'line' ? 'Drawn line' : 'Filled shape'}, ${usable().indexOf(e.detail) + 1} of ${usable().length}, ${drawing.on[e.detail] ? 'in use' : 'left out'}`; });
$('view').addEventListener('click', () => view?.frame());
function give(bytes, mime, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type: mime })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const bambuEnding = ({ printer, nozzle }) => `-${PRINTERS[printer].name}-${nozzle}-nozzle.3mf`;
function download(bytes, mime, ending) {
  const kind = { cutter: 'cutter', stamp: 'stamp', cutterstamp: 'stamp-cutter', roller: 'roller', tray: `tray${model.only}` }[model.type];
  give(bytes, mime, `${model.name.replace(/[^\p{L}\p{N}_-]+/gu, '-')}-${kind}-${model.size.map(Math.round).join('x')}mm${ending}`);
}
$('save').addEventListener('click', () => download(toStl(model.positions), 'model/stl', '.stl'));
$('save-bambu').addEventListener('click', async () => {
  const print = printing(), from = model;
  problem('');
  try {
    const bytes = await toBambu(from, { ...print, name: from.name });
    if (from === model) download(bytes, 'model/3mf', bambuEnding(print));
    $('usb').open = true;
  } catch (e) { problem(e.message + (from.type === 'tray' && !from.only && /too big/.test(e.message) ? ' Choose one part at a time under Parts to make.' : from.names && /too big/.test(e.message) ? ' That is for both pieces side by side.' : '')); }
});
let depth = 0;
const drag = on => { depth = on ? depth + 1 : Math.max(0, depth - 1); document.body.classList.toggle('drag', depth > 0); };
const filed = e => e.dataTransfer.types.includes('Files'); // rather than some words being moved within the text of a stamp
addEventListener('dragenter', e => { if (!filed(e)) return; e.preventDefault(); drag(true); });
addEventListener('dragleave', e => { if (filed(e)) drag(false); });
addEventListener('dragover', e => { if (filed(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!filed(e)) return; e.preventDefault(); depth = 1; drag(false); if (own && parts[own].drop) return parts[own].drop(e.dataTransfer); const f = e.dataTransfer.files[0]; if (f) (own ? parts[own].openFile : openFile)(f); });
{ const watch = new ResizeObserver(drawFlat); watch.observe($('flat')); watch.observe($('surface')); }

const printing = () => Object.fromEntries(PRINTER.map(id => [id, all[type][id]]));
const shared = {
  printing, give, changed: () => popup.refresh(),
  async giveBambu(model, name) {
    const print = printing();
    give(await toBambu(model, { ...print, name }), 'model/3mf', name + bambuEnding(print));
    $('usb').open = true;
  },
};
const parts = { rib: createRib(shared), text: createText(shared) };

restore(); render();
openExample(FIRST);
