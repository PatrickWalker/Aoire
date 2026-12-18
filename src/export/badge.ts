import type { CounterBox } from "../data/types";

const HEIGHT = 22;
const PAD_X = 11;
const BORDER = 2;
const FONT = 'bold 13px "Liberation Sans", Arial, Helvetica, sans-serif';
const NAME_FONT = 'bold 18px "Liberation Sans", Arial, Helvetica, sans-serif';
const NAME_HEIGHT = 48;
const NAME_PAD_X = 24;
const NAME_TOP = 10;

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
  stamp(target, context, left, top);
}

/** The close-up name tag, centred along the top of the frame. */
export function stampNameBadge(
  frame: HTMLCanvasElement,
  text: { name: string; counts: string },
): void {
  const target = frame.getContext("2d");
  const tag = document.createElement("canvas");
  const measure = tag.getContext("2d");
  if (!target || !measure) throw new Error("Could not open a 2D canvas");

  measure.font = NAME_FONT;
  const nameWidth = measure.measureText(text.name).width;
  measure.font = FONT;
  const countsWidth = measure.measureText(text.counts).width;
  const width = Math.ceil(Math.max(nameWidth, countsWidth)) + NAME_PAD_X * 2;
  tag.width = width;
  tag.height = NAME_HEIGHT;

  const context = tag.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not open a 2D canvas");
  plank(context, 0, width, "#000000");
  plank(context, BORDER, width, "#ffffff");
  context.fillStyle = "#000000";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = NAME_FONT;
  context.fillText(text.name, width / 2, 17);
  context.font = FONT;
  context.fillText(text.counts, width / 2, 36);
  // Nail heads in red ink, one at each end.
  context.fillStyle = "#ff0000";
  for (const x of [11, width - 11]) context.fillRect(x - 2, NAME_HEIGHT / 2 - 2, 5, 5);

  stamp(target, context, Math.round((frame.width - width) / 2), NAME_TOP);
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
  const under = target.getImageData(left, top, width, height);
  const over = tag.getImageData(0, 0, width, height).data;
  for (let p = 0; p < over.length; p += 4) {
    // Outside the tag the dithered hillside shows through.
    if (over[p + 3] < 128) continue;
    const red = over[p] > 140 && over[p + 1] < 100;
    const luma = 0.2126 * over[p] + 0.7152 * over[p + 1] + 0.0722 * over[p + 2];
    const ink = luma < 140 ? 0 : 255;
    under.data.set(red ? [255, 0, 0, 255] : [ink, ink, ink, 255], p);
  }
  target.putImageData(under, left, top);
}

function plank(
  context: CanvasRenderingContext2D,
  inset: number,
  width: number,
  color: string,
): void {
  context.beginPath();
  context.roundRect(inset, inset, width - inset * 2, NAME_HEIGHT - inset * 2, 8 - inset);
  context.fillStyle = color;
  context.fill();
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
