import type { Point } from "../data/types";

export function pointInPolygon(
  x: number,
  y: number,
  polygon: readonly Point[],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const crosses = yi > y !== yj > y;
    if (crosses && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function inEllipse(
  x: number,
  y: number,
  c: Point,
  rx: number,
  ry: number,
): boolean {
  const dx = (x - c[0]) / rx;
  const dy = (y - c[1]) / ry;
  return dx * dx + dy * dy <= 1;
}

export function inRect(
  x: number,
  y: number,
  rect: readonly [number, number, number, number],
  pad = 0,
): boolean {
  return (
    x >= rect[0] - pad &&
    x <= rect[2] + pad &&
    y >= rect[1] - pad &&
    y <= rect[3] + pad
  );
}

export type Obstacle =
  | { kind: "ellipse"; c: Point; rx: number; ry: number }
  | { kind: "circle"; c: Point; r: number }
  | { kind: "rect"; rect: readonly [number, number, number, number]; pad: number };

export function hitsObstacle(x: number, y: number, obstacle: Obstacle): boolean {
  if (obstacle.kind === "ellipse") {
    return inEllipse(x, y, obstacle.c, obstacle.rx, obstacle.ry);
  }
  if (obstacle.kind === "circle") {
    const dx = x - obstacle.c[0];
    const dy = y - obstacle.c[1];
    return dx * dx + dy * dy <= obstacle.r * obstacle.r;
  }
  return inRect(x, y, obstacle.rect, obstacle.pad);
}

/** True when a point and a ring around it stay inside the polygon. */
export function insetInside(
  x: number,
  y: number,
  inset: number,
  polygon: readonly Point[],
): boolean {
  if (!pointInPolygon(x, y, polygon)) return false;
  if (inset <= 0) return true;
  const samples: readonly Point[] = [
    [x + inset, y],
    [x - inset, y],
    [x, y + inset * 0.72],
    [x, y - inset * 0.72],
    [x + inset * 0.7, y + inset * 0.5],
    [x - inset * 0.7, y + inset * 0.5],
    [x + inset * 0.7, y - inset * 0.5],
    [x - inset * 0.7, y - inset * 0.5],
  ];
  return samples.every(([px, py]) => pointInPolygon(px, py, polygon));
}

/** True when the body centre and a small cross around it stay inside the field. */
export function bodyInside(
  x: number,
  y: number,
  radius: number,
  polygon: readonly Point[],
  obstacles: readonly Obstacle[],
): boolean {
  const samples: readonly Point[] = [
    [x, y],
    [x + radius, y],
    [x - radius, y],
    [x, y + radius * 0.72],
    [x, y - radius * 0.72],
  ];
  for (const [px, py] of samples) {
    if (!pointInPolygon(px, py, polygon)) return false;
    for (const obstacle of obstacles) {
      if (hitsObstacle(px, py, obstacle)) return false;
    }
  }
  return true;
}

export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function lerpAngle(from: number, to: number, t: number): number {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + diff * t;
}

export function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function polygonArea(polygon: readonly Point[]): number {
  let sum = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    sum += polygon[j][0] * polygon[i][1] - polygon[i][0] * polygon[j][1];
  }
  return Math.abs(sum) / 2;
}
