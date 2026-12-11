import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { FieldDef, Point, SceneData } from "../../data/types";
import {
  bodyInside,
  hashString,
  inEllipse,
  mulberry32,
  pointInPolygon,
  type Obstacle,
} from "../geometry";
import { flockCentre, placeCrew } from "../placement";
import { requireSpec, spriteFrom } from "../textures";
import type { Toggles } from "../toggles";

interface Wisp {
  sprite: Sprite;
  homeX: number;
  homeY: number;
  phase: number;
  baseScale: number;
  baseRot: number;
}

interface Fox {
  sprite: Sprite;
  base: number;
  y: number;
}

interface CrewMember {
  sprite: Sprite;
  x: number;
  y: number;
  heading: number;
  angle: number;
  base: number;
  homeX: number;
  homeY: number;
  polygon: FieldDef["polygon"];
  obstacles: Obstacle[];
  dog: boolean;
}

interface MudSheep {
  sprite: Sprite;
  y: number;
  base: number;
  sign: number;
}

/**
 * Field status, drawn only where the state asks for it:
 * fog, overgrowth, mud, fox, and the farmer with two sheepdogs.
 */
export class StatusLayer {
  readonly fogView = new Container();
  private readonly wisps: Wisp[] = [];
  private readonly foxes: Fox[] = [];
  private readonly crew: CrewMember[] = [];
  private readonly mudSheep: MudSheep[] = [];
  private readonly fogNodes: Container[] = [];
  private readonly overgrowth: Sprite[] = [];
  private readonly mudPatches: Sprite[] = [];
  private readonly foxSprites: Sprite[] = [];
  private readonly crewSprites: Sprite[] = [];

  constructor(
    data: SceneData,
    props: Container,
    textures: Map<string, Texture>,
  ) {
    const foxSpec = requireSpec(data.sprites, "fox.png");
    const farmerSpec = requireSpec(data.sprites, "farmer.png");
    const dogSpec = requireSpec(data.sprites, "sheepdog.png");
    const mudSpec = requireSpec(data.sprites, "mud-patch.png");
    const sheepSpec = requireSpec(data.sprites, "sheep-2.png");
    const growthA = requireSpec(data.sprites, "overgrowth.png");
    const growthB = requireSpec(data.sprites, "overgrowth-2.png");
    const fogA = requireSpec(data.sprites, "fog-wisp-1.png");
    const fogB = requireSpec(data.sprites, "fog-wisp-2.png");

    for (const field of data.map.fields) {
      const status = data.state.fields[field.id]?.status ?? [];
      if (status.includes("fog")) {
        this.addFog(field, textures, fogA.file, fogB.file, data);
      }
      if (status.includes("overgrowth")) {
        this.addOvergrowth(field, props, textures, [growthA.file, growthB.file], data);
      }
      if (status.includes("mud")) {
        this.addMud(field, props, textures, mudSpec.file, sheepSpec.file, data);
      }
      if (status.includes("fox")) {
        this.addFox(field, props, textures, foxSpec.file, data);
      }
      if (status.includes("farmer")) {
        this.addCrew(field, props, textures, farmerSpec.file, dogSpec.file, data);
      }
    }
  }

  update(dt: number, time: number): void {
    for (const wisp of this.wisps) {
      wisp.sprite.position.set(
        wisp.homeX + Math.sin(time * 0.13 + wisp.phase) * 16,
        wisp.homeY + Math.cos(time * 0.1 + wisp.phase) * 9,
      );
      wisp.sprite.rotation = wisp.baseRot + Math.sin(time * 0.08 + wisp.phase) * 0.05;
      wisp.sprite.alpha = 0.66 + Math.sin(time * 0.32 + wisp.phase) * 0.12;
      const breathe = 1 + Math.sin(time * 0.2 + wisp.phase) * 0.03;
      wisp.sprite.scale.set(wisp.baseScale * breathe);
    }

    for (const fox of this.foxes) {
      const breathe = 1 + Math.sin(time * 1.05) * 0.018;
      fox.sprite.scale.set(fox.base * breathe);
      fox.sprite.y = fox.y + Math.sin(time * 0.8) * 0.5;
    }

    for (const sheep of this.mudSheep) {
      const breathe = 1 + Math.sin(time * 1.1 + 0.6) * 0.012;
      sheep.sprite.scale.set(sheep.sign * sheep.base * breathe, sheep.base * breathe);
      sheep.sprite.y = sheep.y + Math.sin(time * 0.7) * 0.4;
    }

    for (const member of this.crew) {
      if (member.dog && dt > 0) this.patrol(member, dt);
      const breathe = 1 + Math.sin(time * (member.dog ? 1.6 : 1.25) + member.angle) * 0.012;
      member.sprite.scale.set(member.base * breathe);
      member.sprite.position.set(
        member.x,
        member.y + Math.sin(time * 1.2 + member.angle) * (member.dog ? 0.4 : 0.8),
      );
      member.sprite.zIndex = member.y;
      if (member.dog) member.sprite.rotation = member.heading + Math.PI / 2;
    }
  }

