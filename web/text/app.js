// Making a text stamp: its text, font, settings and downloads. Everything it uses on the page has an id or name that starts with text-.
import { PRINTERS } from '../../src/bambu.js';
import { OPTIONS, TYPES, ALIGN, STYLES, applies, DEFAULT_TYPE, DEFAULT_MIRROR, defaultFor, normalize } from '../../src/text/options.js';
import { layout, splitLines, plain } from '../../src/text/text.js';
import { layOut } from '../../src/text/plate.js';
import { toStl } from '../../src/stl.js';
import { zip } from '../../src/zip.js';
import { INCH, tenths, small, boxed, toMm } from '../inches.js';
import { SIZE, GROUPS } from './controls.js';
import { createFontList, dropped } from './font-list.js';
import { createEditor } from './editor.js';
import { drawPreview } from './drawing.js';
import { createModelView } from './model.js';

const $ = id => document.getElementById(`text-${id}`), one = q => document.querySelector(q);
const STORE = 'clay-text-stamper', MOST = 60; // stamps at once

// ---------- controls ----------
const slider = (id, [max, step]) => {
  const { label, min, unit = 'mm' } = OPTIONS[id];
  return `<div class="field${unit === 'mm' ? '' : ' alone'}" data-field="text-${id}"><label for="text-${id}">${label}</label>
  <span class="num"><input type="number" id="text-${id}" min="${min}" step="any" inputmode="decimal"><i>${unit}</i></span>${unit === 'mm' ? `
  <span class="num"><input type="number" data-inch="text-${id}" min="${min / INCH}" step="any" inputmode="decimal" aria-label="${label}, inches"><i>in</i></span>` : ''}
  <input type="range" data-id="text-${id}" min="${min}" max="${max}" step="${step}" aria-label="${label}, slider"></div>`;
};
const sliders = fields => Object.entries(fields).map(e => slider(...e)).join('');

/**
 * @param page.printing   returns the printer, nozzle and filament in use
 * @param page.changed    called when the pictures of the inputs are out of date
 * @param page.give       hands a file to the visitor: bytes, type, name
 * @param page.giveBambu  the same for a model that still has to become a Bambu Studio file
 */
