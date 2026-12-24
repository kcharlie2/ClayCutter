import { readSvg } from './read-svg.js';
import { readArt, measure, build } from './geometry.js';
import { normalize } from './options.js';
import { toStl } from './stl.js';

export { readSvg, readArt, measure, build, normalize, toStl };
export { asInk, splitPieces, kindOf, pickPieces } from './pieces.js';
export { OPTIONS, DEFAULT_SIZE, DEFAULT_MIRROR, TYPES, defaultFor } from './options.js';

/** SVG text in, closed mesh out. See options.js for the settings. */
export function makeModel(svgText, options) {
  const { items, unit, warnings } = readSvg(svgText);
  const model = build(readArt(items), { ...normalize(options), unit });
  return { ...model, notes: [...warnings, ...model.notes] };
}
