import type { FieldDef, Point } from "../data/types";
import { pointInPolygon } from "./geometry";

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
  const reach = 54 * field.scale;
  const farmer = firstInside(field, [
    [flock[0] + reach, flock[1] + 8 * field.scale],
    [flock[0] - reach, flock[1] + 8 * field.scale],
    [field.pen.c[0] + reach, field.pen.c[1] + 10],
    field.centre,
  ]);
  const dog = firstInside(field, [
    [farmer[0] + 36 * field.scale, farmer[1] + 4],
    [farmer[0] - 36 * field.scale, farmer[1] + 4],
    [flock[0] - 28 * field.scale, flock[1] + 10],
    field.centre,
  ]);
  return { farmer, dog };
}

function firstInside(field: FieldDef, points: readonly Point[]): Point {
  for (const point of points) {
    if (!pointInPolygon(point[0], point[1], field.polygon)) continue;
    if (Math.hypot(point[0] - field.pen.c[0], point[1] - field.pen.c[1]) < field.pen.rx + 10) {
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
