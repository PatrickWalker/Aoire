import type { CounterBox } from "../data/types";

const HEIGHT = 22;
const PAD_X = 11;
const BORDER = 2;
const FONT = 'bold 13px "Liberation Sans", Arial, Helvetica, sans-serif';

/**
 * Draws the counter tag over an already dithered frame, so error diffusion
 * never touches the text. The tag is rasterised on its own canvas and every
 * pixel it covers is snapped to pure black or white, keeping the frame on the
 * Spectra 6 inks.
 *
 * `box` is the corner reserved for the tag, in the frame's own pixels. The tag
 * is sized to the label, right aligned and vertically centred in that box.
 */
export function stampBadge(frame: HTMLCanvasElement, label: string, box: CounterBox): void {
  const target = frame.getContext("2d");
  const tag = document.createElement("canvas");
  const measure = tag.getContext("2d");
  if (!target || !measure) throw new Error("Could not open a 2D canvas");

  measure.font = FONT;
  const width = Math.ceil(measure.measureText(label).width) + PAD_X * 2;
  tag.width = width;
  tag.height = HEIGHT;

  // Resizing a canvas resets its state, so style it afterwards.
  const context = tag.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not open a 2D canvas");
  pill(context, 0, width, HEIGHT, "#000000");
  pill(context, BORDER, width, HEIGHT, "#ffffff");
  context.fillStyle = "#000000";
  context.font = FONT;
  context.textBaseline = "middle";
  context.fillText(label, PAD_X, HEIGHT / 2 + 1);

  const left = Math.round(box.x + box.w - width);
  const top = Math.round(box.y + (box.h - HEIGHT) / 2);
  const under = target.getImageData(left, top, width, HEIGHT);
  const over = context.getImageData(0, 0, width, HEIGHT).data;
  for (let p = 0; p < over.length; p += 4) {
    // Outside the pill the dithered hillside shows through.
    if (over[p + 3] < 128) continue;
    const luma = 0.2126 * over[p] + 0.7152 * over[p + 1] + 0.0722 * over[p + 2];
    const ink = luma < 140 ? 0 : 255;
    under.data.fill(ink, p, p + 3);
    under.data[p + 3] = 255;
  }
  target.putImageData(under, left, top);
}

function pill(
  context: CanvasRenderingContext2D,
  inset: number,
  width: number,
  height: number,
  color: string,
): void {
  context.beginPath();
  context.roundRect(inset, inset, width - inset * 2, height - inset * 2, height / 2 - inset);
  context.fillStyle = color;
  context.fill();
}
