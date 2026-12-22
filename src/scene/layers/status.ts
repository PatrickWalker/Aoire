import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { FieldDef, SceneData } from "../../data/types";
import { placeCrew } from "../placement";
import { fieldDisplayWidth, requireSpec, spriteFrom } from "../textures";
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
  fieldId: string;
  x: number;
  y: number;
  base: number;
  sign: number;
  phase: number;
  guest: boolean;
}

interface MudSheep {
  sprite: Sprite;
  y: number;
  base: number;
  sign: number;
}

/**
 * Field status, drawn only where the state asks for it:
 * mist, mud, fox, and the farmer with a collie.
 * In close-up the shepherd and dog step into the pasture being looked at.
 */
export class StatusLayer {
  readonly fogView = new Container();
  private readonly wisps: Wisp[] = [];
  private readonly foxes: Fox[] = [];
  private readonly crew: CrewMember[] = [];
  private readonly mudSheep: MudSheep[] = [];
  private readonly fogNodes: Container[] = [];
  private readonly mudPatches: Sprite[] = [];
  private readonly foxSprites: Sprite[] = [];
  private readonly crewSprites: Sprite[] = [];
  private farmerOn = true;
  private focusId: string | null = null;

  constructor(
    data: SceneData,
    props: Container,
    textures: Map<string, Texture>,
  ) {
    const foxSpec = requireSpec(data.sprites, "fox.png");
    const farmerSpec = requireSpec(data.sprites, "farmer.png");
    const dogSpec = requireSpec(data.sprites, "collie.png");
    const mudSpec = requireSpec(data.sprites, "mud-patch.png");
    const sheepSpec = requireSpec(data.sprites, "sheep-2.png");
    const mistA = requireSpec(data.sprites, "mist-wisp-1.png");
    const mistB = requireSpec(data.sprites, "mist-wisp-2.png");

    for (const field of data.map.fields) {
      const status = data.state.fields[field.id]?.status ?? [];
      if (status.includes("fog")) {
        this.addFog(field, textures, mistA.file, mistB.file, data);
      }
      if (status.includes("mud")) {
        this.addMud(field, props, textures, mudSpec.file, sheepSpec.file, data);
      }
      if (status.includes("fox")) {
        this.addFox(field, props, textures, foxSpec.file, data);
      }
      this.addCrew(
        field,
        props,
        textures,
        farmerSpec.file,
        dogSpec.file,
        data,
        !status.includes("farmer"),
      );
    }
  }

  update(_dt: number, time: number): void {
    for (const wisp of this.wisps) {
      wisp.sprite.position.set(
        wisp.homeX + Math.sin(time * 0.13 + wisp.phase) * 12,
        wisp.homeY + Math.cos(time * 0.1 + wisp.phase) * 6,
      );
      wisp.sprite.rotation = wisp.baseRot + Math.sin(time * 0.08 + wisp.phase) * 0.04;
      wisp.sprite.alpha = 0.62 + Math.sin(time * 0.32 + wisp.phase) * 0.1;
      const breathe = 1 + Math.sin(time * 0.2 + wisp.phase) * 0.03;
      wisp.sprite.scale.set(wisp.baseScale * breathe);
    }

    for (const fox of this.foxes) {
      const breathe = 1 + Math.sin(time * 1.05) * 0.018;
      fox.sprite.scale.set(fox.base * breathe);
      fox.sprite.y = fox.y + Math.sin(time * 0.8) * 0.4;
    }

    for (const sheep of this.mudSheep) {
      const breathe = 1 + Math.sin(time * 1.1 + 0.6) * 0.012;
      sheep.sprite.scale.set(sheep.sign * sheep.base * breathe, sheep.base * breathe);
      sheep.sprite.y = sheep.y + Math.sin(time * 0.7) * 0.4;
    }

    for (const member of this.crew) {
      const breathe = 1 + Math.sin(time * 1.25 + member.phase) * 0.012;
      member.sprite.scale.set(member.sign * member.base * breathe, member.base * breathe);
      member.sprite.position.set(
        member.x,
        member.y + Math.sin(time * 1.2 + member.phase) * 0.6,
      );
      member.sprite.zIndex = member.y;
    }
  }

