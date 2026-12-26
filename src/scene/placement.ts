import type { FieldDef, PenSpot, Point } from "../data/types";
import { insetInside, pointInPolygon } from "./geometry";

/** Stone pens sit quieter than the old full-size stamp. */
export const PEN_QUIET = 0.58;

export function flockCentre(
  slots: readonly { x: number; y: number }[],
  count: number,
): Point {
  const n = Math.max(1, Math.min(count, slots.length));
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    x += slots[i].x;
    y += slots[i].y;
  }
  return [x / n, y / n];
}

/** Farmer and one collie, standing with the flock on open ground. */
export function placeCrew(
  field: FieldDef,
  sheep: readonly Point[],
): { farmer: Point; dog: Point } {
  const flock = sheep.length > 0 ? centroid(sheep) : field.centre;
  const [, y0, , y1] = field.bounds;
  const lower: Point = [
    field.centre[0],
    y0 + (y1 - y0) * 0.68,
  ];
  const reach = 54 * field.scale;
  const awayFromSign = field.sign[0] < field.centre[0] ? 1 : -1;
  const farmer = firstInside(field, [
    [lower[0] + awayFromSign * reach, lower[1]],
    [flock[0] + awayFromSign * reach, Math.max(flock[1], lower[1])],
    [lower[0] + awayFromSign * reach * 0.55, lower[1] - 8 * field.scale],
    [field.pen.c[0] + awayFromSign * reach, field.pen.c[1] + 10],
    lower,
    field.centre,
  ], 18 * field.scale);
  const dogGap = 78 * field.scale;
  const dog = firstInside(field, [
    [farmer[0] + awayFromSign * dogGap, farmer[1] + 6],
    [farmer[0] - awayFromSign * dogGap, farmer[1] + 6],
    [farmer[0] + awayFromSign * dogGap, farmer[1] - 4],
    [farmer[0] + dogGap, farmer[1] + 8],
    [farmer[0] - dogGap, farmer[1] + 8],
    [farmer[0], farmer[1] + 28 * field.scale],
  ], 14 * field.scale);
  if (Math.hypot(dog[0] - farmer[0], dog[1] - farmer[1]) < 56 * field.scale) {
    return { farmer, dog: [farmer[0] + awayFromSign * dogGap, farmer[1] + 8] };
  }
  return { farmer, dog };
}

/**
 * Shrinks the pen and tucks it into a quiet lower corner of the pasture,
 * falling back to the traced spot when a corner cannot hold it.
 */
export function tuckPen(
  polygon: readonly Point[],
  bounds: readonly [number, number, number, number],
  preferred: Point,
  scale: number,
  world: readonly [number, number],
  floor = world[1] - 18,
): PenSpot {
  const probe = penFrom(preferred, scale);
  const [x0, y0, x1, y1] = bounds;
  const insetX = probe.rx + 28 * scale;
  const insetY = probe.ry + 16 * scale;
  const lower = Math.min(floor - insetY, y0 + (y1 - y0) * 0.7);
  const candidates: Point[] = [
    [x0 + insetX, Math.min(y1, floor) - insetY],
    [x1 - insetX, Math.min(y1, floor) - insetY],
    [x0 + insetX, lower],
    [x1 - insetX, lower],
    [preferred[0], Math.min(Math.min(y1, floor) - insetY, Math.max(preferred[1], lower))],
    preferred,
    centroid(polygon),
  ];
  let best: Point | null = null;
  let bestScore = -Infinity;
  for (const point of candidates) {
    if (!penFits(point, probe, polygon, world, scale, floor)) continue;
    const edge = Math.min(point[0], world[0] - point[0]);
    const score = point[1] * 1.4 + edge * 0.35 - Math.abs(point[0] - (x0 + x1) / 2) * 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = point;
    }
  }
  return penFrom(best ?? preferred, scale);
}

