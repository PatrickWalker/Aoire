import type { FieldDef, Point } from "../data/types";
import { hitsObstacle, inEllipse, pointInPolygon, type Obstacle } from "./geometry";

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

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function clearOf(point: Point, others: readonly Point[], minimum: number): boolean {
  return others.every((other) => distance(point, other) >= minimum);
}

/** The landmark footprint, widened so nobody stands against it. */
function crowds(point: Point, block: Obstacle | undefined): boolean {
  if (!block || block.kind !== "ellipse") return false;
  return hitsObstacle(point[0], point[1], { ...block, rx: block.rx + 22, ry: block.ry + 22 });
}

function candidates(field: FieldDef, block?: Obstacle): Point[] {
  const [cx, cy] = field.centre;
  const points: Point[] = [];
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    for (const radius of [48, 78, 108, 136]) {
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius * 0.8;
      if (!pointInPolygon(x, y, field.polygon)) continue;
      if (inEllipse(x, y, field.pen.c, field.pen.rx + 18, field.pen.ry + 18)) continue;
      if (crowds([x, y], block)) continue;
      points.push([x, y]);
    }
  }
  return points;
}

/** A point on the far side of the pen from the flock, where the work can stand. */
function openGround(field: FieldDef, sheep: readonly Point[]): Point {
  const anchor = sheep.length > 0 ? centroid(sheep) : field.centre;
  const pen = field.pen.c;
  const dx = pen[0] - anchor[0];
  const dy = pen[1] - anchor[1];
  const length = Math.hypot(dx, dy) || 1;
  const reach = field.pen.rx + 78;
  return [pen[0] + (dx / length) * reach, pen[1] + (dy / length) * reach];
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

/** Farmer and two dogs, on the open side of the pen, clear of the sheep. */
export function placeCrew(
  field: FieldDef,
  sheep: readonly Point[],
  block?: Obstacle,
): { farmer: Point; dogs: Point[] } {
  const spots = candidates(field, block);
  const flock = sheep.length > 0 ? centroid(sheep) : field.centre;
  const open = openGround(field, sheep);
  const farmer =
    spots
      .filter((point) => clearOf(point, sheep, 74))
      .sort((a, b) => distance(a, open) - distance(b, open))[0] ??
    spots[0] ??
    field.centre;

  const dogs: Point[] = [];
  const dogSpots = spots
    .filter((point) => clearOf(point, [...sheep, farmer], 64))
    .filter((point) => distance(point, flock) + 8 >= distance(farmer, flock))
    .sort((a, b) => distance(a, farmer) - distance(b, farmer));
  for (const point of dogSpots) {
    if (dogs.some((dog) => distance(dog, point) < 62)) continue;
    dogs.push(point);
    if (dogs.length === 2) break;
  }

  for (let i = 0; dogs.length < 2 && i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + 0.5;
    const point: Point = [
      farmer[0] + Math.cos(angle) * 72,
      farmer[1] + Math.sin(angle) * 54,
    ];
    if (!pointInPolygon(point[0], point[1], field.polygon)) continue;
    if (inEllipse(point[0], point[1], field.pen.c, field.pen.rx + 14, field.pen.ry + 14)) {
      continue;
    }
    if (!clearOf(point, [...sheep, farmer, ...dogs], 60)) continue;
    if (crowds(point, block)) continue;
    dogs.push(point);
  }

  return { farmer, dogs };
}
