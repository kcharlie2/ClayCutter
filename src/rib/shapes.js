// Shapes to start from, foot first, in mm. See line.js for what a node is.
const c = (x, y) => ({ x, y, s: 1, k: 'c' }), l = (x, y) => ({ x, y, s: 0, k: 'l' }), corner = (x, y) => ({ x, y, s: 0, k: 'c' });
export const SHAPES = {
  vase: { name: 'Round vase', nodes: [c(32, 0), c(51, 26), c(57, 58), c(44, 98), c(28, 124), c(35, 145)] },
  mug: { name: 'Belly mug', nodes: [c(34, 0), c(43, 20), c(46, 46), c(41, 76), c(43, 100)] },
  tumbler: { name: 'Tumbler', nodes: [l(32, 0), l(42, 125)] },
  bowl: { name: 'Bowl', nodes: [l(30, 0), corner(30, 7), c(55, 20), c(72, 44), c(79, 72)] },
  bottle: { name: 'Bottle', nodes: [c(36, 0), c(44, 40), c(40, 84), c(20, 116), c(14, 142), c(19, 165)] },
  planter: { name: 'Banded planter', nodes: [l(46, 0), l(58, 84), l(65, 84), l(68, 112)] },
};