  apply(toggles: Toggles): void {
    for (const node of this.fogNodes) node.visible = toggles.fog;
    for (const sprite of this.overgrowth) sprite.visible = toggles.overgrowth;
    for (const sprite of this.mudPatches) sprite.visible = toggles.mud;
    for (const sheep of this.mudSheep) sheep.sprite.visible = toggles.mud;
    for (const sprite of this.foxSprites) sprite.visible = toggles.fox;
    for (const sprite of this.crewSprites) sprite.visible = toggles.farmer;
  }

  private addFog(
    field: FieldDef,
    textures: Map<string, Texture>,
    fogA: string,
    fogB: string,
    data: SceneData,
  ): void {
    const group = new Container();
    const mask = new Graphics();
    mask.poly(field.polygon.flat());
    mask.fill({ color: 0xffffff });
    mask.eventMode = "none";
    group.addChild(mask);
    group.mask = mask;

    const layout = [
      { file: fogA, x: -36, y: -8, scale: 1.02, rot: -0.06, phase: 0.2 },
      { file: fogB, x: 42, y: 14, scale: 0.96, rot: 0.1, phase: 1.4 },
      { file: fogA, x: 8, y: 28, scale: 0.78, rot: 0.18, phase: 2.5 },
      { file: fogB, x: -18, y: -22, scale: 0.74, rot: -0.14, phase: 3.7 },
    ];
    for (const item of layout) {
      const spec = requireSpec(data.sprites, item.file);
      const sprite = spriteFrom(textures, spec);
      const base = Math.abs(sprite.scale.x) * item.scale;
      sprite.scale.set(base);
      sprite.position.set(field.centre[0] + item.x, field.centre[1] + item.y);
      sprite.rotation = item.rot;
      sprite.alpha = 0.66;
      group.addChild(sprite);
      this.wisps.push({
        sprite,
        homeX: sprite.x,
        homeY: sprite.y,
        phase: item.phase,
        baseScale: base,
        baseRot: item.rot,
      });
    }
    this.fogView.addChild(group);
    this.fogNodes.push(group);
  }

  private addOvergrowth(
    field: FieldDef,
    props: Container,
    textures: Map<string, Texture>,
    files: string[],
    data: SceneData,
  ): void {
    const rng = mulberry32(hashString(`overgrowth-${field.id}`));
    const spots = scatter(field, 3, rng);
    spots.forEach((spot, index) => {
      const spec = requireSpec(data.sprites, files[index % files.length]);
      const sprite = spriteFrom(textures, spec);
      const base = Math.abs(sprite.scale.x) * (0.88 + rng() * 0.22);
      const flip = rng() > 0.5 ? -1 : 1;
      sprite.scale.set(flip * base, base);
      sprite.position.set(spot[0], spot[1]);
      sprite.rotation = (rng() - 0.5) * 0.7;
      sprite.zIndex = spot[1] - 6;
      props.addChild(sprite);
      this.overgrowth.push(sprite);
    });
  }

  private addMud(
    field: FieldDef,
    props: Container,
    textures: Map<string, Texture>,
    mudFile: string,
    sheepFile: string,
    data: SceneData,
  ): void {
    const spot = field.mud ?? field.centre;
    const patch = spriteFrom(textures, requireSpec(data.sprites, mudFile));
    patch.position.set(spot[0], spot[1]);
    patch.zIndex = spot[1] - 12;
    props.addChild(patch);
    this.mudPatches.push(patch);

    const sheep = spriteFrom(textures, requireSpec(data.sprites, sheepFile));
    const y = spot[1] - 8;
    sheep.position.set(spot[0] + 2, y);
    sheep.rotation = -0.08;
    sheep.zIndex = y;
    const base = Math.abs(sheep.scale.x);
    sheep.scale.x = -base;
    props.addChild(sheep);
    this.mudSheep.push({ sprite: sheep, y, base, sign: -1 });
  }

