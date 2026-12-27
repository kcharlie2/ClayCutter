import { readSvg } from './read-svg.js';
import { readArt, measure, build, check, checkThin } from './geometry.js';
import { normalize } from './options.js';
import { toStl } from './stl.js';

export { readSvg, readArt, measure, build, check, checkThin, normalize, toStl };
export { toBambu, PRINTERS } from './bambu.js';
export { asInk, splitPieces, kindOf, pickPieces } from './pieces.js';
export { rollerSize, tiles } from './roller.js';
export { OPTIONS, DEFAULT_SIZE, DEFAULT_MIRROR, TYPES, defaultFor } from './options.js';

/** SVG text in, closed mesh out. See options.js for the settings. */
export function makeModel(svgText, options) {
  const { items, unit, warnings } = readSvg(svgText);
  const art = readArt(items), o = { ...normalize(options), unit }, model = build(art, o), thin = checkThin(art, o);
  return { ...model, notes: [...warnings, ...model.notes, ...(thin ? [thin] : [])] };
}