/** A modest gatepost spot, clear of the pen, flock, and field edges. */
export function quietSign(
  polygon: readonly Point[],
  bounds: readonly [number, number, number, number],
  pen: PenSpot,
  preferred: Point | null,
  scale: number,
  world: readonly [number, number],
): Point {
  const inset = 36 * scale;
  if (
    preferred &&
    signFits(preferred, polygon, pen, inset, world, scale)
  ) {
    return preferred;
  }
  const [x0, y0, x1, y1] = bounds;
  const away = pen.c[0] < (x0 + x1) / 2 ? 1 : -1;
  const candidates: Point[] = [
    [x0 + (x1 - x0) * (away > 0 ? 0.82 : 0.18), y0 + (y1 - y0) * 0.58],
    [pen.c[0] + away * (pen.rx + 110 * scale), pen.c[1] - 18 * scale],
    [x0 + (x1 - x0) * (away > 0 ? 0.74 : 0.26), y0 + (y1 - y0) * 0.5],
    [x0 + (x1 - x0) * 0.5, y0 + (y1 - y0) * 0.42],
    centroid(polygon),
  ];
  for (const point of candidates) {
    if (signFits(point, polygon, pen, inset, world, scale)) return point;
  }
  return preferred && pointInPolygon(preferred[0], preferred[1], polygon)
    ? preferred
    : centroid(polygon);
}

export function penFrom(at: Point, fieldScale: number): PenSpot {
  const width = 390 * 0.52 * fieldScale * 1.25 * PEN_QUIET;
  const height = 210 * 0.52 * fieldScale * 1.25 * PEN_QUIET;
  return {
    c: at,
    gate: [at[0], at[1] + height * 0.04],
    rx: width * 0.34,
    ry: height * 0.22,
  };
}

function penFits(
  at: Point,
  pen: PenSpot,
  polygon: readonly Point[],
  world: readonly [number, number],
  scale: number,
  floor: number,
): boolean {
  const halfW = 390 * 0.52 * scale * 1.25 * PEN_QUIET * 0.52;
  if (!onCanvas(at, halfW + 10, world)) return false;
  if (at[1] > floor) return false;
  const samples: Point[] = [
    at,
    [at[0] + pen.rx, at[1]],
    [at[0] - pen.rx, at[1]],
    [at[0], at[1] + pen.ry],
    [at[0], at[1] - pen.ry],
    [at[0] + pen.rx * 0.7, at[1] + pen.ry * 0.7],
    [at[0] - pen.rx * 0.7, at[1] + pen.ry * 0.7],
  ];
  return samples.every(([x, y]) => pointInPolygon(x, y, polygon));
}

function signFits(
  at: Point,
  polygon: readonly Point[],
  pen: PenSpot,
  inset: number,
  world: readonly [number, number],
  scale: number,
): boolean {
  if (!onCanvas(at, 22 * scale, world)) return false;
  if (!insetInside(at[0], at[1], inset * 0.45, polygon)) return false;
  return Math.hypot(at[0] - pen.c[0], at[1] - pen.c[1]) > pen.rx + 88 * scale;
}

function onCanvas(at: Point, margin: number, world: readonly [number, number]): boolean {
  return at[0] >= margin && at[0] <= world[0] - margin && at[1] >= margin && at[1] <= world[1] - margin;
}

function firstInside(field: FieldDef, points: readonly Point[], inset: number): Point {
  for (const point of points) {
    if (!insetInside(point[0], point[1], inset, field.polygon)) continue;
    if (Math.hypot(point[0] - field.pen.c[0], point[1] - field.pen.c[1]) < field.pen.rx + 10) {
      continue;
    }
    if (Math.hypot(point[0] - field.sign[0], point[1] - field.sign[1]) < 46 * field.scale) {
      continue;
    }
    return point;
  }
  return field.centre;
}

function centroid(points: readonly Point[]): Point {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point[0];
    y += point[1];
  }
  return [x / points.length, y / points.length];
}
