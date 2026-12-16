import { Assets, Sprite, Texture } from "pixi.js";
import type { SpriteManifest, SpriteSpec } from "../data/types";

export const BACKGROUND_URL = "/assets/farm-bg-v3-painted.jpg";

export function spriteUrl(file: string): string {
  return `/assets/sprites/${file}`;
}

export async function loadTextures(
  manifest: SpriteManifest,
): Promise<Map<string, Texture>> {
  const files = Object.keys(manifest.sprites);
  const urls = [BACKGROUND_URL, ...files.map(spriteUrl)];
  await Assets.load(urls);
  const textures = new Map<string, Texture>();
  for (const file of files) {
    textures.set(file, Assets.get(spriteUrl(file)));
  }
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
  const scale = displayWidth / texture.width;
  sprite.scale.set(scale);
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