  apply(toggles: Toggles): void {
    this.farmerOn = toggles.farmer;
    for (const node of this.fogNodes) node.visible = toggles.fog;
    for (const sprite of this.mudPatches) sprite.visible = toggles.mud;
    for (const sheep of this.mudSheep) sheep.sprite.visible = toggles.mud;
    for (const sprite of this.foxSprites) sprite.visible = toggles.fox;
    this.paintCrew();
  }

  /** Close-up always brings the shepherd and collie into that pasture. */
  setFocus(fieldId: string | null): void {
    this.focusId = fieldId;
    this.paintCrew();
  }

  private paintCrew(): void {
    for (const member of this.crew) {
      const working = !member.guest;
      const visiting = member.guest && member.fieldId === this.focusId;
      member.sprite.visible = this.farmerOn && (working || visiting);
    }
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
      { file: fogA, x: -28, y: -6, scale: 1.02, rot: -0.04, phase: 0.2 },
      { file: fogB, x: 34, y: 10, scale: 0.96, rot: 0.08, phase: 1.4 },
      { file: fogA, x: 6, y: 18, scale: 0.78, rot: 0.12, phase: 2.5 },
    ];
    for (const item of layout) {
      const spec = requireSpec(data.sprites, item.file);
      const sprite = spriteFrom(textures, spec, fieldDisplayWidth(spec, field.scale));
      const base = Math.abs(sprite.scale.x) * item.scale;
      sprite.scale.set(base);
      sprite.position.set(field.mist[0] + item.x * field.scale, field.mist[1] + item.y * field.scale);
      sprite.rotation = item.rot;
      sprite.alpha = 0.62;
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

  private addMud(
    field: FieldDef,
    props: Container,
    textures: Map<string, Texture>,
    mudFile: string,
    sheepFile: string,
    data: SceneData,
  ): void {
    const spot = field.mud;
    const patch = spriteFrom(
      textures,
      requireSpec(data.sprites, mudFile),
      fieldDisplayWidth(requireSpec(data.sprites, mudFile), field.scale),
    );
    patch.position.set(spot[0], spot[1]);
    patch.zIndex = spot[1] - 8;
    props.addChild(patch);
    this.mudPatches.push(patch);

    const sheep = spriteFrom(
      textures,
      requireSpec(data.sprites, sheepFile),
      fieldDisplayWidth(requireSpec(data.sprites, sheepFile), field.scale),
    );
    const y = spot[1] + 6 * field.scale;
    sheep.position.set(spot[0] + 2, y);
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
    const spot = field.fox;
    const spec = requireSpec(data.sprites, file);
    const sprite = spriteFrom(textures, spec, fieldDisplayWidth(spec, field.scale));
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
    guest: boolean,
  ): void {
    const active = Math.min(data.state.fields[field.id]?.active ?? 0, 3);
    const sheep = field.roamSlots.slice(0, active).map((slot) => [slot.x, slot.y] as const);
    const placed = placeCrew(field, sheep);
    const farmerSpec = requireSpec(data.sprites, farmerFile);
    const dogSpec = requireSpec(data.sprites, dogFile);

    const farmer = spriteFrom(textures, farmerSpec, fieldDisplayWidth(farmerSpec, field.scale));
    farmer.position.set(placed.farmer[0], placed.farmer[1]);
    farmer.zIndex = placed.farmer[1];
    props.addChild(farmer);
    this.crewSprites.push(farmer);
    this.crew.push({
      sprite: farmer,
      fieldId: field.id,
      x: placed.farmer[0],
      y: placed.farmer[1],
      base: Math.abs(farmer.scale.x),
      sign: 1,
      phase: 0.4,
      guest,
    });

    const dog = spriteFrom(textures, dogSpec, fieldDisplayWidth(dogSpec, field.scale));
    dog.position.set(placed.dog[0], placed.dog[1]);
    dog.zIndex = placed.dog[1];
    const dogBase = Math.abs(dog.scale.x);
    const dogSign = placed.dog[0] < placed.farmer[0] ? 1 : -1;
    dog.scale.x = dogSign * dogBase;
    props.addChild(dog);
    this.crewSprites.push(dog);
    this.crew.push({
      sprite: dog,
      fieldId: field.id,
      x: placed.dog[0],
      y: placed.dog[1],
      base: dogBase,
      sign: dogSign,
      phase: 1.7,
      guest,
    });
    this.paintCrew();
  }
}
