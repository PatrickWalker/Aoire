import { Container, Text, type Texture } from "pixi.js";
import type { FieldDef, SceneData } from "../../data/types";
import { requireSpec, spriteFrom } from "../textures";

const FONT = '"Liberation Serif", "DejaVu Serif", Palatino, Georgia, serif';

export interface BoardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Close-up gatepost sign. The field name is drawn on the wooden board
 * using the blank area from the sprite manifest.
 */
export class GatepostLayer {
  readonly view = new Container();
  private field: FieldDef | null = null;
  private hideText = false;
  private board: BoardRect | null = null;

  constructor(
    private readonly data: SceneData,
    textures: Map<string, Texture>,
  ) {
    const spec = requireSpec(data.sprites, "gatepost-sign.png");
    this.sprite = spriteFrom(textures, spec, spec.displayWidth);
    this.title = new Text({
      text: "",
      style: {
        fontFamily: FONT,
        fontSize: 14,
        fontWeight: "bold",
        fill: "#f6f0e2",
        align: "center",
        wordWrap: true,
        wordWrapWidth: 80,
        stroke: { color: "#2c2116", width: 3, join: "round" },
        dropShadow: {
          color: "#1a120c",
          alpha: 0.4,
          blur: 2,
          distance: 1,
        },
      },
    });
    this.title.anchor.set(0.5);
    this.view.addChild(this.sprite, this.title);
    this.view.eventMode = "none";
    this.view.visible = false;
  }

  private readonly sprite: ReturnType<typeof spriteFrom>;
  private readonly title: Text;

  show(field: FieldDef | null, name: string): void {
    this.field = field;
    this.view.visible = field !== null;
    if (!field) {
      this.board = null;
      return;
    }
    const spec = requireSpec(this.data.sprites, "gatepost-sign.png");
    // Keep the board modest: about the height of the shepherd, scaled with depth.
    const width = Math.max(spec.displayWidth * Math.max(field.scale, 0.62) * 1.42, 86);
    const scale = width / spec.width;
    this.sprite.scale.set(scale);
    this.sprite.position.set(field.sign[0], field.sign[1]);
    this.title.text = name;
    const area = spec.textArea ?? { x: 8, y: 20, w: 176, h: 100 };
    const left = field.sign[0] - spec.anchor[0] * width;
    const top = field.sign[1] - spec.anchor[1] * spec.height * scale;
    this.board = {
      x: left + area.x * scale,
      y: top + area.y * scale,
      w: area.w * scale,
      h: area.h * scale,
    };
    this.title.style.fontSize = Math.max(11, Math.round(this.board.h * 0.26));
    this.title.style.wordWrapWidth = Math.max(24, this.board.w - 8);
    this.title.position.set(this.board.x + this.board.w / 2, this.board.y + this.board.h / 2);
    this.title.visible = !this.hideText;
  }

  setEink(on: boolean): void {
    this.hideText = on;
    this.title.visible = !on && this.field !== null;
  }

  boardRect(): BoardRect | null {
    return this.board;
  }
}
