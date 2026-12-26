import { Assets, Rectangle, Sprite, Texture } from "pixi.js";
import type { Background, SpriteManifest, SpriteSpec } from "../data/types";

export const PEN_BACK = "pen-gated-back";
export const PEN_FRONT = "pen-gated-front";

/** Split the gated pen so sheep can stand behind the front wall and gate. */
const PEN_SPLIT_Y = 108;
const PEN_OVERLAP = 8;

export function spriteUrl(file: string): string {
  return `/assets/sprites/${file}`;
}

export async function loadTextures(
  manifest: SpriteManifest,
  background: Background,
): Promise<Map<string, Texture>> {
  const files = Object.keys(manifest.sprites);
  const urls = files.map(spriteUrl);
  // A placeholder background is drawn in code and has no picture to load.
  if (background.kind === "painted") urls.push(background.url);
  await Assets.load(urls);
  const textures = new Map<string, Texture>();
  for (const file of files) {
    textures.set(file, Assets.get(spriteUrl(file)));
  }
  const pen = textures.get("pen-gated.png");
  if (!pen) throw new Error("Missing pen-gated.png");
  const split = await splitPen(pen);
  textures.set("pen-gated.png", split.cleaned);
  textures.set(PEN_BACK, split.back);
  textures.set(PEN_FRONT, split.front);
  return textures;
}

export function spriteFrom(
  textures: Map<string, Texture>,
  spec: SpriteSpec,
  displayWidth = spec.displayWidth,
): Sprite {
  const texture = textures.get(spec.file);
  if (!texture) throw new Error(`Missing texture ${spec.file}`);
  const sprite = new Sprite(texture);
  sprite.anchor.set(spec.anchor[0], spec.anchor[1]);
  const scale = displayWidth / spec.width;
  sprite.scale.set(scale);
  sprite.eventMode = "none";
  return sprite;
}

export function spriteFromTexture(
  texture: Texture,
  spec: SpriteSpec,
  displayWidth = spec.displayWidth,
): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(spec.anchor[0], spec.anchor[1]);
  sprite.scale.set(displayWidth / spec.width);
  sprite.eventMode = "none";
  return sprite;
}

export function requireSpec(
  manifest: SpriteManifest,
  file: string,
): SpriteSpec {
  const spec = manifest.sprites[file];
  if (!spec) throw new Error(`Sprite manifest has no ${file}`);
  return spec;
}

export function fieldDisplayWidth(spec: SpriteSpec, fieldScale: number): number {
  return spec.displayWidth * fieldScale;
}

export function backgroundTexture(url: string): Texture {
  return Assets.get(url) as Texture;
}

export function foregroundTexture(url: string, mapHeight: number, top: number): Texture {
  const source = backgroundTexture(url);
  const sourceTop = (top / mapHeight) * source.height;
  return new Texture({
    source: source.source,
    frame: new Rectangle(0, sourceTop, source.width, source.height - sourceTop),
  });
}

async function splitPen(texture: Texture): Promise<{ cleaned: Texture; back: Texture; front: Texture }> {
  const image = await loadImage(spriteUrl("pen-gated.png"));
  const width = image.naturalWidth || texture.width;
  const height = image.naturalHeight || texture.height;
  const cleaned = quietPenCanvas(image, width, height);
  return {
    cleaned: Texture.from(cleaned),
    back: Texture.from(slicePen(cleaned, width, height, 0, PEN_SPLIT_Y + PEN_OVERLAP)),
    front: Texture.from(slicePen(cleaned, width, height, PEN_SPLIT_Y - PEN_OVERLAP, height)),
  };
}

/** Softens the pale inner rim so the stone wall sits cleanly on the felt. */
function quietPenCanvas(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read the pen sprite");
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height);
  const data = pixels.data;
  const alphaAt = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    return data[(y * width + x) * 4 + 3];
  };
  const nearOpen = (x: number, y: number, radius: number): boolean => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (alphaAt(x + dx, y + dy) < 12) return true;
      }
    }
    return false;
  };
  const stoneAt = (x: number, y: number): [number, number, number] | null => {
    let best: [number, number, number] | null = null;
    let bestLum = 999;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const i = (ny * width + nx) * 4;
        if (data[i + 3] < 240) continue;
        const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        if (lum >= bestLum || lum > 118) continue;
        bestLum = lum;
        best = [data[i], data[i + 1], data[i + 2]];
      }
    }
    return best;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = data[i + 3];
      if (a < 12) continue;
      if (!nearOpen(x, y, 4)) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const stone = stoneAt(x, y);
      const fringe = a < 236;
      if (!fringe && lum < 128) continue;
      if (stone) {
        data[i] = Math.round(r * 0.18 + stone[0] * 0.82);
        data[i + 1] = Math.round(g * 0.18 + stone[1] * 0.82);
        data[i + 2] = Math.round(b * 0.18 + stone[2] * 0.82);
      } else {
        data[i] = Math.round(r * 0.25 + 78 * 0.75);
        data[i + 1] = Math.round(g * 0.25 + 74 * 0.75);
        data[i + 2] = Math.round(b * 0.25 + 68 * 0.75);
      }
      if (fringe) data[i + 3] = Math.round(a * (nearOpen(x, y, 1) ? 0.18 : 0.42));
      else if (lum > 160) data[i + 3] = Math.round(a * 0.78);
    }
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function slicePen(
  image: HTMLCanvasElement,
  width: number,
  height: number,
  y0: number,
  y1: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not split the pen sprite");
  context.drawImage(image, 0, 0);
  const top = Math.max(0, Math.floor(y0));
  const bottom = Math.min(height, Math.ceil(y1));
  if (top > 0) context.clearRect(0, 0, width, top);
  if (bottom < height) context.clearRect(0, bottom, width, height - bottom);
  return canvas;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${url}`));
    image.src = url;
  });
}
