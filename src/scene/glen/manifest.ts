import { Assets, type Texture } from "pixi.js";
import type { Point } from "../../data/types";

/** Everything the glen scene knows about the art comes from this one file. */
export const GLEN_BASE = "/glen/";

export interface GlenLayer {
  id: string;
  file: string;
  order: number;
  parallax: number;
}

export interface GlenSprite {
  displayWidth: number;
  anchor: readonly [number, number];
  file?: string;
  files?: string[];
}

export interface GlenField {
  id: string;
  band: string;
  layer: string;
  centroid: Point;
  anchor: Point;
  scale: number;
  polygon: Point[];
}

export interface GlenPlace {
  x: number;
  y: number;
  scale: number;
  layer: string;
}

export interface GlenManifest {
  panorama: { width: number; height: number };
  layers: GlenLayer[];
  sprites: Record<"sheep" | "flock" | "fox" | "collie" | "gate" | "fog" | "overgrowth", GlenSprite>;
  gate: GlenPlace;
  collie?: GlenPlace;
  fields: GlenField[];
}

export interface GlenArt {
  manifest: GlenManifest;
  layers: Map<string, Texture>;
  sheep: { idle: Texture; graze: Texture; walk: Texture };
  flocks: Texture[];
  fox: Texture;
  gate: Texture;
  collie: Texture | null;
  fog: Texture;
  overgrowth: Texture;
}

const url = (file: string) => `${GLEN_BASE}${file}`;

export async function loadGlen(): Promise<GlenArt> {
  const response = await fetch(url("fields.json"));
  if (!response.ok) throw new Error("The glen art is missing (public/glen/fields.json)");
  const manifest = (await response.json()) as GlenManifest;
  const { sprites } = manifest;
  const load = (file: string) => Assets.load<Texture>(url(file));

  const layerList = [...manifest.layers].sort((a, b) => a.order - b.order);
  const [layerTextures, sheep, flocks, fox, gate, collie, fog, overgrowth] = await Promise.all([
    Promise.all(layerList.map((layer) => load(layer.file))),
    Promise.all(sprites.sheep.files!.map(load)),
    Promise.all(sprites.flock.files!.map(load)),
    load(sprites.fox.file!),
    load(sprites.gate.file!),
    manifest.collie && sprites.collie?.file ? load(sprites.collie.file) : Promise.resolve(null),
    load(sprites.fog.file!),
    load(sprites.overgrowth.file!),
  ]);
  manifest.layers = layerList;
  return {
    manifest,
    layers: new Map(layerList.map((layer, index) => [layer.id, layerTextures[index]])),
    // The manifest lists idle, graze, walk in that order.
    sheep: { idle: sheep[0], graze: sheep[1], walk: sheep[2] },
    flocks,
    fox,
    gate,
    collie,
    fog,
    overgrowth,
  };
}
