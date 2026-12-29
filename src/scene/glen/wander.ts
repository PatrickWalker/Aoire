import type { Point } from "../../data/types";
import { pointInPolygon } from "../geometry";
import { hash } from "./slots";

export type Mode = "idle" | "graze" | "walk";

export interface Walker {
  x: number;
  y: number;
  /** -1 faces left (the art's own way), 1 faces right. */
  dir: 1 | -1;
  mode: Mode;
  /** Seconds left in this mode, or while walking, until the target is reached. */
  wait: number;
  target: Point | null;
}

/** A point of the polygon, picked by the sheep's id so a reload puts it back. */
export function startPoint(seed: string, polygon: readonly Point[], fallback: Point): Point {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let i = 0; i < 24; i++) {
    const x = x0 + hash(`${seed}x${i}`) * (x1 - x0);
    const y = y0 + hash(`${seed}y${i}`) * (y1 - y0);
    if (pointInPolygon(x, y, polygon)) return [x, y];
  }
  return fallback;
}

export function newWalker(seed: string, polygon: readonly Point[], anchor: Point): Walker {
  const [x, y] = startPoint(seed, polygon, anchor);
  const mode: Mode = hash(`${seed}m`) < 0.5 ? "graze" : "idle";
  return { x, y, dir: hash(`${seed}d`) < 0.5 ? 1 : -1, mode, wait: 2 + hash(`${seed}w`) * 6, target: null };
}

/**
 * One calm step. A sheep stands or grazes for a while, then ambles to a
 * nearby point inside its field and stops again. `busy` runs from 0 (a few
 * sheep out) to 1 (a lot), and only shortens the pauses and quickens the walk.
 * Reduced motion leaves the sheep where they are.
 */
export function stepWalker(
  walker: Walker,
  dt: number,
  polygon: readonly Point[],
  scale: number,
  busy: number,
  still: boolean,
): void {
  if (still) return;
  if (walker.mode === "walk" && walker.target) {
    const speed = (10 + 16 * busy) * scale;
    const dx = walker.target[0] - walker.x;
    const dy = walker.target[1] - walker.y;
    const dist = Math.hypot(dx, dy);
    const stepLen = speed * dt;
    if (dist <= stepLen) {
      walker.x = walker.target[0];
      walker.y = walker.target[1];
      walker.target = null;
      walker.mode = Math.random() < 0.6 ? "graze" : "idle";
      walker.wait = (4 - 2.5 * busy) * (1 + Math.random() * 2);
    } else {
      walker.x += (dx / dist) * stepLen;
      walker.y += (dy / dist) * stepLen;
      if (Math.abs(dx) > 1) walker.dir = dx > 0 ? 1 : -1;
    }
    return;
  }
  walker.wait -= dt;
  if (walker.wait > 0) return;
  // Mostly stay put and swap between standing and grazing; sometimes wander.
  if (Math.random() < 0.35 + 0.3 * busy) {
    const reach = 90 * scale + 60;
    for (let i = 0; i < 12; i++) {
      const x = walker.x + (Math.random() * 2 - 1) * reach;
      const y = walker.y + (Math.random() * 2 - 1) * reach * 0.35;
      if (pointInPolygon(x, y, polygon)) {
        walker.target = [x, y];
        walker.mode = "walk";
        return;
      }
    }
  }
  walker.mode = walker.mode === "graze" ? "idle" : "graze";
  walker.wait = (4 - 2.5 * busy) * (1 + Math.random() * 2);
}
