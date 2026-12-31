// Finds the fonts in a pile of files: font files, and the zip files that font sites hand out.
import { readFont } from './text.js';
import { unzip } from '../unzip.js';

const FONT = /\.(ttf|otf|woff)$/i, OTHER_FONT = /\.(woff2|ttc|otc)$/i, ZIP = /\.zip$/i;
const last = path => path.split(/[\\/]/).pop();
const stem = path => last(path).replace(/\.[^.]+$/, '');
const plain = s => (s ?? '').replace(/[\0-\x1f]/g, '').trim();

/** What a font calls itself. `file` is used when it does not say. */
function about(font, file) {
  const get = id => { try { return plain(font.getEnglishName(id)); } catch { return ''; } };
  const family = get('preferredFamily') || get('fontFamily') || file, style = get('preferredSubfamily') || get('fontSubfamily') || 'Regular';
  return { name: (get('fullName') || (/^regular$/i.test(style) ? family : `${family} ${style}`)).replace(/(?<=\S)\s+regular$/i, ''), family, style };
}

/**
 * @param files each { name, arrayBuffer(), inside }. `inside` says it came with a folder, where files that are not fonts are expected
 * @param progress called with how many of the files are done
 * @returns {Promise<{ fonts: { name, family, style, data: ArrayBuffer }[], failed: { name, why }[] }>} the fonts by name, once each
 */
export async function collectFonts(files, progress = () => {}) {
  const fonts = new Map(), failed = []; // fonts by name
  async function take(name, read, inside, depth) {
    const file = last(name);
    if (file.startsWith('.') || /(^|\/)__MACOSX\//.test(name)) return; // left by a Mac
    try {
      if (ZIP.test(file) && depth < 3) {
        const before = fonts.size + failed.length, seen = repeats;
        for (const f of unzip(new Uint8Array(await read()))) await take(f.path, async () => (await f.read()).buffer, true, depth + 1);
        if (!inside && fonts.size + failed.length === before && repeats === seen) throw Error('There is no TTF, OTF or WOFF font in it.');
      } else if (FONT.test(file)) {
        const data = await read(), font = about(readFont(data.slice(0)), stem(file)), same = [...fonts.values()].filter(f => f.name === font.name || f.own === font.name);
        // The same font as a TTF and an OTF counts once. Different fonts can share a name, as free fonts are not always named with care.
        if (same.some(f => f.file.toLowerCase() === stem(file).toLowerCase())) { repeats++; return; }
        const label = same.length ? `${font.name} (${stem(file)})` : font.name;
        fonts.set(label, { ...font, own: font.name, name: label, data, file: stem(file) });
      } else if (OTHER_FONT.test(file)) readFont(await read()); // says why it cannot be used
      else if (!inside) throw Error('This is not a font or a zip file.');
    } catch (e) { failed.push({ name: file, why: e.message }); }
  }
  let repeats = 0, count = 0;
  for (const f of files) { await take(f.name, () => f.arrayBuffer(), !!f.inside, 0); progress(++count); }
  const got = new Set([...fonts.values()].map(f => f.file.toLowerCase()));
  return {
    fonts: [...fonts.values()].map(({ name, family, style, data }) => ({ name, family, style, data })).sort((a, b) => a.name.localeCompare(b.name)),
    failed: failed.filter(f => !got.has(stem(f.name).toLowerCase())), // a web copy of a font that is here anyway
  };
}
