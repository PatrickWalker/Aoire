import { Container, type Texture } from "pixi.js";
import type { SceneData } from "../../data/types";
import { hashString, mulberry32 } from "../geometry";
import { PEN_QUIET } from "../placement";
import {
  PEN_BACK,
  PEN_FRONT,
  fieldDisplayWidth,
  requireSpec,
  spriteFrom,
  spriteFromTexture,
} from "../textures";
import type { Toggles } from "../toggles";

interface Penned {
  sprite: ReturnType<typeof spriteFrom>;
  base: number;
  sign: number;
  phase: number;
  homeY: number;
}

interface FieldPen {
  id: string;
  penned: number;
  views: Array<{ visible: boolean }>;
}

/**
 * A wooden-gated stone pen tucked into a quiet corner of the pasture, with
 * this week's shipped sheep behind the front wall and gate.
 */
export class PensLayer {
  private readonly penned: Penned[] = [];
  private readonly fields: FieldPen[] = [];
  private focusId: string | null = null;

  constructor(
    data: SceneData,
    props: Container,
    textures: Map<string, Texture>,
  ) {
    const penSpec = requireSpec(data.sprites, "pen-gated.png");
    const sheepA = requireSpec(data.sprites, "sheep-1.png");
    const sheepB = requireSpec(data.sprites, "sheep-2.png");
    const backTex = textures.get(PEN_BACK);
    const frontTex = textures.get(PEN_FRONT);
    if (!backTex || !frontTex) throw new Error("Pen layers were not split");

    for (const field of data.map.fields) {
      const views: Array<{ visible: boolean }> = [];
      const penWidth = fieldDisplayWidth(penSpec, field.scale) * PEN_QUIET;
      const back = spriteFromTexture(backTex, penSpec, penWidth);
      back.position.set(field.pen.c[0], field.pen.c[1]);
      back.zIndex = field.pen.c[1] - 10;
      props.addChild(back);
      views.push(back);

      const count = data.state.fields[field.id]?.penned ?? 0;
      const rng = mulberry32(hashString(`pen-${field.id}`));
      const sheepWidth = fieldDisplayWidth(sheepA, field.scale) * 0.42;
      const interiorY = field.pen.c[1] - penSpec.height * (penWidth / penSpec.width) * 0.36;
      pennedLayout(count).forEach((spot, index) => {
        const spec = index % 2 === 0 ? sheepA : sheepB;
        const sprite = spriteFrom(textures, spec, sheepWidth);
        const x = field.pen.c[0] + spot.x * field.scale * PEN_QUIET;
        const y = interiorY + spot.y * field.scale * PEN_QUIET;
        sprite.position.set(x, y);
        const base = Math.abs(sprite.scale.x);
        const sign = spot.flip ? -1 : 1;
        sprite.scale.x = sign * base;
        sprite.zIndex = field.pen.c[1] - 4;
        props.addChild(sprite);
        views.push(sprite);
        this.penned.push({
          sprite,
          base,
          sign,
          phase: rng() * Math.PI * 2,
          homeY: y,
        });
      });

      const front = spriteFromTexture(frontTex, penSpec, penWidth);
      front.position.set(field.pen.c[0], field.pen.c[1]);
      front.zIndex = field.pen.c[1] + 2;
      props.addChild(front);
      views.push(front);
      this.fields.push({ id: field.id, penned: count, views });
    }
    this.paint();
  }

  update(_dt: number, time: number): void {
    for (const sheep of this.penned) {
      if (!sheep.sprite.visible) continue;
      const breathe = 1 + Math.sin(time * 1.15 + sheep.phase) * 0.012;
      sheep.sprite.scale.set(sheep.sign * sheep.base * breathe, sheep.base * breathe);
      sheep.sprite.y = sheep.homeY + Math.sin(time * 0.9 + sheep.phase) * 0.45;
    }
  }

  apply(_toggles: Toggles): void {
    // Penned sheep stay. They are the week's shipments, not a layer toggle.
  }

  /** Overview hides empty pens; close-up still shows the pasture being tended. */
  setFocus(fieldId: string | null): void {
    this.focusId = fieldId;
    this.paint();
  }

  private paint(): void {
    for (const field of this.fields) {
      const show = field.penned > 0 || field.id === this.focusId;
      for (const view of field.views) view.visible = show;
    }
  }
}

function pennedLayout(count: number): Array<{ x: number; y: number; flip: boolean }> {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 0, y: 0, flip: false }];
  if (count === 2) {
    return [
      { x: -12, y: 1, flip: false },
      { x: 12, y: 2, flip: true },
    ];
  }
  const shown = Math.min(count, 4);
  return Array.from({ length: shown }, (_, index) => {
    const t = shown === 1 ? 0 : index / (shown - 1) - 0.5;
    return {
      x: t * 28,
      y: (index % 2) * 2,
      flip: index % 2 === 1,
    };
  });
}
