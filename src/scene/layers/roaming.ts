import { Container, Sprite, type Texture } from "pixi.js";
import type { FieldDef, Point, SceneData } from "../../data/types";
import {
  bodyInside,
  degToRad,
  hashString,
  lerpAngle,
  mulberry32,
  type Obstacle,
} from "../geometry";
import { landmarkOf } from "../landmarks";
import { placeCrew } from "../placement";
import { fieldDisplayWidth, requireSpec, spriteFrom } from "../textures";
import type { Toggles } from "../toggles";

const MAX_ACTIVE = 3;
const LOOK = 22;

interface Sheep {
  sprite: Sprite;
  field: FieldDef;
  obstacles: Obstacle[];
  x: number;
  y: number;
  heading: number;
  target: number;
  speed: number;
  turn: number;
  untilTurn: number;
  graze: number;
  faceLeft: boolean;
  headOnLeft: boolean;
  base: number;
  phase: number;
  rng: () => number;
  body: number;
  world: readonly [number, number];
}

/** Active bets: a few sheep grazing inside each field, never through the walls. */
export class RoamingLayer {
  private readonly sheep: Sheep[] = [];

  constructor(
    data: SceneData,
    props: Container,
    textures: Map<string, Texture>,
  ) {
    const sheepA = requireSpec(data.sprites, "sheep-1.png");
    const sheepB = requireSpec(data.sprites, "sheep-2.png");

    const world = data.map.world;
    for (const field of data.map.fields) {
      const state = data.state.fields[field.id];
      const blocked = state?.status.includes("mud") ? 1 : 0;
      const count = Math.min(
        Math.max(0, (state?.active ?? 0) - blocked),
        MAX_ACTIVE,
        field.roamSlots.length,
      );
      const obstacles = obstaclesFor(field, data);
      const width = fieldDisplayWidth(sheepA, field.scale);
      for (let i = 0; i < count; i++) {
        const slot = clearSlot(field, field.roamSlots[i], obstacles, world);
        const spec = i % 2 === 0 ? sheepA : sheepB;
        const sprite = spriteFrom(textures, spec, width);
        const rng = mulberry32(hashString(`roam-${field.id}-${i}`));
        const heading = degToRad(slot.heading);
        const base = Math.abs(sprite.scale.x);
        const sheep: Sheep = {
          sprite,
          field,
          obstacles,
          x: slot.x,
          y: slot.y,
          heading,
          target: heading,
          speed: (11 + rng() * 5) * field.scale,
          turn: (rng() - 0.5) * 0.45,
          untilTurn: 1.2 + rng() * 2,
          graze: rng() < 0.35 ? rng() * 1.2 : 0,
          faceLeft: Math.cos(heading) < 0,
          headOnLeft: spec.file === "sheep-2.png",
          base,
          phase: rng() * Math.PI * 2,
          rng,
          body: 26 * field.scale,
          world,
        };
        sprite.position.set(sheep.x, sheep.y);
        sprite.zIndex = sheep.y;
        props.addChild(sprite);
        this.sheep.push(sheep);
        this.draw(sheep, 0);
      }
    }
  }

  update(dt: number, time: number): void {
    if (dt > 0) {
      for (const sheep of this.sheep) this.step(sheep, dt);
      this.separate(dt);
    }
    for (const sheep of this.sheep) this.draw(sheep, time);
  }

  apply(_toggles: Toggles): void {}

  private step(sheep: Sheep, dt: number): void {
    sheep.untilTurn -= dt;
    if (sheep.untilTurn <= 0) {
      sheep.turn = (sheep.rng() - 0.5) * 0.55;
      sheep.untilTurn = 1.4 + sheep.rng() * 2.8;
      if (sheep.rng() < 0.4) sheep.graze = 0.9 + sheep.rng() * 1.3;
    }
    sheep.target += sheep.turn * dt;

    if (sheep.graze > 0) {
      sheep.graze -= dt;
    } else if (!this.aheadClear(sheep, sheep.target)) {
      const flipped = this.findHeading(sheep);
      if (flipped !== null) sheep.target = flipped;
    }

    sheep.heading = lerpAngle(sheep.heading, sheep.target, Math.min(1, dt * 1.6));

    if (sheep.graze > 0) return;
    const nx = sheep.x + Math.cos(sheep.heading) * sheep.speed * dt;
    const ny = sheep.y + Math.sin(sheep.heading) * sheep.speed * dt * 0.42;
    if (this.canStand(sheep, nx, ny, sheep.body)) {
      sheep.x = nx;
      sheep.y = ny;
    } else {
      sheep.target += Math.PI * 0.85;
    }
  }

  private aheadClear(sheep: Sheep, heading: number): boolean {
    const x = sheep.x + Math.cos(heading) * LOOK * sheep.field.scale;
    const y = sheep.y + Math.sin(heading) * LOOK * sheep.field.scale * 0.42;
    return this.canStand(sheep, x, y, sheep.body * 0.65);
  }