  private addFox(
    field: FieldDef,
    props: Container,
    textures: Map<string, Texture>,
    file: string,
    data: SceneData,
  ): void {
    const spot = field.fox ?? lowestInterior(field);
    const sprite = spriteFrom(textures, requireSpec(data.sprites, file));
    sprite.position.set(spot[0], spot[1]);
    sprite.zIndex = spot[1];
    props.addChild(sprite);
    this.foxSprites.push(sprite);
    this.foxes.push({ sprite, base: Math.abs(sprite.scale.x), y: spot[1] });
  }

  private addCrew(
    field: FieldDef,
    props: Container,
    textures: Map<string, Texture>,
    farmerFile: string,
    dogFile: string,
    data: SceneData,
  ): void {
    const active = Math.min(data.state.fields[field.id]?.active ?? 0, 3);
    const sheep = field.roamSlots.slice(0, active).map((slot) => [slot.x, slot.y] as Point);
    const cluster = flockCentre(field.roamSlots, active);
    const placed = placeCrew(field, sheep);
    const obstacles: Obstacle[] = [
      {
        kind: "ellipse",
        c: field.pen.c,
        rx: field.pen.rx + 6,
        ry: field.pen.ry + 6,
      },
    ];

    const farmer = spriteFrom(textures, requireSpec(data.sprites, farmerFile));
    farmer.position.set(placed.farmer[0], placed.farmer[1]);
    farmer.rotation = -0.12;
    farmer.zIndex = placed.farmer[1];
    props.addChild(farmer);
    this.crewSprites.push(farmer);
    this.crew.push({
      sprite: farmer,
      x: placed.farmer[0],
      y: placed.farmer[1],
      heading: 0,
      angle: 0.4,
      base: Math.abs(farmer.scale.x),
      homeX: placed.farmer[0],
      homeY: placed.farmer[1],
      polygon: field.polygon,
      obstacles,
      dog: false,
    });

    placed.dogs.forEach((spot, index) => {
      const dog = spriteFrom(textures, requireSpec(data.sprites, dogFile));
      const heading = Math.atan2(cluster[1] - spot[1], cluster[0] - spot[0]);
      dog.position.set(spot[0], spot[1]);
      dog.rotation = heading + Math.PI / 2;
      dog.zIndex = spot[1];
      props.addChild(dog);
      this.crewSprites.push(dog);
      this.crew.push({
        sprite: dog,
        x: spot[0],
        y: spot[1],
        heading,
        angle: index * 2.1 + 0.5,
        base: Math.abs(dog.scale.x),
        homeX: spot[0],
        homeY: spot[1],
        polygon: field.polygon,
        obstacles,
        dog: true,
      });
    });
  }

  private patrol(dog: CrewMember, dt: number): void {
    const next = dog.angle + dt * 0.45;
    const x = dog.homeX + Math.cos(next) * 18;
    const y = dog.homeY + Math.sin(next) * 13;
    if (bodyInside(x, y, 8, dog.polygon, dog.obstacles)) {
      dog.heading = Math.atan2(y - dog.y, x - dog.x);
      dog.x = x;
      dog.y = y;
      dog.angle = next;
    } else {
      dog.angle = next + Math.PI * 0.5;
    }
  }
}

function scatter(field: FieldDef, count: number, rng: () => number): Point[] {
  const spots: Point[] = [];
  const [cx, cy] = field.centre;
  for (let attempt = 0; attempt < 80 && spots.length < count; attempt++) {
    const angle = rng() * Math.PI * 2;
    const radius = 36 + rng() * 88;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius * 0.82;
    if (!pointInPolygon(x, y, field.polygon)) continue;
    if (inEllipse(x, y, field.pen.c, field.pen.rx + 20, field.pen.ry + 20)) continue;
    if (spots.some((spot) => Math.hypot(spot[0] - x, spot[1] - y) < 52)) continue;
    spots.push([x, y]);
  }
  return spots;
}

function lowestInterior(field: FieldDef): Point {
  let best = field.centre;
  for (const point of field.polygon) {
    if (point[1] > best[1]) best = point;
  }
  return [
    (best[0] + field.centre[0]) / 2,
    (best[1] + field.centre[1]) / 2,
  ];
}
