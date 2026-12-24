// How the settings in src/options.js are laid out on the page. Labels, defaults and
// smallest values come from there. A number box accepts more than its slider reaches.

/** Each group is a heading and its settings: id, then [slider end, slider step] or names for the choices. */
export const GROUPS = [
  ['Cutter', {
    bladeHeight: [40, 0.5], wall: [5, 0.1], edge: [5, 0.1], edgeHeight: [15, 0.5], wallTaper: [5, 0.1],
    fillMode: { auto: 'Detect', trace: 'Cut around the edge', drawn: 'Use as the wall' }, outlineOnly: null,
  }],
  ['Border at the base', { borderWidth: [15, 0.5], borderHeight: [15, 0.2], fillet: [12, 0.5] }],
  ['Handles', {
    handles: { none: 'None', bar: 'One bar', cross: 'Cross', grid: 'Grid' },
    barWidth: [20, 0.5], barHeight: [15, 0.2], barSpacing: [80, 1],
  }],
  ['Stamp', {
    relief: [15, 0.2], stampTaper: [5, 0.1], plateHeight: [15, 0.2],
    plate: { follow: 'Follows the drawing', rect: 'Rectangle', round: 'Round' }, plateMargin: [20, 0.5], gap: [10, 0.1], space: [20, 0.5],
  }],
];

export const HINTS = {
  wall: 'Only changes drawn lines. Closed thin shapes keep the thickness they were drawn with.',
  edge: 'Set it below the line thickness for a finer edge.',
  wallTaper: '0 is off. The wall gets this much thicker toward the base.',
  stampTaper: '0 is off. Lines get this much thicker toward the plate, so pressing harder prints them wider.',
  fillet: 'A curved blend that keeps the wall from snapping at the border.',
  handles: 'Bars across the base keep a large open shape from bending.',
};

/** Settings that do nothing until another one is set. */
export const NEEDS = {
  edgeHeight: s => +s.edge < +s.wall,
  barWidth: s => s.handles !== 'none',
  barHeight: s => s.handles !== 'none',
  barSpacing: s => s.handles === 'grid',
};
