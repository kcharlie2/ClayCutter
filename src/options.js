// Every setting and its default lives here. Change a default by editing `value`.
const C = 'cutter', S = 'stamp', B = 'cutterstamp';
export const TYPES = [C, S, B];

// Size and direction. Leave x and y at 0 to use the scale factor.
export const GENERAL = { type: C, x: 0, y: 0, scale: 1, mirror: true };

// id: what it does, the types it applies to, default, and the smallest value or the choices.
export const OPTIONS = {
  bladeHeight: { label: 'Cutter height', types: [C, B], value: 15, min: 3, note: 'whole cutter; for a cutter stamp, measured from the plate (default 8)' },
  wall: { label: 'Line thickness', types: [C, B], value: 1, min: 0.3, note: 'closed thin shapes keep their drawn thickness' },
  edge: { label: 'Cutting edge thickness', types: [C, B], value: 0.5, min: 0.2 },
  edgeHeight: { label: 'Edge thins over the last', types: [C, B], value: 3, min: 0 },
  wallTaper: { label: 'Taper: extra wall thickness at the base', types: [C, B], value: 0, min: 0 },
  borderWidth: { label: 'Border width', types: [C, B], value: 5, min: 0, note: 'the thicker line at the bottom' },
  borderHeight: { label: 'Border height', types: [C], value: 3, min: 0.4 },
  fillet: { label: 'Fillet into the border', types: [C, B], value: 3, min: 0, note: 'curved blend from wall to border' },
  handles: { label: 'Bars across the base', types: [C], value: 'cross', choices: ['none', 'bar', 'cross', 'grid'] },
  barWidth: { label: 'Bar width', types: [C], value: 6, min: 1 },
  barHeight: { label: 'Bar height', types: [C], value: 3, min: 0.4 },
  barSpacing: { label: 'Grid spacing', types: [C], value: 25, min: 5 },
  fillMode: { label: 'Closed shapes', types: [C], value: 'auto', choices: ['auto', 'trace', 'drawn'], note: 'trace cuts around the edge; drawn uses the shape as the wall' },
  outlineOnly: { label: 'Outermost outline only', types: [C], value: false },
  relief: { label: 'Stamp height', types: [S, B], value: 3, min: 0.4 },
  stampTaper: { label: 'Taper: extra line thickness at the plate', types: [S, B], value: 0, min: 0 },
  plateHeight: { label: 'Plate thickness', types: [S, B], value: 3, min: 0.6 },
  plate: { label: 'Plate shape', types: [S], value: 'follow', choices: ['follow', 'rect', 'round'] },
  plateMargin: { label: 'Plate margin', types: [S], value: 3, min: 0 },
  gap: { label: 'Gap from cutter to stamp', types: [B], value: 1, min: 0 },
  space: { label: 'Space around the drawing', types: [B], value: 0, min: 0 },
};

// A cutter stamp needs a shorter blade so the stamp reaches the clay.
export const defaultFor = (id, type) => (id === 'bladeHeight' && type === B ? 8 : OPTIONS[id].value);

/** Fills in defaults and rejects values that cannot be built. */
export function normalize(given = {}) {
  const type = given.type ?? GENERAL.type;
  if (!TYPES.includes(type)) throw Error(`Type must be one of ${TYPES.join(', ')}.`);
  const o = { type, mirror: given.mirror ?? GENERAL.mirror };
  const sized = given.x || given.y || given.scale !== undefined; // an explicit size or scale replaces the default size
  o.x = +(given.x ?? (sized ? 0 : GENERAL.x)); o.y = +(given.y ?? (sized ? 0 : GENERAL.y)); o.scale = +(given.scale ?? GENERAL.scale);
  if (!(o.x >= 0 && o.y >= 0)) throw Error('X and Y sizes must be above 0.');
  if (!o.x && !o.y && !(o.scale > 0)) throw Error('The scale factor must be above 0.');
  for (const [id, d] of Object.entries(OPTIONS)) {
    let v = given[id] ?? defaultFor(id, type);
    if (d.choices) { if (!d.choices.includes(v)) throw Error(`${d.label} must be one of ${d.choices.join(', ')}.`); }
    else if (typeof d.value === 'number') {
      v = v === '' ? NaN : +v;
      if (d.types.includes(type) && !(v >= d.min && v <= 500)) throw Error(`${d.label} must be between ${d.min} and 500 mm.`);
    }
    o[id] = v;
  }
  return o;
}
