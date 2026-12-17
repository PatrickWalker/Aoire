import { Container, Graphics, Text } from "pixi.js";

export interface BadgeText {
  name: string;
  counts: string;
}

const FONT = '"Liberation Serif", "DejaVu Serif", Palatino, Georgia, serif';
const PAD_X = 30;
const TOP = 16;
const HEIGHT = 84;

/** Wooden tag naming the field in close-up. Sits over the camera, not in it. */
export class NameBadgeLayer {
  readonly view = new Container();
  private readonly plate = new Graphics();
  private readonly title = new Text({
    text: "",
    style: { fontFamily: FONT, fontSize: 34, fontWeight: "bold", fill: "#3d2a17" },
  });
  private readonly line = new Text({
    text: "",
    style: { fontFamily: FONT, fontSize: 22, fill: "#4a3520" },
  });

  constructor() {
    this.title.anchor.set(0.5, 0);
    this.line.anchor.set(0.5, 0);
    this.view.addChild(this.plate, this.title, this.line);
    this.view.eventMode = "none";
    this.view.visible = false;
  }

  write(text: BadgeText): void {
    this.title.text = text.name;
    this.line.text = text.counts;
    const width = Math.ceil(Math.max(this.title.width, this.line.width)) + PAD_X * 2;
    const left = -width / 2;
    this.plate
      .clear()
      .roundRect(left + 3, TOP + 5, width, HEIGHT, 14)
      .fill({ color: 0x2c2414, alpha: 0.25 })
      .roundRect(left, TOP, width, HEIGHT, 14)
      .fill({ color: 0xd8b98a })
      .stroke({ color: 0x7a5530, width: 3 })
      .roundRect(left + 7, TOP + 7, width - 14, HEIGHT - 14, 9)
      .stroke({ color: 0xf1dfbd, width: 1.5 });
    for (const x of [left + 16, -left - 16]) {
      this.plate.circle(x, TOP + HEIGHT / 2, 4).fill({ color: 0x5e3f24 });
    }
    this.title.position.set(0, TOP + 10);
    this.line.position.set(0, TOP + 49);
  }
}
