import { Container, Graphics } from "pixi.js";
import type { SceneData } from "../../data/types";
import type { Toggles } from "../toggles";
import {
  hashString,
  inRect,
  mulberry32,
  pointInPolygon,
} from "../geometry";

interface Dot {
  view: Graphics;
  x: number;
  y: number;
  phase: number;
  drift: number;
}

/** Faint, uncounted sheep along the open hill. */
export class BacklogLayer {
  readonly view = new Container();
  private readonly dots: Dot[] = [];

  constructor(data: SceneData) {
    const hill = data.map.openHill;
    const rng = mulberry32(hashString(`backlog-${data.state.backlog}`));
    const points = placeDots(data.state.backlog, hill.polygon, hill.excludeRects, rng);
    points.forEach((point, index) => {
      const dot = new Graphics();
      const faceLeft = rng() > 0.5;
      const scale = 0.85 + rng() * 0.35;
      drawSheepDot(dot, faceLeft);
      dot.position.set(point[0], point[1]);
      dot.rotation = (rng() - 0.5) * 0.8;
      dot.scale.set(scale);
      dot.alpha = 0.78;
      dot.eventMode = "none";
      this.view.addChild(dot);
      this.dots.push({
        view: dot,
        x: point[0],
        y: point[1],
        phase: index * 0.7 + rng() * 2,
        drift: 2 + rng() * 2,
      });
    });
  }

  update(_dt: number, time: number): void {
    for (const dot of this.dots) {
      dot.view.position.set(
        dot.x + Math.sin(time * 0.18 + dot.phase) * dot.drift,
        dot.y + Math.cos(time * 0.14 + dot.phase) * (dot.drift * 0.45),
      );
    }
  }

  apply(toggles: Toggles): void {
    this.view.visible = toggles.backlog;
  }
}

function drawSheepDot(g: Graphics, faceLeft: boolean): void {
  const head = faceLeft ? -5.2 : 5.2;
  g.ellipse(0, 1.4, 8.2, 5.1);
  g.fill({ color: 0x5c6840, alpha: 0.35 });
  g.ellipse(0, 0, 6.4, 4.1);
  g.fill({ color: 0xf6f1e6 });
  g.ellipse(head, 0.2, 2.15, 1.75);
  g.fill({ color: 0x2e2b28 });
}

function placeDots(
  count: number,
  polygon: SceneData["map"]["openHill"]["polygon"],
  excludeRects: SceneData["map"]["openHill"]["excludeRects"],
  rng: () => number,
): Array<[number, number]> {
  const placed: Array<[number, number]> = [];
  const gap = 62;
  for (let attempt = 0; attempt < count * 80 && placed.length < count; attempt++) {
    const x = 24 + rng() * 1552;
    const y = 36 + rng() * 128;
    if (!pointInPolygon(x, y, polygon)) continue;
    if (excludeRects.some((rect) => inRect(x, y, rect, 10))) continue;
    if (placed.some((point) => Math.hypot(point[0] - x, point[1] - y) < gap)) {
      continue;
    }
    placed.push([x, y]);
  }
  return placed;
}