  private canStand(sheep: Sheep, x: number, y: number, radius: number): boolean {
    const halfW = 50 * sheep.field.scale;
    if (x - halfW < 8 || x + halfW > sheep.world[0] - 8) return false;
    if (y < 16 || y > sheep.world[1] - 10) return false;
    return bodyInside(x, y, radius, sheep.field.polygon, sheep.obstacles);
  }

  private findHeading(sheep: Sheep): number | null {
    let best: number | null = null;
    let bestTurn = Infinity;
    for (let i = 1; i <= 8; i++) {
      for (const sign of [1, -1]) {
        const heading = sheep.heading + sign * i * 0.45;
        if (!this.aheadClear(sheep, heading)) continue;
        const turn = Math.abs(Math.atan2(Math.sin(heading - sheep.heading), Math.cos(heading - sheep.heading)));
        if (turn < bestTurn) {
          bestTurn = turn;
          best = heading;
        }
      }
    }
    return best;
  }

  private separate(dt: number): void {
    for (let i = 0; i < this.sheep.length; i++) {
      for (let j = i + 1; j < this.sheep.length; j++) {
        const a = this.sheep[i];
        const b = this.sheep[j];
        if (a.field.id !== b.field.id) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.hypot(dx, dy);
        const gap = 28 * a.field.scale;
        if (dist >= gap || dist < 0.001) continue;
        const push = ((gap - dist) / gap) * 18 * dt;
        const ux = dx / dist;
        const uy = dy / dist;
        const ax = a.x + ux * push;
        const ay = a.y + uy * push;
        const bx = b.x - ux * push;
        const by = b.y - uy * push;
        if (this.canStand(a, ax, ay, a.body * 0.5)) {
          a.x = ax;
          a.y = ay;
        }
        if (this.canStand(b, bx, by, b.body * 0.5)) {
          b.x = bx;
          b.y = by;
        }
      }
    }
  }

  private draw(sheep: Sheep, time: number): void {
    const cos = Math.cos(sheep.heading);
    if (cos > 0.22) sheep.faceLeft = false;
    else if (cos < -0.22) sheep.faceLeft = true;
    const breathe = 1 + Math.sin(time * 1.8 + sheep.phase) * 0.015;
    const positive = sheep.headOnLeft ? sheep.faceLeft : !sheep.faceLeft;
    const magnitude = sheep.base * breathe;
    sheep.sprite.scale.set(positive ? magnitude : -magnitude, magnitude);
    sheep.sprite.position.set(
      sheep.x,
      sheep.y + Math.sin(time * 1.5 + sheep.phase) * 0.8,
    );
    sheep.sprite.zIndex = sheep.y;
  }
}

function clearSlot(
  field: FieldDef,
  slot: { x: number; y: number; heading: number },
  obstacles: Obstacle[],
  world: readonly [number, number],
): { x: number; y: number; heading: number } {
  const body = 26 * field.scale;
  const halfW = 50 * field.scale;
  const fits = (x: number, y: number): boolean =>
    x - halfW >= 8 &&
    x + halfW <= world[0] - 8 &&
    y >= 16 &&
    y <= world[1] - 10 &&
    bodyInside(x, y, body, field.polygon, obstacles);
  if (fits(slot.x, slot.y)) return slot;
  for (let step = 1; step <= 8; step++) {
    for (const [dx, dy] of [
      [18, 0],
      [-18, 0],
      [0, 12],
      [0, -12],
      [14, 10],
      [-14, 10],
    ] as const) {
      const x = slot.x + dx * step * field.scale;
      const y = slot.y + dy * step * field.scale;
      if (fits(x, y)) return { ...slot, x, y };
    }
  }
  return slot;
}

function obstaclesFor(field: FieldDef, data: SceneData): Obstacle[] {
  const obstacles: Obstacle[] = [
    {
      kind: "ellipse",
      c: field.pen.c,
      rx: field.pen.rx + 8,
      ry: field.pen.ry + 8,
    },
  ];
  const landmark = landmarkOf(field, data);
  if (landmark) obstacles.push(landmark.block);
  obstacles.push({ kind: "circle", c: field.sign, r: 28 * field.scale });
  const status = data.state.fields[field.id]?.status ?? [];
  if (status.includes("mud")) {
    obstacles.push({ kind: "circle", c: field.mud, r: 28 * field.scale });
  }
  if (status.includes("fox")) {
    obstacles.push({ kind: "circle", c: field.fox, r: 22 * field.scale });
  }
  // Close-up always brings the shepherd in, so keep a standing place clear.
  const occupied = field.roamSlots
    .slice(0, Math.min(activeCount(field, data), MAX_ACTIVE))
    .map((slot) => [slot.x, slot.y] as Point);
  const crew = placeCrew(field, occupied);
  obstacles.push({ kind: "circle", c: crew.farmer, r: 46 * field.scale });
  obstacles.push({ kind: "circle", c: crew.dog, r: 38 * field.scale });
  return obstacles;
}

function activeCount(field: FieldDef, data: SceneData): number {
  return data.state.fields[field.id]?.active ?? 0;
}
