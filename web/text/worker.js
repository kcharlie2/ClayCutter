// Builds models off the main thread, so the page stays responsive while typing.
import { build, normalize } from '../../src/text/index.js';

onmessage = ({ data: { id, stamps, options } }) => {
  try {
    const o = normalize(options), result = stamps.map(lines => build(lines, o));
    postMessage({ id, result }, result.map(m => m.positions.buffer));
  } catch (e) { postMessage({ id, error: e.message }); }
};
