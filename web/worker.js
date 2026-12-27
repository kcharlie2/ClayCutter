// Reads drawings and builds models off the main thread, so the page stays responsive.
import { trace } from '../src/trace.js';
import { readSvg, readArt, measure, build, check, normalize, asInk, splitPieces, pickPieces, TYPES } from '../src/index.js';

let drawing = null, picture = null;
const sizesOf = (art, unit) => Object.fromEntries(TYPES.map(t => { const { bounds, natural } = measure(art, t, unit); return [t, { bounds, natural }]; }));

const jobs = {
  // Opens SVG text, or a picture. Without either, traces the last picture again with new settings.
  open({ text, image, tracing }) {
    if (image) picture = image;
    const traced = text === undefined ? trace(picture, tracing) : null;
    const read = readSvg(traced?.svg ?? text), items = asInk(read.items), pieces = splitPieces(items), art = readArt(items);
    const sizes = sizesOf(art, read.unit);
    drawing = { items, pieces, art, unit: read.unit, warnings: read.warnings }; // only replaced once the new drawing is known to work
    return [{ items, pieces, sizes, warnings: read.warnings, tracing: traced && { ...tracing, cutoff: traced.cutoff, swap: traced.swap } }];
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
  // Says what is too thin for the nozzle, or '', and how long the outer edge is.
  check({ options }) {
    return [drawing.art ? check(drawing.art, { ...normalize(options), unit: drawing.unit }) : { thin: '', long: 0 }];
  },
  make({ options }) {
    if (!drawing.art) throw Error('Nothing in the drawing is switched on. Click a line in the preview to use it.');
    const { positions, parts, names, notes, size, overall } = build(drawing.art, { ...normalize(options), unit: drawing.unit });
    return [{ positions, parts, names, size, overall, notes: [...drawing.warnings, ...notes] }, [positions.buffer]];
  },
};

onmessage = ({ data }) => {
  try {
    const [result, transfer = []] = jobs[data.job](data);
    postMessage({ id: data.id, result }, transfer);
  } catch (e) { postMessage({ id: data.id, error: e.message }); }
};
