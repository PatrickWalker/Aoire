import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { FieldDef, FieldState, Point, SceneData } from "../../data/types";
import { hashString, inEllipse, inRect, mulberry32, pointInPolygon } from "../geometry";
import {
  OVERGROWN_AT,
  SLIP_AT,
  visibleUntended,
  type GrowthPreview,
} from "../pasture";
import { landmarkOf } from "../landmarks";
import { placeCrew } from "../placement";
import { requireSpec, spriteFrom } from "../textures";
import type { Toggles } from "../toggles";

/** Multiply wash. Olive, so the meadow dulls without turning into mud. */
const DULL_FELT = 0x7d8454;

/** Quiets the thistle purple on wall tufts so they read as longer grass. */
const TUFT_TINT = 0xc6d492;

/** Darkens overgrown plants on e-ink, where they sink into the meadow dither. */
const EINK_SHADE = 0x909090;

interface Plant {
  sprite: Sprite;
  appear: number;
  full: number;
  base: number;
  sign: number;
  gain: number;
  tint: number;
  homeY: number;
  phase: number;
}

interface Plot {
  state: FieldState;
  tint: Graphics;
  plants: Plant[];
  level: number;
}

interface Spot {
  x: number;
  y: number;
  rotation: number;
  flip: boolean;
}

const KEPT_FIELD: FieldState = {
  active: 0,
  penned: 0,
  status: [],
  untended: 0,
};

/**
 * Untended pasture. A kept field stays the painted meadow. As the level
 * rises, the grass dulls and longer tufts creep in along the walls, then
 * bracken and gorse push inward. The centre, the pen, and the sheep stay open.
 */
export class GrowthLayer {
  private readonly plots: Plot[] = [];

  constructor(
    data: SceneData,
    props: Container,
    textures: Map<string, Texture>,
  ) {
    const grass = requireSpec(data.sprites, "overgrowth.png");
    const bramble = requireSpec(data.sprites, "overgrowth-2.png");

    for (const field of data.map.fields) {
      const state = data.state.fields[field.id] ?? KEPT_FIELD;
      const rng = mulberry32(hashString(`pasture-${field.id}`));
      const avoid = occupied(field, data);
      const taken: Point[] = [];
      const cottage = data.map.cottage.bbox;

      const tint = new Graphics();
      tint.poly(field.polygon.flat());
      tint.fill({ color: DULL_FELT });
      tint.blendMode = "multiply";
      tint.zIndex = -40;
      tint.alpha = 0;
      tint.visible = false;
      tint.eventMode = "none";
      props.addChild(tint);

      const plants: Plant[] = [];
      const tufts = placeOnWalls(
        field,
        4,
        () => 22 + rng() * 8,
        0.5,
        rng,
        avoid,
        34,
        56,
        taken,
        72,
        cottage,
      );
      tufts.forEach((spot, index) => {
        const width = 46 + index * 5;
        const when = band(index, tufts.length, SLIP_AT, 0.22, 0.1);
        plants.push(plantFrom(props, textures, grass.file, data, spot, width, when, rng, TUFT_TINT));
      });

      const thicketPeers: Point[] = [];
      const thicket = placeOnWalls(
        field,
        2,
        (index) => 68 + index * 10,
        0.28,
        rng,
        [...avoid, ...tufts.map((spot) => [spot.x, spot.y] as Point)],
        50,
        48,
        thicketPeers,
        130,
        cottage,
      );
      thicket.forEach((spot, index) => {
        const width = index === 0 ? 128 : 108;
        const file = index === 0 ? bramble.file : grass.file;
        plants.push(
          plantFrom(
            props,
            textures,
            file,
            data,
            spot,
            width,
            band(index, thicket.length, OVERGROWN_AT - 0.02, 0.16, 0.12),
            rng,
            null,
          ),
        );
      });

      const plot: Plot = { state, tint, plants, level: 0 };
      this.paint(plot, visibleUntended(state, "written"));
      this.plots.push(plot);
    }
  }