export function createText(page) {
  $('sizes').innerHTML = sliders(SIZE);
  $('groups').innerHTML = GROUPS.map(([title, fields]) => `<fieldset><legend>${title}</legend>${sliders(fields)}</fieldset>`).join('');

  // ---------- state ----------
  // Each kind keeps its own settings, because their defaults differ.
  const fresh = type => ({ align: 'center', style: 'flat', mirror: DEFAULT_MIRROR[type], ...Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type) ?? defaultFor(id, DEFAULT_TYPE)])) });
  const S = { text: [{ text: "POTTER'S\nCHOICE" }], each: 'all', type: DEFAULT_TYPE, font: '', all: Object.fromEntries(TYPES.map(t => [t, fresh(t)])) };
  let on = false, printer = '', font = null; // font: { regular, b, i, bi }, all but the first where there is one
  let stamps = []; // { name, lines }
  let models = null; // one for each stamp, once made

  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (typeof d.font === 'string') S.font = d.font;
    if (Array.isArray(d.text) && d.text.every(r => typeof r?.text === 'string')) S.text = d.text.map(({ text, b, i, u }) => ({ text, b: !!b, i: !!i, u: !!u }));
    if (TYPES.includes(d.type)) S.type = d.type;
    if (['all', 'line'].includes(d.each)) S.each = d.each;
    for (const t of TYPES) {
      const s = S.all[t];
      for (const k in s) if (typeof d.all[t][k] === typeof s[k]) s[k] = d.all[t][k];
      if (!ALIGN.includes(s.align)) s.align = 'center';
      if (!STYLES.includes(s.style)) s.style = 'flat';
    }
  } catch { /* first visit, or storage is off */ }
  const remember = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch { /* storage is optional */ } };

  // ---------- page ----------
  const tidy = v => (Number.isFinite(v) ? +v.toFixed(2) : '');
  const several = () => S.each === 'line';
  function render() {
    const s = S.all[S.type];
    for (const [name, value] of [['type', S.type], ['each', S.each], ['align', s.align], ['style', s.style]]) one(`[name=text-${name}][value=${value}]`).checked = true;
    for (const id in OPTIONS) {
      if ($(id) !== document.activeElement) $(id).value = tidy(s[id]);
      const inch = one(`[data-inch=text-${id}]`), range = one(`[data-id=text-${id}]`);
      if (inch && inch !== document.activeElement) inch.value = boxed(s[id], small);
      if (range !== document.activeElement) range.value = s[id];
    }
    $('mirror').checked = s.mirror;
    const lines = !several() && plain(S.text).trim().includes('\n');
    for (const id in OPTIONS) {
      const field = one(`[data-field=text-${id}]`);
      field.hidden = !applies(id, S.type, s.style) || (id === 'lineSpacing' && !lines);
      for (const e of field.querySelectorAll('input')) e.disabled = field.hidden; // or the browser refuses to submit the form over a number nobody can see
    }
    $('align').hidden = !lines;
    for (const g of $('groups').children) g.hidden = !g.querySelector('[data-field]:not([hidden])');
    $('mirror-hint').textContent = S.type === 'letters'
      ? (s.mirror ? 'On: the letters are backwards, for pressing into clay.' : 'Off: the letters read normally, for signs and lettering.')
      : (s.mirror ? 'On: the pressed clay reads correctly.' : 'Off: the text will come out backwards in the clay.');
    const many = several() && stamps.length > 1;
    $('save').textContent = many ? `Download ${stamps.length} STLs (zip)` : 'Download STL';
    $('save-bambu').textContent = `Download ${many ? 'all ' : ''}for Bambu ${PRINTERS[page.printing().printer].name}`;
    $('front').textContent = S.type === 'stamp' ? 'Stamping side' : 'Front';
    if (on) page.changed();
  }
  function problem(text) { $('problem').hidden = !text; $('problem').textContent = text; }
  const ready = is => { $('save').disabled = $('save-bambu').disabled = !is; };

  function drawFlat() {
    const s = S.all[S.type], stamp = S.type === 'stamp';
    const step = drawPreview($('flat'), stamps.map(t => t.lines), { pad: stamp ? s.basePad : 0, border: stamp && s.lowerExtrude > 0 ? s.lowerBorder : 0, flip: stamp ? !s.mirror : s.mirror });
    $('caption').textContent = step ? `${stamp ? (s.mirror ? 'The back of the stamp, which reads the same as the pressed clay.' : 'The back of the stamp. The clay will read backwards too.') : 'The letters from above.'} Grid squares are ${step} mm.` : '';
  }

  // ---------- making the model ----------
  // The model maker, the 3D view and the fonts only load once a text stamp is wanted.
  let worker, view, fonts;
  let turn = 0, busy = false, queued = null, timer = 0, framed = '', side = false;
  function start() {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      busy = false;
      if (queued) send(queued); // the settings moved on meanwhile
      else if (data.id === turn) data.error === undefined ? show(data.result) : stop(data.error);
    };
    worker.onerror = () => stop('This page could not start its model maker. Reload it, or try a newer browser.');
    view = createModelView($('stage'));
    fonts = createFontList({
      list: $('fonts'), search: $('search'), file: $('file'), local: $('local'), fail: problem, say(text) { $('added').hidden = !text; $('added').textContent = text; },
      pick(id, opened) { S.font = id; font = opened; update(); },
    });
    fonts.start(S.font);
  }
  function send(job) { queued = null; busy = true; worker.postMessage(job); }

  /** Nothing to make: says why, and keeps the last model faded. */
  function stop(why) {
    models = null; problem(why); ready(false);
    $('model').classList.add('stale'); $('result').hidden = true;
  }

  function update() {
    remember();
    const s = S.all[S.type], texts = several() ? splitLines(S.text).filter(t => plain(t).trim()) : plain(S.text).trim() ? [S.text] : [];
    models = null; turn++; queued = null; clearTimeout(timer); stamps = [];
    ready(false); $('model').classList.add('stale');
    if (font) try {
      const options = { ...s, type: S.type, nozzle: +page.printing().nozzle }, o = normalize(options), missing = new Set();
      if (texts.length > MOST) throw Error(`That is ${texts.length} stamps. Make up to ${MOST} at a time.`);
      for (const text of texts) {
        const l = layout(font, text, o);
        l.missing.forEach(c => missing.add(c));
        if (l.lines.length) stamps.push({ name: plain(text), lines: l.lines });
      }
      if (!stamps.length && !missing.size) throw Error('Type some text to make a stamp.');
      problem(missing.size ? `This font has no ${[...missing].join(' ')}` : '');
      if (stamps.length) {
        const job = { id: turn, stamps: stamps.map(t => t.lines), options };
        timer = setTimeout(() => (busy ? (queued = job) : send(job)), 150);
      }
      drawFlat();
    } catch (e) { stop(e.message); if (!stamps.length) drawFlat(); }
    render();
  }

  const row = (sizes, unit) => `${sizes.map(n => (unit === 'in' ? tenths(n) : +n.toFixed(1))).join(' × ')} ${unit}`;
  const room = () => PRINTERS[page.printing().printer].room;
  function show(result) {
    models = result;
    const { positions, overall } = layOut(result, 0), [w, h, z] = overall, many = result.length > 1, notes = [...new Set(result.flatMap(m => m.notes))]; // one above the other, like the list
    const { name } = PRINTERS[page.printing().printer];
    if (result.some(m => m.overall.some((v, i) => v > room()[i]))) notes.push(`This is too big for the Bambu Lab ${name}, which has room for ${room().join(' × ')} mm.`);
    if (!view) notes.push('This browser has 3D graphics turned off, so the model cannot be shown. The download still works.');
    $('dims').textContent = many ? `${result.length} stamps, ${row([z], 'mm')} (${row([z], 'in')}) tall` : `${row(overall, 'mm')} (${row(overall, 'in')})`;
    $('state').textContent = many ? `The widest is ${row([w], 'mm')} (${row([w], 'in')}).` : '';
    $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { textContent: n })));
    $('result').hidden = false; $('empty').hidden = true; ready(true);
    $('model').classList.remove('stale');
    const shape = [S.type, S.all[S.type].style, many, Math.round(Math.log(w) * 4), Math.round(Math.log(h) * 4)].join();
    view?.show(positions, overall, { reframe: shape !== framed, back: side, recess: S.type === 'stamp' ? S.all.stamp.lowerExtrude : 0 }); // keep the angle while only details change
    framed = shape;
  }

  // ---------- downloads ----------
  const clean = s => s.trim().replace(/['"’“”]/g, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'text';
  const kind = () => (S.all[S.type].style === 'balloon' ? 'balloon-' : '') + (S.type === 'stamp' ? 'text-stamp' : 'letters');
  const fileName = (m, i) => `${clean(stamps[i].name)}-${kind()}-${m.overall.slice(0, 2).map(Math.round).join('x')}mm`;
  async function download() {
    if (!models) return;
    if (models.length === 1) return page.give(toStl(models[0].positions), 'model/stl', `${fileName(models[0], 0)}.stl`);
    const used = new Set(), files = {}, name = `${kind()}-${models.length}.zip`;
    models.forEach((m, i) => {
      const base = fileName(m, i); let name = base;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}-${n}`;
      used.add(name.toLowerCase()); files[`${name}.stl`] = toStl(m.positions);
    });
    page.give(await zip(files), 'application/zip', name);
  }
  async function downloadBambu() { // a list of stamps goes on one plate
    if (!models) return;
    problem('');
    const many = models.length > 1, model = many ? layOut(models, room()[0]) : models[0];
    try { await page.giveBambu(model, many ? `${kind()}-${models.length}` : fileName(models[0], 0)); }
    catch (e) { problem(e.message + (many && /too big/.test(e.message) ? ' Make fewer stamps at a time.' : '')); $('problem').scrollIntoView({ block: 'nearest' }); }
  }

  // ---------- events ----------
  $('fields').addEventListener('input', ({ target: t }) => {
    const inch = t.dataset.inch, id = (inch || t.dataset.id || (t.type === 'radio' ? t.name : t.id)).slice('text-'.length), s = S.all[S.type];
    if (['each', 'type'].includes(id)) S[id] = t.value;
    else if (id in s) s[id] = t.type === 'checkbox' ? t.checked : t.type === 'radio' ? t.value : t.value === '' ? NaN : inch ? toMm(+t.value) : +t.value;
    else return;
    update();
  });
  $('fields').addEventListener('keydown', e => { // a whole inch at a time would be far too much
    const id = e.target.dataset.inch, turn = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!id || !turn) return;
    e.preventDefault(); e.target.value = +Math.max(+e.target.min, +e.target.value + turn * 0.01).toFixed(3);
    e.target.dispatchEvent(new Event('input', { bubbles: true }));
  });
  $('search').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); }); // not a download
  $('fields').addEventListener('focusout', () => setTimeout(render)); // tidy what was typed
  $('front').addEventListener('click', () => { side = false; view?.frame(side); });
  $('back').addEventListener('click', () => { side = true; view?.frame(side); });
  $('save-bambu').addEventListener('click', downloadBambu);
  new ResizeObserver(drawFlat).observe($('flat'));

  createEditor($('box'), $('marks'), runs => { S.text = runs; update(); }).write(S.text);
  render();
  return {
    drop: async transfer => { const files = await dropped(transfer); fonts?.add(files); },
    /** What the pictures of the inputs are drawn from. */
    now: () => ({ type: S.type, settings: S.all[S.type] }),
    show(now) { on = now; if (!on) return; if (!worker) start(); else update(); },
    printerChanged() { const p = page.printing(), key = `${p.printer} ${p.nozzle}`; if (key !== printer) { printer = key; update(); } }, // the notes depend on it
    download,
    reset() { S.all[S.type] = fresh(S.type); update(); },
  };
}
