// The font picker: fonts that come with the site, fonts the person added, and, where the
// browser allows it, the fonts installed on their computer.
import { FONTS } from './fonts.js';
import { readFont } from '../../src/text/text.js';

const KEEP = 12; // most recent added fonts remembered in this browser

// ---------- fonts kept in this browser ----------
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store(mode) {
  const open = indexedDB.open('clay-text-stamper', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('fonts', { keyPath: 'id' });
  return (await done(open)).transaction('fonts', mode).objectStore('fonts');
}
const saved = async () => { try { return (await done((await store('readonly')).getAll())).sort((a, b) => b.at - a.at); } catch { return []; } };
async function save(font) {
  try {
    await done((await store('readwrite')).put({ ...font, at: Date.now() }));
    for (const old of (await saved()).slice(KEEP)) await done((await store('readwrite')).delete(old.id));
  } catch { /* storage is optional */ }
}

const opened = new Map(); // id: the parsed font and its real bold and italic, { regular, b, i, bi }
const parse = files => Object.fromEntries(Object.entries(files).filter(([, data]) => data).map(([k, data]) => [k, readFont(data.slice(0))]));
/** The installed fonts that are the bold and italic of this one, by the names of their styles. */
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

/** @param pick called with the id and the parsed font with its bold and italic. @param fail called with a message */
export function createFontList({ list, search, file, local, pick, fail }) {
  let groups = [['', FONTS.map(f => ({ ...f, css: `site-${f.id}`, load: async () => ({ regular: await get(f.url), i: f.italic && await get(f.italic) }) }))], ['Your fonts', []], ['On this computer', []]];
  let chosen = '', asked = 0;
  const find = id => groups.flatMap(g => g[1]).find(f => f.id === id);
  const face = (css, source) => { try { const f = new FontFace(css, source); document.fonts.add(f); f.load().catch(() => {}); } catch { /* the name shows in the page's font */ } };
  const own = ({ id, name, data, more = {} }) => { const css = `own-${id}`; face(css, data.slice(0)); return { id, name, css, load: async () => ({ regular: data, ...more }) }; };

  function render() {
    const want = search.value.trim().toLowerCase(), all = groups.reduce((n, g) => n + g[1].length, 0);
    search.hidden = all < 25;
    list.replaceChildren(...groups.flatMap(([title, fonts]) => {
      const shown = fonts.filter(f => f.name.toLowerCase().includes(want));
      if (!shown.length) return [];
      return [...(title ? [Object.assign(document.createElement('p'), { textContent: title })] : []), ...shown.map(f => {
        const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'radio', name: 'text-font', value: f.id, checked: f.id === chosen });
        label.style.fontFamily = `${quote(f.css)}, system-ui, sans-serif`;
        label.append(input, f.name);
        return label;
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
      if (!font) { const files = await f.load(); font = parse(files); opened.set(id, font); if (f.local) { const { regular: data, ...more } = files; save({ id, name: f.name, data, more }); } }
      if (turn !== asked) return true; // another font was chosen meanwhile
      chosen = id; pick(id, font);
    } catch (e) { if (turn === asked) fail(e.message); }
    render();
    return true;
  }
  async function add(upload) {
    try {
      const data = await upload.arrayBuffer(), name = upload.name.replace(/\.[^.]+$/, ''), id = `file-${name}`;
      opened.set(id, parse({ regular: data }));
      const font = { id, name, data };
      groups[1][1] = [own(font), ...groups[1][1].filter(f => f.id !== id)];
      save(font); search.value = '';
      await choose(id); reveal();
    } catch (e) { fail(e.message); }
  }

  list.addEventListener('change', e => choose(e.target.value));
  search.addEventListener('input', render);
  file.addEventListener('change', () => { if (file.files[0]) add(file.files[0]); file.value = ''; });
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
