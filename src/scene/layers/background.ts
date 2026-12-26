import { Container, Graphics, Sprite, Text } from "pixi.js";
import type { FieldMap, SceneData } from "../../data/types";
import { backgroundTexture, foregroundTexture } from "../textures";

const FONT = '"Liberation Serif", "DejaVu Serif", Palatino, Georgia, serif';

/** Felt colours matched to the painted Hillside. */
const PALETTE = {
  sky: 0x93a6b8,
  cloud: 0xf1e8cf,
  farHill: 0x7c9250,
  midHill: 0x6e8b3e,
  nearHill: 0x86a043,
  meadow: 0x7f9b3d,
  wall: 0x8a8d90,
  wallDark: 0x5f6266,
};

/**
 * The painted backdrop, or for a template without art yet a marked stand-in
 * in the same felt palette. The foreground fence is drawn again on top so
 * feet stay behind the rails. A slot with no field on it gets no wall and no
 * pen, and on the stand-in art it is simply open hill.
 */
export class BackgroundLayer {
  readonly view = new Container();
  readonly foreground = new Container();

  constructor(data: SceneData) {
    const map = data.map;
    const background = map.background;
    this.view.eventMode = "none";
    this.foreground.eventMode = "none";
    if (background.kind === "placeholder") {
      this.view.addChild(placeholderArt(map, data.template.title, data.template.capacity));
      return;
    }
    const sprite = new Sprite(backgroundTexture(background.url));
    sprite.eventMode = "none";
    sprite.width = map.canvas[0];
    sprite.height = map.canvas[1];
    this.view.addChild(sprite);

    if (map.foregroundTop < map.canvas[1]) {
      const fence = new Sprite(foregroundTexture(background.url, map.canvas[1], map.foregroundTop));
      fence.eventMode = "none";
      fence.y = map.foregroundTop;
      fence.width = map.canvas[0];
      fence.height = map.canvas[1] - map.foregroundTop;
      this.foreground.addChild(fence);
    }
  }
}

function placeholderArt(map: FieldMap, title: string, capacity: number): Container {
  const [width, height] = map.world;
  const [frameWidth] = map.canvas;
  const art = new Container();
  const ground = new Graphics();
  ground.rect(0, 0, width, height).fill({ color: PALETTE.nearHill });
  ground.rect(0, 0, width, height * 0.3).fill({ color: PALETTE.sky });
  for (let section = 0; section < map.sections; section++) {
    // Each section's clouds sit well inside it, so nothing is cut at a seam.
    for (const [x, y, w] of [[240, 70, 300], [1080, 82, 340]]) {
      const cx = x + section * frameWidth;
      ground.roundRect(cx - w / 2, y - 22, w, 44, 22).fill({ color: PALETTE.cloud });
      ground.circle(cx - w * 0.18, y - 22, 28).fill({ color: PALETTE.cloud });
      ground.circle(cx + w * 0.1, y - 30, 34).fill({ color: PALETTE.cloud });
    }
  }
  // Three felt ridges, far to near.
  for (const [base, amp, color] of [
    [0.22, 28, PALETTE.farHill],
    [0.3, 34, PALETTE.midHill],
    [0.42, 30, PALETTE.nearHill],
  ] as const) {
    ground.moveTo(0, height);
    for (let x = 0; x <= width; x += 20) {
      ground.lineTo(x, ridgeY(height, base, amp, x));
    }
    ground.lineTo(width, height).closePath().fill({ color });
  }
  art.addChild(ground);

  for (const field of map.fields) {
    const pasture = new Graphics();
    const points = field.polygon.flat();
    const wall = Math.max(6, 16 * field.scale);
    pasture.poly(points).fill({ color: PALETTE.meadow });
    pasture.poly(points).stroke({ color: PALETTE.wall, width: wall, alignment: 0, join: "round" });
    pasture.poly(points).stroke({ color: PALETTE.wallDark, width: 1.5, alignment: 0, join: "round" });
    art.addChild(pasture);
  }

  for (let section = 0; section < map.sections; section++) {
    const where = map.sections > 1 ? ` \u00b7 section ${section + 1} of ${map.sections}` : "";
    const tag = new Container();
    const text = new Text({
      text: `PLACEHOLDER ART \u00b7 ${title}${where} \u00b7 ${capacity} fields \u00b7 coordinates only`,
      style: { fontFamily: FONT, fontSize: 18, fill: "#5a3a1d", letterSpacing: 0.6 },
    });
    const plate = new Graphics();
    plate.roundRect(0, 0, text.width + 28, text.height + 12, (text.height + 12) / 2);
    plate.fill({ color: 0xf6e3a1 }).stroke({ color: 0xb98a2f, width: 2 });
    text.position.set(14, 6);
    tag.addChild(plate, text);
    tag.position.set(
      Math.round(section * frameWidth + (frameWidth - tag.width) / 2),
      height - tag.height - 8,
    );
    art.addChild(tag);
  }

  // A cairn on the ridge where one valley section meets the next.
  for (let section = 1; section < map.sections; section++) {
    art.addChild(ridgeMarker(section * frameWidth, ridgeY(height, 0.3, 34, section * frameWidth)));
  }
  return art;
}

/** Height of a felt ridge at `x`. Smooth in x, so sections join without a seam. */
function ridgeY(height: number, base: number, amp: number, x: number): number {
  return height * base + Math.sin(x / 210 + base * 9) * amp + Math.sin(x / 83) * 6;
}

/** Three stacked stones: a quiet marker, not a sign. */
function ridgeMarker(x: number, y: number): Graphics {
  const marker = new Graphics();
  marker.ellipse(x, y + 2, 26, 8).fill({ color: PALETTE.wallDark, alpha: 0.25 });
  marker.ellipse(x, y - 4, 20, 10).fill({ color: PALETTE.wall });
  marker.ellipse(x - 2, y - 15, 14, 8).fill({ color: 0x9a9da0 });
  marker.ellipse(x + 1, y - 24, 8, 6).fill({ color: PALETTE.wall });
  marker.ellipse(x, y - 4, 20, 10).stroke({ color: PALETTE.wallDark, width: 1.5 });
  marker.ellipse(x - 2, y - 15, 14, 8).stroke({ color: PALETTE.wallDark, width: 1.5 });
  marker.ellipse(x + 1, y - 24, 8, 6).stroke({ color: PALETTE.wallDark, width: 1.5 });
  marker.eventMode = "none";
  return marker;
}
