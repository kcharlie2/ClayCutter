// The font picker: fonts that come with the site, fonts the person added, and, where the
// browser allows it, the fonts installed on their computer.
import { FONTS } from './fonts.js';
import { readFont } from '../../src/text/text.js';
import { collectFonts } from '../../src/text/font-files.js';

// ---------- fonts kept in this browser ----------
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store(mode) {
  const open = indexedDB.open('clay-text-stamper', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('fonts', { keyPath: 'id' });
  return (await done(open)).transaction('fonts', mode).objectStore('fonts');
}
const byName = (a, b) => a.name.localeCompare(b.name);
const saved = async () => { try { return (await done((await store('readonly')).getAll())).sort(byName); } catch { return []; } };
/** Keeps fonts for the next visit. The files are stored as blobs, which stay on the disk until they are read. @returns if it worked */
async function save(fonts) {
  try {
    const into = await store('readwrite'), all = new Promise((ok, no) => { into.transaction.oncomplete = ok; into.transaction.onabort = () => no(into.transaction.error); });
    for (const { id, name, family, style, data, more } of fonts) into.put({ id, name, family, style, data: new Blob([data]), more });
    await all;
    return true;
  } catch { return false; } // storage is optional
}
const forget = async id => { try { await done((await store('readwrite')).delete(id)); } catch { /* it was not kept */ } };
const bytes = data => (data instanceof Blob ? data.arrayBuffer() : data);

const opened = new Map(); // id: the parsed font and its real bold and italic, { regular, b, i, bi }
const parse = files => Object.fromEntries(Object.entries(files).filter(([, data]) => data).map(([k, data]) => [k, readFont(data.slice(0))]));
/** The fonts in a list that are the bold and italic of this one, by the names of their styles. */
function relatives(font, all) {
  const words = s => new Set(s.toLowerCase().replace(/oblique/g, 'italic').split(/[\s-]+/).filter(w => w && !['regular', 'normal', 'book', 'roman'].includes(w)));
  const mine = words(font.style), family = all.filter(f => f.family === font.family), out = {};
  for (const [k, more] of [['b', ['bold']], ['i', ['italic']], ['bi', ['bold', 'italic']]]) {
    const want = new Set([...mine, ...more]);
    if (want.size !== mine.size + more.length) continue; // it is already bold or italic
    const found = family.find(f => { const w = words(f.style); return w.size === want.size && [...want].every(x => w.has(x)); });
    if (found) out[k] = found;
  }
  return out;
}
const quote = s => `"${s.replace(/["\\\n]/g, '')}"`;

const get = async url => (await fetch(url)).arrayBuffer();

/** The files that were dropped, with those in folders. */
export async function dropped(transfer) {
  const items = [...transfer.items].filter(i => i.kind === 'file').map(i => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() })), out = []; // read now, as they are gone after a wait
  async function walk(entry) {
    if (entry.isFile) { const f = await new Promise((ok, no) => entry.file(ok, no)); out.push({ name: f.name, inside: true, arrayBuffer: () => f.arrayBuffer() }); return; }
    const reader = entry.createReader();
    for (let some; (some = await new Promise((ok, no) => reader.readEntries(ok, no))).length;) for (const e of some) await walk(e); // it hands them out in parts
  }
  for (const { entry, file } of items) if (entry?.isDirectory) await walk(entry); else if (file) out.push(file);
  return out;
}

/**
 * @param pick called with the id and the parsed font with its bold and italic
 * @param fail called with a message about the font in use
 * @param say  called with a message about the fonts being added
 */
