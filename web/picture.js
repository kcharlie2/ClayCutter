// Reads an uploaded picture into brightness values that src/trace.js can follow.
const MOST = 1200, LEAST = 800; // the longest side that is traced, in pixels

/** Whether a file is a picture and not an SVG. */
export const isPicture = file => file.type.startsWith('image/') && file.type !== 'image/svg+xml' && !/\.svg$/i.test(file.name);

export async function readPicture(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw Error('This browser cannot open that image. Save it as a PNG or JPG and try again.'); }
  const longest = Math.max(bitmap.width, bitmap.height), k = Math.min(MOST, Math.max(LEAST, longest)) / longest; // small ones are enlarged, which smooths their steps
  const width = Math.max(1, Math.round(bitmap.width * k)), height = Math.max(1, Math.round(bitmap.height * k));
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), c = canvas.getContext('2d', { willReadFrequently: true });
  // See-through parts count as paper: white, or black when the art itself is light.
  const on = paper => {
    c.fillStyle = paper; c.fillRect(0, 0, width, height);
    c.imageSmoothingQuality = 'high'; c.drawImage(bitmap, 0, 0, width, height);
    const { data } = c.getImageData(0, 0, width, height), gray = new Uint8Array(width * height);
    let low = 255, high = 0;
    for (let i = 0; i < gray.length; i++) { const v = gray[i] = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]; low = Math.min(low, v); high = Math.max(high, v); }
    return { gray, range: high - low };
  };
  const white = on('#fff'), best = white.range < 40 ? [white, on('#000')].sort((a, b) => b.range - a.range)[0] : white;
  bitmap.close();
  return { gray: best.gray, width, height, scale: 1 / k };
}
