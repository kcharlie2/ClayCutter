// Reads drawings and builds models off the main thread, so the page stays responsive.
import { readSvg, readArt, measure, build, normalize, asInk, splitPieces, pickPieces, TYPES } from '../src/index.js';

let drawing = null;
const sizesOf = (art, unit) => Object.fromEntries(TYPES.map(t => { const { bounds, natural } = measure(art, t, unit); return [t, { bounds, natural }]; }));

const jobs = {
  open({ text }) {
    const read = readSvg(text), items = asInk(read.items), pieces = splitPieces(items), art = readArt(items);
    const sizes = sizesOf(art, read.unit);
    drawing = { items, pieces, art, unit: read.unit, warnings: read.warnings }; // only replaced once the new drawing is known to work
    return [{ items, pieces, sizes, warnings: read.warnings }];
  },
  // Keeps only some pieces. Answers with the new sizes, or null when nothing is left.
  choose({ on }) {
    const items = pickPieces(drawing.items, drawing.pieces, on);
    drawing.art = null;
    if (!items) return [null];
    const art = readArt(items), sizes = sizesOf(art, drawing.unit);
    drawing.art = art;
    return [sizes];
  },
  make({ options }) {
    if (!drawing.art) throw Error('Nothing in the drawing is switched on. Click a line in the preview to use it.');
    const { positions, notes, size, overall } = build(drawing.art, { ...normalize(options), unit: drawing.unit });
    return [{ positions, size, overall, notes: [...drawing.warnings, ...notes] }, [positions.buffer]];
  },
};

onmessage = ({ data }) => {
  try {
    const [result, transfer = []] = jobs[data.job](data);
    postMessage({ id: data.id, result }, transfer);
  } catch (e) { postMessage({ id: data.id, error: e.message }); }
};