export function createFontList({ list, search, file, local, pick, fail, say }) {
  let groups = [['', FONTS.map(f => ({ ...f, css: `site-${f.id}`, load: async () => ({ regular: await get(f.url), i: f.italic && await get(f.italic) }) }))], ['Your fonts', []], ['On this computer', []]];
  let chosen = '', asked = 0;
  const find = id => groups.flatMap(g => g[1]).find(f => f.id === id);
  const face = (css, source) => { try { const f = new FontFace(css, source); document.fonts.add(f); f.load().catch(() => {}); } catch { /* the name shows in the page's font */ } };
  // The names of added fonts are written in the font itself, which is only opened once its name is on screen: there can be hundreds.
  const unseen = new Map(), eye = new IntersectionObserver(seen => { for (const { target, isIntersecting } of seen) if (isIntersecting) { eye.unobserve(target); const f = unseen.get(target.dataset.font); if (f) { unseen.delete(f.id); Promise.resolve(bytes(f.data)).then(d => face(`own-${f.id}`, d.slice(0)), () => {}); } } }, { root: list, rootMargin: '200px' });
  const own = font => {
    const { id, name, family, style, data, more = {} } = font;
    unseen.set(id, font);
    return { id, name, family, style, data, css: `own-${id}`, own: true, load: async () => {
      const files = { regular: await bytes(data), ...more };
      if (style) for (const [k, x] of Object.entries(relatives(font, groups[1][1].filter(f => f.style)))) files[k] ??= await bytes(x.data);
      return files;
    } };
  };

  function render() {
    const want = search.value.trim().toLowerCase(), all = groups.reduce((n, g) => n + g[1].length, 0);
    search.hidden = all < 25;
    eye.disconnect();
    list.replaceChildren(...groups.flatMap(([title, fonts]) => {
      const shown = fonts.filter(f => f.name.toLowerCase().includes(want));
      if (!shown.length) return [];
      return [...(title ? [Object.assign(document.createElement('p'), { textContent: title })] : []), ...shown.map(f => {
        const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'radio', name: 'text-font', value: f.id, checked: f.id === chosen });
        label.style.fontFamily = `${quote(f.css)}, system-ui, sans-serif`;
        label.append(input, f.name);
        if (!f.own) return label;
        const line = document.createElement('div'), off = Object.assign(document.createElement('button'), { type: 'button', textContent: '×', title: `Remove ${f.name}` });
        off.setAttribute('aria-label', off.title); off.addEventListener('click', () => remove(f.id));
        line.append(label, off); label.dataset.font = f.id;
        if (unseen.has(f.id)) eye.observe(label);
        return line;
      })];
    }));
    if (!list.children.length) list.append(Object.assign(document.createElement('p'), { textContent: 'No font has that name.' }));
  }
  const reveal = () => { const e = list.querySelector('label:has(:checked)'); if (e) list.scrollTop = e.offsetTop - list.clientHeight / 2; };

  async function choose(id) {
    const f = find(id), turn = ++asked;
    if (!f) return false;
    try {
      let font = opened.get(id);
      if (!font) { const files = await f.load(); font = parse(files); opened.set(id, font); if (f.local) { const { regular: data, ...more } = files; save([{ id, name: f.name, data, more }]); } }
      if (turn !== asked) return true; // another font was chosen meanwhile
      chosen = id; pick(id, font);
    } catch (e) { if (turn === asked) fail(e.message); }
    render();
    return true;
  }
  let adding = Promise.resolve();
  const add = files => (adding = adding.then(() => addNow(files)).catch(e => say(e.message))); // one pile after another
  async function addNow(files) {
    if (!files.length) return;
    say(files.length > 1 ? `Reading ${files.length} files…` : 'Reading the file…');
    const { fonts: found, failed } = await collectFonts(files, n => { if (files.length > 1) say(`Read ${n} of ${files.length} files…`); });
    const skipped = failed.length > 3 ? `Skipped ${failed.length} files that are not fonts this page can use: ${failed.slice(0, 5).map(f => f.name).join(', ')}${failed.length > 5 ? ' and others' : ''}.` : failed.map(f => `Skipped ${f.name}. ${f.why}`).join(' ');
    if (!found.length) return say(skipped || 'No fonts were found there.');
    const fonts = found.map(f => ({ ...f, id: `file-${f.name}` })), ids = new Set(fonts.map(f => f.id));
    const kept = await save(fonts);
    groups[1][1] = [...groups[1][1].filter(f => !ids.has(f.id)), ...fonts.map(own)].sort(byName);
    for (const f of groups[1][1]) opened.delete(f.id); // a new one can be the bold or italic of another
    search.value = '';
    await choose(fonts[0].id); reveal();
    say([fonts.length > 1 ? `Added ${fonts.length} fonts.` : `Added ${fonts[0].name}.`, kept ? '' : 'This browser could not store them, so they will be gone when you close the page.', skipped].filter(Boolean).join(' '));
  }
  async function remove(id) {
    const at = groups[1][1].findIndex(f => f.id === id), [gone] = groups[1][1].splice(at, 1), top = list.scrollTop;
    unseen.delete(id);
    for (const f of groups[1][1]) opened.delete(f.id);
    opened.delete(id); forget(id);
    if (id === chosen) await choose((groups[1][1][at] ?? groups[1][1][at - 1] ?? FONTS[0]).id); else render();
    list.scrollTop = top; say(`Removed ${gone.name}.`);
  }

  list.addEventListener('change', e => choose(e.target.value));
  search.addEventListener('input', render);
  file.addEventListener('change', () => { add([...file.files]); file.value = ''; });
  local.hidden = !('queryLocalFonts' in window);
  local.addEventListener('click', async () => {
    try {
      const fonts = await window.queryLocalFonts();
      if (!fonts.length) return fail('Your browser did not share any fonts. Upload the font file instead.');
      groups[2][1] = fonts.map(d => ({ id: `local-${d.postscriptName}`, name: d.fullName, css: d.fullName, local: true, load: async () => {
        const read = async x => (await x.blob()).arrayBuffer(), files = { regular: await read(d) };
        for (const [k, x] of Object.entries(relatives(d, fonts))) try { const data = await read(x); readFont(data.slice(0)); files[k] = data; } catch { /* imitated instead */ }
        return files;
      } }));
      const here = new Set(groups[2][1].map(f => f.id));
      groups[1][1] = groups[1][1].filter(f => !here.has(f.id));
      for (const id of here) opened.delete(id); // read again, with its bold and italic
      local.hidden = true; render(); search.focus();
    } catch { local.hidden = true; fail('This page could not list the fonts on your computer. Upload the font file instead.'); }
  });
  for (const f of FONTS) face(`site-${f.id}`, `url(${JSON.stringify(f.url)})`);

  return {
    add,
    /** Opens the font used last time, or the first one. */
    async start(id) {
      groups[1][1] = (await saved()).map(own);
      if (!await choose(id) || !chosen) await choose(FONTS[0].id);
      reveal();
    },
  };
}