  show(preview: GrowthPreview): void {
    for (const plot of this.plots) {
      this.paint(plot, visibleUntended(plot.state, preview));
    }
  }

  /**
   * For the e-ink capture, overgrown fields drop the olive wash and shade their
   * plants, so the brambles stand out against a brighter meadow.
   */
  setEink(on: boolean): void {
    for (const plot of this.plots) {
      if (plot.level < OVERGROWN_AT) continue;
      plot.tint.visible = !on;
      for (const plant of plot.plants) {
        plant.sprite.tint = on ? EINK_SHADE : plant.tint;
      }
    }
  }

  update(_dt: number, time: number): void {
    for (const plot of this.plots) {
      for (const plant of plot.plants) {
        if (!plant.sprite.visible) continue;
        const breathe = 1 + Math.sin(time * 0.7 + plant.phase) * 0.012;
        const scale = plant.base * plant.gain * breathe;
        plant.sprite.scale.set(plant.sign * scale, scale);
        plant.sprite.y = plant.homeY + Math.sin(time * 0.42 + plant.phase) * 0.8;
        plant.sprite.zIndex = plant.homeY;
      }
    }
  }

  apply(_toggles: Toggles): void {
    // The growth control previews a stage. It is not a layer switch.
  }

  private paint(plot: Plot, level: number): void {
    plot.level = level;
    const dull = meadowDullness(level);
    plot.tint.alpha = dull;
    plot.tint.visible = dull > 0.01;
    for (const plant of plot.plants) {
      const presence = smoothstep(plant.appear, plant.full, level);
      plant.sprite.visible = presence > 0.05;
      plant.sprite.alpha = presence;
      plant.gain = 0.8 + 0.2 * presence;
      const scale = plant.base * plant.gain;
      plant.sprite.scale.set(plant.sign * scale, scale);
      if (!plant.sprite.visible) plant.sprite.y = plant.homeY;
    }
  }
}

function meadowDullness(level: number): number {
  if (level <= 0.04) return 0;
  const t = Math.min(1, (level - 0.04) / 0.96);
  return 0.18 + t * 0.28;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const span = edge1 - edge0;
  if (span <= 0) return value >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (value - edge0) / span));
  return t * t * (3 - 2 * t);
}

function band(
  index: number,
  count: number,
  start: number,
  span: number,
  fade: number,
): { appear: number; full: number } {
  const steps = Math.max(1, count - 1);
  const appear = start + (index / steps) * span;
  return { appear, full: appear + fade };
}

function plantFrom(
  props: Container,
  textures: Map<string, Texture>,
  file: string,
  data: SceneData,
  spot: Spot,
  displayWidth: number,
  when: { appear: number; full: number },
  rng: () => number,
  tint: number | null,
): Plant {
  const sprite = spriteFrom(textures, requireSpec(data.sprites, file), displayWidth);
  const base = Math.abs(sprite.scale.x);
  const sign = spot.flip ? -1 : 1;
  sprite.scale.set(sign * base, base);
  if (tint != null) sprite.tint = tint;
  sprite.position.set(spot.x, spot.y);
  sprite.rotation = spot.rotation;
  sprite.zIndex = spot.y - 8;
  sprite.alpha = 0;
  sprite.visible = false;
  sprite.eventMode = "none";
  props.addChild(sprite);
  return {
    sprite,
    appear: when.appear,
    full: when.full,
    base,
    sign,
    gain: 1,
    tint: tint ?? 0xffffff,
    homeY: spot.y,
    phase: rng() * Math.PI * 2,
  };
}

