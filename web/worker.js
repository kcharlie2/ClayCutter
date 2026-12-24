// Reads drawings and builds models off the main thread, so the page stays responsive.
import { readSvg, readArt, measure, build, normalize, TYPES } from '../src/index.js';

let drawing = null;

const jobs = {
  open({ text }) {
    const { items, unit, warnings } = readSvg(text), art = readArt(items);
    const sizes = Object.fromEntries(TYPES.map(t => { const { bounds, natural } = measure(art, t, unit); return [t, { bounds, natural }]; }));
    drawing = { art, unit, warnings }; // only replaced once the new drawing is known to work
    return [{ items, sizes, warnings }];
  },
  make({ options }) {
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
