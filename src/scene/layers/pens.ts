import { Container, Sprite, type Texture } from "pixi.js";
import type { SceneData } from "../../data/types";
import { hashString, mulberry32 } from "../geometry";
import { requireSpec, spriteFrom } from "../textures";
import type { Toggles } from "../toggles";

const PENNED_WIDTH = 40;

interface Penned {
  sprite: Sprite;
  base: number;
  phase: number;
  homeY: number;
}

/**
 * Stone pen for field 6, a wooden gate on every pen, and the sheep already
 * shipped this week. A gate stands open while its field is being worked.
 */
export class PensLayer {
  private readonly penned: Penned[] = [];

  constructor(
    data: SceneData,
    props: Container,
    textures: Map<string, Texture>,
  ) {
    const penSpec = requireSpec(data.sprites, "pen-stone.png");
    const sheepA = requireSpec(data.sprites, "sheep-1.png");
    const sheepB = requireSpec(data.sprites, "sheep-2.png");
    const gateClosed = requireSpec(data.sprites, "pen-gate-closed.png");
    const gateOpen = requireSpec(data.sprites, "pen-gate-open.png");

    for (const field of data.map.fields) {
      if (!field.pen.drawnInBg) {
        const stone = spriteFrom(textures, penSpec);
        stone.position.set(field.pen.c[0], field.pen.c[1]);
        stone.zIndex = field.pen.c[1] - 36;
        props.addChild(stone);
      }

      // Follows the state, not the farmer switch, like the sheep in the pen.
      const worked = data.state.fields[field.id]?.status.includes("farmer");
      const gate = spriteFrom(textures, worked ? gateOpen : gateClosed);
      gate.position.set(field.pen.gate[0], field.pen.gate[1]);
      gate.zIndex = field.pen.gate[1];
      props.addChild(gate);

      const count = data.state.fields[field.id]?.penned ?? 0;
      const rng = mulberry32(hashString(`pen-${field.id}`));
      const layout = pennedLayout(count);
      layout.forEach((spot, index) => {
        const spec = index % 2 === 0 ? sheepA : sheepB;
        const sprite = spriteFrom(textures, spec, PENNED_WIDTH);
        const x = field.pen.c[0] + spot.x;
        const y = field.pen.c[1] + spot.y;
        sprite.position.set(x, y);
        sprite.rotation = spot.rot;
        const base = Math.abs(sprite.scale.x);
        sprite.scale.x = spot.flip ? -base : base;
        sprite.zIndex = y + 4;
        props.addChild(sprite);
        this.penned.push({
          sprite,
          base,
          phase: rng() * Math.PI * 2,
          homeY: y,
        });
      });
    }
  }

  update(_dt: number, time: number): void {
    for (const sheep of this.penned) {
      const breathe = 1 + Math.sin(time * 1.15 + sheep.phase) * 0.012;
      const sign = sheep.sprite.scale.x < 0 ? -1 : 1;
      sheep.sprite.scale.set(sign * sheep.base * breathe, sheep.base * breathe);
      sheep.sprite.y = sheep.homeY + Math.sin(time * 0.9 + sheep.phase) * 0.6;
    }
  }

  apply(_toggles: Toggles): void {
    // Penned sheep stay. They are the week's shipments, not a layer toggle.
  }
}

function pennedLayout(count: number): Array<{ x: number; y: number; rot: number; flip: boolean }> {
  if (count === 2) {
    return [
      { x: -12, y: 2, rot: -0.18, flip: false },
      { x: 12, y: 5, rot: 0.14, flip: true },
    ];
  }
  const radius = count <= 1 ? 0 : 13;
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * 0.7,
      rot: (index - (count - 1) / 2) * 0.16,
      flip: index % 2 === 1,
    };
  });
}
