/** Spectra 6 inks: black, white, yellow, red, blue, green. */
export const SPECTRA_6: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [255, 255, 255],
  [255, 255, 0],
  [255, 0, 0],
  [0, 0, 255],
  [0, 255, 0],
];

interface Lab {
  L: number;
  a: number;
  b: number;
  rgb: readonly [number, number, number];
}

const PALETTE: readonly Lab[] = SPECTRA_6.map((rgb) => {
  const [L, a, b] = rgbToOklab(rgb[0], rgb[1], rgb[2]);
  return { L, a, b, rgb };
});

/**
 * Floyd–Steinberg dither onto the Spectra 6 palette.
 * Error spreads in sRGB; the nearest ink is chosen in OKLab so grass stays
 * green and the paths stay yellow. Rows alternate direction.
 */
export function floydSteinberg(
  source: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const count = width * height;
  const rgb = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const p = i * 4;
    const alpha = source[p + 3] / 255;
    // Composite any translucent pixel over warm paper before quantising.
    rgb[i * 3] = source[p] * alpha + 230 * (1 - alpha);
    rgb[i * 3 + 1] = source[p + 1] * alpha + 213 * (1 - alpha);
    rgb[i * 3 + 2] = source[p + 2] * alpha + 168 * (1 - alpha);
  }

  const out = new Uint8ClampedArray(count * 4);
  for (let y = 0; y < height; y++) {
    const leftToRight = y % 2 === 0;
    const xStart = leftToRight ? 0 : width - 1;
    const xEnd = leftToRight ? width : -1;
    const step = leftToRight ? 1 : -1;
    for (let x = xStart; x !== xEnd; x += step) {
      const i = (y * width + x) * 3;
      const r = rgb[i];
      const g = rgb[i + 1];
      const b = rgb[i + 2];
      const chosen = nearest(
        clampByte(r),
        clampByte(g),
        clampByte(b),
      );
      const o = (y * width + x) * 4;
      out[o] = chosen[0];
      out[o + 1] = chosen[1];
      out[o + 2] = chosen[2];
      out[o + 3] = 255;
      diffuse(rgb, width, height, x, y, step, r - chosen[0], g - chosen[1], b - chosen[2]);
    }
  }
  return out;
}

function nearest(r: number, g: number, b: number): readonly [number, number, number] {
  const [L, a, bLab] = rgbToOklab(r, g, b);
  let best = PALETTE[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const ink of PALETTE) {
    const dL = L - ink.L;
    const da = a - ink.a;
    const db = bLab - ink.b;
    // Hue matters a little more than lightness, so olive fields stay green.
    const distance = dL * dL * 0.65 + da * da + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = ink;
    }
  }
  return best.rgb;
}

function diffuse(
  rgb: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  step: number,
  er: number,
  eg: number,
  eb: number,
): void {
  spread(rgb, width, height, x + step, y, er, eg, eb, 7 / 16);
  spread(rgb, width, height, x - step, y + 1, er, eg, eb, 3 / 16);
  spread(rgb, width, height, x, y + 1, er, eg, eb, 5 / 16);
  spread(rgb, width, height, x + step, y + 1, er, eg, eb, 1 / 16);
}

function spread(
  rgb: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  er: number,
  eg: number,
  eb: number,
  weight: number,
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 3;
  rgb[i] += er * weight;
  rgb[i + 1] += eg * weight;
  rgb[i + 2] += eb * weight;
}

function clampByte(value: number): number {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return value;
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Björn Ottosson's OKLab, from linear sRGB. */
function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
