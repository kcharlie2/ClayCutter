// How the settings in src/options.js are laid out on the page. Labels, defaults and
// smallest values come from there. A number box accepts more than its slider reaches.

/** Sliders beside the text and size: id, then [slider end, slider step]. */
export const SIZE = { letterSize: [120, 0.5], lineSpacing: [3, 0.05] };
/** Each group is a heading and its settings. */
export const GROUPS = [
  ['Letters', { extrudeHeight: [20, 0.1], puff: [200, 5] }],
  ['Plate', { baseHeight: [10, 0.1], basePad: [15, 0.5] }],
  ['Back', { lowerExtrude: [5, 0.1], lowerBorder: [10, 0.1] }],
];
