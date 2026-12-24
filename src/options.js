// Every setting and its default lives here. Change a default by editing `value`.
const C = 'cutter', S = 'stamp', B = 'cutterstamp';
export const TYPES = [C, S, B];

export const DEFAULT_TYPE = C;
// Longest side in mm, used when no size or scale is given.
export const DEFAULT_SIZE = { [C]: 60, [S]: 40, [B]: 60 };
// Pressing flips the shape. On means the pressed clay matches the drawing.
export const DEFAULT_MIRROR = { [C]: false, [S]: true, [B]: true };

// id: what it does, the types it applies to, default, and the smallest value or the choices.
export const OPTIONS = {
  bladeHeight: { label: 'Cutter height', types: [C, B], value: 15, min: 3, note: 'measured from the top of the border, or of the plate for a cutter stamp (default 8)' },
  wall: { label: 'Line thickness', types: [C, B], value: 0.8, min: 0.3, note: 'closed thin shapes keep their drawn thickness' },
  edge: { label: 'Cutting edge thickness', types: [C, B], value: 0.8, min: 0.2, note: 'set it below the line thickness for a finer edge' },
  edgeHeight: { label: 'Edge thins over the last', types: [C, B], value: 3, min: 0 },
  wallTaper: { label: 'Taper: extra wall thickness at the base', types: [C, B], value: 0, min: 0 },
  borderWidth: { label: 'Border width', types: [C, B], value: 4, min: 0, note: 'the thicker line at the bottom' },
  borderHeight: { label: 'Border height', types: [C], value: 3, min: 0.4, note: 'the bars across the base are as tall' },
  fillet: { label: 'Fillet into the border', types: [C, B], value: 3, min: 0, note: 'curved blend from wall to border' },
  handles: { label: 'Bars across the base', types: [C], value: 'cross', choices: ['none', 'bar', 'cross', 'grid'] },
  barWidth: { label: 'Bar width', types: [C], value: 6, min: 1 },
  barSpacing: { label: 'Grid spacing', types: [C], value: 25, min: 5 },
  fillMode: { label: 'Closed shapes', types: [C], value: 'auto', choices: ['auto', 'trace', 'drawn'], note: 'trace cuts around the edge; drawn uses the shape as the wall' },
  outlineOnly: { label: 'Outermost outline only', types: [C], value: false },
  relief: { label: 'Stamp height', types: [S, B], value: 4, min: 0.4 },
  stampTaper: { label: 'Taper: extra line thickness at the plate', types: [S, B], value: 0, min: 0 },
  plateHeight: { label: 'Plate thickness', types: [S, B], value: 3, min: 0.6 },
  plate: { label: 'Plate shape', types: [S], value: 'follow', choices: ['follow', 'rect', 'round'] },
  plateMargin: { label: 'Plate margin', types: [S], value: 3, min: 0 },
  outerBorder: { label: 'Outer border of the drawing', types: [B], value: 'cut', choices: ['cut', 'stamp'], note: 'cut makes it the cutter; stamp stamps it and puts the cutter just outside' },
  gap: { label: 'Gap from cutter to stamp', types: [B], value: 1, min: 0 },
  printer: { label: 'Printer', types: [C, S, B], value: 'h2d', choices: ['h2d', 'p1s'], note: 'Bambu Lab, for Bambu Studio files' },
  nozzle: { label: 'Nozzle size', types: [C, S, B], value: '0.4', choices: ['0.2', '0.4', '0.6', '0.8'], note: "your printer's nozzle in mm; for the thin wall note and Bambu Studio files" },
  filament: { label: 'Filament', types: [C, S, B], value: 'bambu', choices: ['bambu', 'generic'], note: 'PLA, for Bambu Studio files' },
};

// A cutter stamp needs a shorter blade so the stamp reaches the clay.
export const defaultFor = (id, type) => (id === 'bladeHeight' && type === B ? 8 : OPTIONS[id].value);

/** Fills in defaults and rejects values that cannot be built. */
export function normalize(given = {}) {
  const type = given.type ?? DEFAULT_TYPE;
  if (!TYPES.includes(type)) throw Error(`Type must be one of ${TYPES.join(', ')}.`);
  const o = { type, mirror: given.mirror ?? DEFAULT_MIRROR[type] };
  o.x = +(given.x ?? 0); o.y = +(given.y ?? 0); o.scale = +(given.scale ?? 1);
  // x and y win, then the longest side, then the scale, then the default longest side.
  o.size = o.x || o.y ? 0 : +(given.size ?? (given.scale === undefined ? DEFAULT_SIZE[type] : 0));
  if (!(o.x >= 0 && o.y >= 0 && o.size >= 0)) throw Error('Sizes must be above 0.');
  if (!o.x && !o.y && !o.size && !(o.scale > 0)) throw Error('The scale factor must be above 0.');
  for (const [id, d] of Object.entries(OPTIONS)) {
    let v = given[id] ?? defaultFor(id, type);
    if (d.choices) { v = String(v); if (!d.choices.includes(v)) throw Error(`${d.label} must be one of ${d.choices.join(', ')}.`); }
    else if (typeof d.value === 'number') {
      v = v === '' ? NaN : +v;
      if (d.types.includes(type) && !(v >= d.min && v <= 500)) throw Error(`${d.label} must be between ${d.min} and 500 mm.`);
    }
    o[id] = v;
  }
  return o;
}
