import { Container, Sprite, type Texture } from "pixi.js";
import { ridgeCount } from "../../data/shepherd";
import type { SceneData } from "../../data/types";
import { hashString, mulberry32, pointInPolygon } from "../geometry";
import { fieldDisplayWidth, requireSpec, spriteFrom } from "../textures";
import type { Toggles } from "../toggles";

interface Sheep {
  sprite: Sprite;
  x: number;
  y: number;
  phase: number;
  drift: number;
  base: number;
  sign: number;
}

const EINK_GAIN = 1.45;

/** Faint, uncounted sheep along the open hill. */
export class BacklogLayer {
  readonly view = new Container();
  private readonly sheep: Sheep[] = [];
  private readonly alpha: number;

  constructor(data: SceneData, textures: Map<string, Texture>) {
    const hill = data.map.openHill;
    this.alpha = hill.alpha;
    const specA = requireSpec(data.sprites, "sheep-1.png");
    const specB = requireSpec(data.sprites, "sheep-2.png");
    const total = ridgeCount(data.state);
    const rng = mulberry32(hashString(`backlog-${total}`));
    const points = placeSheep(total, hill.polygon, hill.suggestedSheep, rng);
    const width = fieldDisplayWidth(specA, hill.scale / specA.baseScale);
    points.forEach((point, index) => {
      const spec = index % 2 === 0 ? specA : specB;
      const sprite = spriteFrom(textures, spec, width);
      const sign = rng() > 0.5 ? -1 : 1;
      const base = Math.abs(sprite.scale.x);
      sprite.scale.set(sign * base, base);
      sprite.position.set(point[0], point[1]);
      sprite.alpha = hill.alpha;
      sprite.eventMode = "none";
      this.view.addChild(sprite);
      this.sheep.push({
        sprite,
        x: point[0],
        y: point[1],
        phase: index * 0.7 + rng() * 2,
        drift: 1.4 + rng() * 1.6,
        base,
        sign,
      });
    });
  }

  update(_dt: number, time: number): void {
    for (const sheep of this.sheep) {
      sheep.sprite.position.set(
        sheep.x + Math.sin(time * 0.18 + sheep.phase) * sheep.drift,
        sheep.y + Math.cos(time * 0.14 + sheep.phase) * (sheep.drift * 0.35),
      );
    }
  }

  /**
   * At e-ink size the faint sheep dither into speckle, so for that capture they
   * are drawn larger and fully opaque.
   */
  setEink(on: boolean): void {
    for (const sheep of this.sheep) {
      const scale = on ? sheep.base * EINK_GAIN : sheep.base;
      sheep.sprite.scale.set(sheep.sign * scale, scale);
      sheep.sprite.alpha = on ? 1 : this.alpha;
      sheep.sprite.tint = on ? 0xfff6e8 : 0xffffff;
    }
  }

  apply(toggles: Toggles): void {
    this.view.visible = toggles.backlog;
  }
}

function placeSheep(
  count: number,
  polygon: SceneData["map"]["openHill"]["polygon"],
  suggested: SceneData["map"]["openHill"]["suggestedSheep"],
  rng: () => number,
): Array<[number, number]> {
  const placed: Array<[number, number]> = [];
  for (const point of suggested) {
    if (placed.length >= count) break;
    placed.push([point[0], point[1]]);
  }
  const xs = polygon.map((point) => point[0]);
  const ys = polygon.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const gap = 22;
  for (let attempt = 0; attempt < count * 90 && placed.length < count; attempt++) {
    const x = minX + rng() * (maxX - minX);
    const y = minY + rng() * (maxY - minY);
    if (!pointInPolygon(x, y, polygon)) continue;
    if (x < 16 || y < 16) continue;
    if (placed.some((point) => Math.hypot(point[0] - x, point[1] - y) < gap)) continue;
    placed.push([x, y]);
  }
  return placed;
}