function occupied(field: FieldDef, data: SceneData): Point[] {
  const state = data.state.fields[field.id];
  const points: Point[] = [];
  const active = Math.min(state?.active ?? 0, 3);
  for (const slot of field.roamSlots.slice(0, active)) {
    points.push([slot.x, slot.y]);
  }
  const landmark = landmarkOf(field, data);
  if (landmark) points.push(landmark.block.c);
  if (state?.status.includes("mud") && field.mud) points.push(field.mud);
  if (state?.status.includes("fox") && field.fox) points.push(field.fox);
  if (state?.status.includes("farmer")) {
    const sheep = field.roamSlots.slice(0, active).map((slot) => [slot.x, slot.y] as Point);
    const crew = placeCrew(field, sheep, landmark?.block);
    points.push(crew.farmer, ...crew.dogs);
  }
  return points;
}

function placeOnWalls(
  field: FieldDef,
  count: number,
  insetFor: (index: number) => number,
  phase: number,
  rng: () => number,
  avoid: readonly Point[],
  penPad: number,
  avoidGap: number,
  taken: Point[],
  peerGap: number,
  cottage: readonly [number, number, number, number],
): Spot[] {
  const path = measureWall(field.polygon, field.centre);
  const spots: Spot[] = [];
  if (path.total <= 0) return spots;
  for (let index = 0; index < count; index++) {
    const base = (index + phase) / count;
    for (let attempt = 0; attempt < 16; attempt++) {
      const jitter = (rng() - 0.5) * 0.06;
      const shift = ((attempt % 8) - 3.5) * 0.04;
      const distance = (base + jitter + shift) * path.total;
      const inset = insetFor(index) + (attempt % 3) * 6;
      const spot = path.inset(distance, inset);
      if (!spot) continue;
      if (hitsPen(spot, field, penPad)) continue;
      if (inRect(spot[0], spot[1], cottage, 16)) continue;
      if (tooClose(spot, avoid, avoidGap)) continue;
      if (tooClose(spot, taken, peerGap)) continue;
      spots.push({
        x: spot[0],
        y: spot[1],
        rotation: (rng() - 0.5) * 0.55,
        flip: rng() > 0.45,
      });
      taken.push(spot);
      break;
    }
  }
  return spots;
}

function hitsPen(spot: Point, field: FieldDef, clearance: number): boolean {
  return inEllipse(
    spot[0],
    spot[1],
    field.pen.c,
    field.pen.rx + clearance,
    field.pen.ry + clearance * 0.82,
  );
}

function tooClose(spot: Point, others: readonly Point[], minimum: number): boolean {
  return others.some((other) => Math.hypot(other[0] - spot[0], other[1] - spot[1]) < minimum);
}

interface WallPath {
  total: number;
  inset(distance: number, amount: number): Point | null;
}

function measureWall(polygon: readonly Point[], centre: Point): WallPath {
  const segments: Array<{ ax: number; ay: number; bx: number; by: number; length: number }> = [];
  let total = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segments.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], length });
    total += length;
  }
  const last = segments.length - 1;
  return {
    total,
    inset(distance, amount) {
      if (total <= 0) return null;
      let remaining = ((distance % total) + total) % total;
      for (let i = 0; i < segments.length; i++) {
        const edge = segments[i];
        if (remaining > edge.length && i !== last) {
          remaining -= edge.length;
          continue;
        }
        const t = edge.length === 0 ? 0 : Math.min(1, remaining / edge.length);
        const x = edge.ax + (edge.bx - edge.ax) * t;
        const y = edge.ay + (edge.by - edge.ay) * t;
        const dx = edge.bx - edge.ax;
        const dy = edge.by - edge.ay;
        const length = Math.hypot(dx, dy) || 1;
        let nx = -dy / length;
        let ny = dx / length;
        if (nx * (centre[0] - x) + ny * (centre[1] - y) < 0) {
          nx = -nx;
          ny = -ny;
        }
        const px = x + nx * amount;
        const py = y + ny * amount;
        if (!pointInPolygon(px, py, polygon)) return null;
        return [px, py];
      }
      return null;
    },
  };
}
