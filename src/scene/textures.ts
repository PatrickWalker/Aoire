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

async function splitPen(texture: Texture): Promise<{ back: Texture; front: Texture }> {
  const image = await loadImage(spriteUrl("pen-gated.png"));
  const width = image.naturalWidth || texture.width;
  const height = image.naturalHeight || texture.height;
  return {
    back: Texture.from(slicePen(image, width, height, 0, PEN_SPLIT_Y + PEN_OVERLAP)),
    front: Texture.from(slicePen(image, width, height, PEN_SPLIT_Y - PEN_OVERLAP, height)),
  };
}

function slicePen(
  image: HTMLImageElement,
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
