import { Container, Graphics, type Texture } from "pixi.js";
import type { LandmarkKind, SceneData } from "../../data/types";
import { landmarkFile, landmarkOf } from "../landmarks";
import { spriteFrom } from "../textures";

/**
 * One felt prop per field, so each can be told apart by sight. A sprite named
 * `landmark-<kind>.png` in the manifest wins over the drawn version.
 */
export class LandmarksLayer {
  constructor(data: SceneData, props: Container, textures: Map<string, Texture>) {
    for (const field of data.map.fields) {
      const landmark = landmarkOf(field, data);
      if (!landmark) continue;
      const spec = data.sprites.sprites[landmarkFile(landmark.kind)];
      const view = spec ? spriteFrom(textures, spec) : draw(landmark.kind);
      view.position.set(landmark.at[0], landmark.at[1]);
      view.scale.set(field.scale);
      view.zIndex = landmark.at[1];
      view.eventMode = "none";
      props.addChild(view);
    }
  }
}

/* Drawn around (0, 0) as the ground point, lit from the upper left. */

const STONE = 0x8b8780;
const STONE_DARK = 0x4f4c4a;
const STONE_LIGHT = 0xb9b3a8;
const WOOD = 0x9a6a3c;
const WOOD_DARK = 0x54381f;

function shadow(g: Graphics, x: number, y: number, rx: number, ry: number): void {
  g.ellipse(x + 3, y + 1, rx, ry).fill({ color: 0x2c2914, alpha: 0.28 });
}

/** A felt pebble: dark stitched rim, soft highlight. */
function stone(g: Graphics, x: number, y: number, rx: number, ry: number, color = STONE): void {
  g.ellipse(x, y, rx, ry).fill({ color }).stroke({ color: STONE_DARK, width: 1.5 });
  g.ellipse(x - rx * 0.25, y - ry * 0.3, rx * 0.45, ry * 0.35).fill({ color: STONE_LIGHT, alpha: 0.7 });
}

const PAINTERS: Record<LandmarkKind, (g: Graphics) => void> = {
  hawthorn(g) {
    shadow(g, 4, 0, 24, 8);
    g.poly([-4, 1, -2, -14, -8, -26, -3, -26, 2, -18, 8, -28, 11, -25, 5, -12, 5, 1]).fill({ color: WOOD_DARK });
    const tufts: Array<[number, number, number, number]> = [
      [-12, -30, 14, 0x34502a],
      [14, -32, 15, 0x34502a],
      [1, -40, 17, 0x466131],
      [20, -40, 10, 0x466131],
      [-6, -44, 10, 0x5c7639],
      [9, -46, 9, 0x5c7639],
    ];
    for (const [x, y, r, color] of tufts) g.circle(x, y, r).fill({ color });
    for (const [x, y] of [[-14, -34], [-4, -46], [8, -38], [18, -44], [22, -32], [2, -30]]) {
      g.circle(x, y, 2.4).fill({ color: 0xf3ecdc });
    }
  },
  cairn(g) {
    shadow(g, 2, 0, 28, 8);
    stone(g, -13, -6, 14, 9);
    stone(g, 13, -5, 13, 8, 0x77736d);
    stone(g, 1, -14, 13, 9);
    stone(g, -1, -24, 9, 6.5, 0x99948a);
    stone(g, 1, -32, 5.5, 4.5);
  },
  bench(g) {
    shadow(g, 0, 0, 30, 7);
    for (const x of [-22, 18]) g.rect(x, -20, 4, 21).fill({ color: WOOD_DARK });
    g.roundRect(-27, -28, 54, 8, 3).fill({ color: WOOD }).stroke({ color: WOOD_DARK, width: 1.5 });
    g.roundRect(-27, -14, 54, 9, 3).fill({ color: 0xb8854f }).stroke({ color: WOOD_DARK, width: 1.5 });
  },
  reeds(g) {
    g.ellipse(0, -2, 34, 13).fill({ color: 0x55652f });
    g.ellipse(1, -2, 29, 10).fill({ color: 0x3f7590 });
    g.ellipse(-7, -4, 13, 3).fill({ color: 0x86afbd, alpha: 0.8 });
    for (const [x, y, h] of [[-24, 2, 24], [-19, 4, 32], [-13, 3, 20], [17, 3, 28], [23, 1, 21]]) {
      g.moveTo(x, y)
        .quadraticCurveTo(x - 2, y - h * 0.6, x + 2, y - h)
        .stroke({ color: 0xc9ba62, width: 2.5, cap: "round" });
      g.ellipse(x + 1.6, y - h + 3, 2.6, 6).fill({ color: WOOD_DARK });
    }
  },
  "standing-stone"(g) {
    shadow(g, 6, 0, 20, 7);
    g.poly([-13, 0, -15, -24, -9, -45, 1, -52, 10, -43, 14, -19, 12, 0])
      .fill({ color: STONE })
      .stroke({ color: STONE_DARK, width: 2, join: "round" });
    g.poly([-10, -6, -11, -25, -6, -42, 0, -47, -3, -24, -3, -5]).fill({ color: STONE_LIGHT, alpha: 0.7 });
    g.ellipse(4, -16, 5, 3).fill({ color: 0x9aa055 });
    stone(g, -15, -1, 6, 4);
  },
  "pitch-markers"(g) {
    for (const x of [-22, 22]) {
      shadow(g, x, 0, 11, 4);
      stone(g, x, -5, 10, 7);
      stone(g, x, -15, 7, 6, 0xece5d3);
    }
  },
};

function draw(kind: LandmarkKind): Graphics {
  const g = new Graphics();
  PAINTERS[kind](g);
  return g;
}
