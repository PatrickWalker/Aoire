import type { CounterBox } from "../data/types";

const HEIGHT = 22;
const PAD_X = 11;
const BORDER = 2;
const FONT = 'bold 13px "Liberation Sans", Arial, Helvetica, sans-serif';
const NAME_FONT = 'bold 16px "Liberation Sans", Arial, Helvetica, sans-serif';

/**
 * Draws the counter tag over an already dithered frame, so error diffusion
 * never touches the text. The tag is rasterised on its own canvas and every
 * pixel it covers is snapped to pure black or white, keeping the frame on the
 * Spectra 6 inks.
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

  const context = tag.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not open a 2D canvas");
  pill(context, 0, width, HEIGHT, "#000000");
  pill(context, BORDER, width, HEIGHT, "#ffffff");
  context.fillStyle = "#000000";
  context.font = FONT;
  context.textBaseline = "middle";
  context.fillText(label, PAD_X, HEIGHT / 2 + 1);

  const left = Math.round(Math.min(Math.max(0, box.x + box.w - width), frame.width - width));
  const top = Math.round(Math.min(Math.max(0, box.y + (box.h - HEIGHT) / 2), frame.height - HEIGHT));
  stamp(target, context, left, top);
}

/** Crisp field name stamped onto the gatepost board after dithering. */
export function stampNameOnBoard(
  frame: HTMLCanvasElement,
  name: string,
  board: { x: number; y: number; w: number; h: number },
): void {
  const target = frame.getContext("2d");
  if (!target) throw new Error("Could not open a 2D canvas");
  const left = Math.round(board.x);
  const top = Math.round(board.y);
  const width = Math.max(8, Math.round(board.w));
  const height = Math.max(8, Math.round(board.h));
  if (left >= frame.width || top >= frame.height) return;

  const tag = document.createElement("canvas");
  tag.width = width;
  tag.height = height;
  const context = tag.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not open a 2D canvas");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#000000";
  context.font = NAME_FONT;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lines = wrap(context, name, width - 8);
  const lineHeight = 18;
  const start = height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => {
    context.fillText(line, width / 2, start + index * lineHeight);
  });
  stamp(target, context, left, top);
}

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (context.measureText(next).width <= maxWidth || !current) current = next;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/**
 * Copies a tag onto the frame with every pixel snapped to black, white, or
 * red, so anti-aliasing cannot add colours the panel does not have.
 */
function stamp(
  target: CanvasRenderingContext2D,
  tag: CanvasRenderingContext2D,
  left: number,
  top: number,
): void {
  const { width, height } = tag.canvas;
  const clipLeft = Math.max(0, left);
  const clipTop = Math.max(0, top);
  const clipRight = Math.min(target.canvas.width, left + width);
  const clipBottom = Math.min(target.canvas.height, top + height);
  if (clipRight <= clipLeft || clipBottom <= clipTop) return;
  const under = target.getImageData(clipLeft, clipTop, clipRight - clipLeft, clipBottom - clipTop);
  const over = tag.getImageData(clipLeft - left, clipTop - top, clipRight - clipLeft, clipBottom - clipTop).data;
  for (let p = 0; p < over.length; p += 4) {
    if (over[p + 3] < 128) continue;
    const red = over[p] > 140 && over[p + 1] < 100;
    const luma = 0.2126 * over[p] + 0.7152 * over[p + 1] + 0.0722 * over[p + 2];
    const ink = luma < 140 ? 0 : 255;
    under.data.set(red ? [255, 0, 0, 255] : [ink, ink, ink, 255], p);
  }
  target.putImageData(under, clipLeft, clipTop);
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
