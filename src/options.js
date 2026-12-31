// Every setting and its default lives here. Change a default by editing `value`.
const C = 'cutter', S = 'stamp', B = 'cutterstamp', T = 'tray', R = 'roller';
export const TYPES = [C, S, B, T, R];
const EDGED = [C, S, B, T]; // a roller has no outer edge to scallop

export const DEFAULT_TYPE = C;
// Longest side in mm, used when no size or scale is given.
export const DEFAULT_SIZE = { [C]: 60, [S]: 40, [B]: 60, [T]: 100, [R]: 100 };
// Pressing flips the shape. On means the pressed clay matches the drawing.
export const DEFAULT_MIRROR = { [C]: false, [S]: true, [B]: true, [T]: true, [R]: true };

// id: what it does, the types it applies to, default, and the smallest value or the choices.
// Numbers are mm unless `unit` says otherwise.
export const OPTIONS = {
  twoPieces: { label: 'Stamp and cutter as two pieces', types: [B], value: false, note: 'off makes one piece, on a plate that they share; the bars, border height, plate shape and plate margin are only for two pieces' },
  bladeHeight: { label: 'Cutter height', types: [C, B], value: 15, min: 3, note: 'measured from the top of the border, or of the plate for a stamp+cutter in one piece (default 8 for a stamp+cutter)' },
  wall: { label: 'Line thickness', types: [C, B], value: 0.8, min: 0.3, note: 'closed thin shapes keep their drawn thickness' },
  edge: { label: 'Cutting edge thickness', types: [C, B], value: 0.8, min: 0.2, note: 'set it below the line thickness for a finer edge' },
  edgeHeight: { label: 'Edge thins over the last', types: [C, B], value: 3, min: 0 },
  wallTaper: { label: 'Taper angle', types: [C, B], value: 0, min: 0, max: 45, unit: '°', note: '0 is straight; the wall gets thicker toward the base, up to the border width' },
  borderWidth: { label: 'Border width', types: [C, B], value: 4, min: 0, note: 'the thicker line at the bottom' },
  borderHeight: { label: 'Border height', types: [C, B], value: 3, min: 0.4, note: 'the bars across the base are as tall' },
  fillet: { label: 'Fillet into the border', types: [C, B], value: 3, min: 0, note: 'curved blend from wall to border' },
  handles: { label: 'Bars across the base', types: [C, B], value: 'cross', choices: ['none', 'bar', 'cross', 'grid'] },
  barWidth: { label: 'Bar width', types: [C, B], value: 6, min: 1 },
  barSpacing: { label: 'Grid spacing', types: [C, B], value: 25, min: 5 },
  fillMode: { label: 'Closed shapes', types: [C], value: 'auto', choices: ['auto', 'trace', 'drawn'], note: 'trace cuts around the edge; drawn uses the shape as the wall' },
  outlineOnly: { label: 'Outermost outline only', types: [C], value: false },
  relief: { label: 'Stamp height', types: [S, B, R], value: 4, min: 0.4, note: 'default 2 for a roller, where it is the depth when the pattern sinks in' },
  stampTaper: { label: 'Taper angle', types: [S, B, R], value: 0, min: 0, max: 60, unit: '°', note: '0 is straight; raised lines get thicker toward the plate. Default 45 for a roller, to print without supports' },
  topRound: { label: 'Rounded top edge', types: [S, B, R], value: 0, min: 0, note: 'radius of the corner where the side of a raised line meets its top' },
  plateHeight: { label: 'Plate thickness', types: [S, B, T], value: 3, min: 0.6, note: 'default 5 for a tray' },
  plate: { label: 'Plate shape', types: [S, B], value: 'follow', choices: ['follow', 'rect', 'round'] },
  plateMargin: { label: 'Plate margin', types: [S, B], value: 3, min: 0 },
  outerBorder: { label: 'Outer border of the drawing', types: [B], value: 'cut', choices: ['cut', 'stamp'], note: 'cut makes it the cutter; stamp stamps it and puts the cutter just outside' },
  gap: { label: 'Gap from cutter to stamp', types: [B], value: 1, min: 0 },
  trayShape: { label: 'Shape of the flat bottom', types: [T], value: 'outline', choices: ['outline', 'round', 'rect'], note: 'outline is the outermost line of the drawing; the others go around the whole drawing' },
  trayMargin: { label: 'Space around the drawing', types: [T], value: 10, min: 0, note: 'for a round or rect shape' },
  trayRim: { label: 'Offset for the angled edge', types: [T], value: 15, min: 3, note: 'how far part 2 reaches past part 1' },
  trayGap: { label: 'Gap between the two parts', types: [T], value: 0.3, min: 0.2, note: 'on each side' },
  trayDesign: { label: 'Design inside the tray', types: [T], value: 'none', choices: ['none', 'raised', 'sunken'], note: 'how it ends up in the clay' },
  trayDepth: { label: 'Design depth', types: [T], value: 2, min: 0.4 },
  rollerPattern: { label: 'Pattern', types: [R], value: 'raised', choices: ['raised', 'sunken'], note: 'raised sticks out of the roller, sunken goes into it' },
  rollerAround: { label: 'Goes around the roller', types: [R], value: 'width', choices: ['width', 'height'], note: 'the side of the drawing that sets the circumference' },
  rollerRepeat: { label: 'Columns, around the roller', types: [R], value: 1, min: 1, max: 50, unit: '' },
  rollerRows: { label: 'Rows, along the roller', types: [R], value: 1, min: 1, max: 50, unit: '' },
  rollerShift: { label: 'Shift every other column', types: [R], value: 0, min: 0, max: 100, unit: '%', note: 'of the distance from one row to the next; an odd number of columns becomes the next even one, so they meet up' },
  rollerGap: { label: 'Space between columns', types: [R], value: 0, min: 0, note: 'also after the last one, so it adds to the circumference' },
  rollerRowGap: { label: 'Space between rows', types: [R], value: 0, min: 0, note: 'and half of it at each end' },
  rollerEnds: { label: 'Margin at top and bottom', types: [R], value: 3, min: 0 },
  rollerHole: { label: 'Hole through the middle', types: [R], value: 25, min: 0, max: 90, unit: '%', note: "of the roller's diameter, without a pattern that sticks out; 0 makes it solid" },
  scallops: { label: 'Scalloped edge', types: EDGED, value: false },
  scallopCount: { label: 'Number of scallops', types: EDGED, value: 16, min: 3, max: 200, unit: '' },
  scallopPuff: { label: 'Puffiness', types: EDGED, value: 60, min: 5, max: 100, unit: '%', note: '100 makes half circles' },
  trayParts: { label: 'Parts to make', types: [T], value: 'beside', choices: ['beside', 'nested', 'one', 'two'], note: 'both side by side, both with part 1 inside part 2, or only one of them' },
  printer: { label: 'Printer', types: TYPES, value: 'h2d', choices: ['h2d', 'p1s'], note: 'Bambu Lab, for Bambu Studio files' },
  nozzle: { label: 'Nozzle size', types: TYPES, value: '0.4', choices: ['0.2', '0.4', '0.6', '0.8'], note: "your printer's nozzle in mm; for the thin wall note and Bambu Studio files" },
  filament: { label: 'Filament', types: TYPES, value: 'bambu', choices: ['bambu', 'generic'], note: 'PLA, for Bambu Studio files' },
};

// A stamp+cutter needs a shorter blade so the stamp reaches the clay. A tray is wide, so its plate is stiffer. A roller prints standing up, and
// spreads outward, so its pattern is shallow with sloped sides: straight ones would hang in the air.
const OWN = { bladeHeight: { [B]: 8 }, relief: { [R]: 2 }, stampTaper: { [R]: 45 }, plateHeight: { [T]: 5 } };
export const defaultFor = (id, type) => OWN[id]?.[type] ?? OPTIONS[id].value;

const unitOf = ({ unit = 'mm' }) => (unit === 'mm' ? ' mm' : unit);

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
      if (d.types.includes(type) && !(v >= d.min && v <= (d.max ?? 500))) throw Error(`${d.label} must be between ${d.min} and ${d.max ?? 500}${unitOf(d)}.`);
    }
    o[id] = v;
  }
  return o;
}
