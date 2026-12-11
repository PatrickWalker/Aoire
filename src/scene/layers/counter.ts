import { Container, Graphics, Text } from "pixi.js";
import { counterLabel } from "../../data/load";
import type { SceneData } from "../../data/types";

const PAD_X = 16;
const PAD_Y = 9;

/** Felt-tag tally, sized to its text and kept in the top-right corner. */
export class CounterLayer {
  readonly view = new Container();

  constructor(data: SceneData) {
    const label = new Text({
      text: counterLabel(data.state),
      style: {
        fontFamily: '"Liberation Serif", "DejaVu Serif", Palatino, Georgia, serif',
        fontSize: 22,
        fill: "#3d342a",
        letterSpacing: 0.3,
      },
    });
    const width = Math.ceil(label.width + PAD_X * 2);
    const height = Math.ceil(label.height + PAD_Y * 2);
    const radius = height / 2;
    const plate = new Graphics();
    plate.roundRect(0, 2, width, height, radius);
    plate.fill({ color: 0x5a4632, alpha: 0.1 });
    plate.roundRect(0, 0, width, height, radius);
    plate.fill({ color: 0xf4efe4 });
    plate.stroke({ color: 0xc4b296, width: 1.5 });

    label.position.set(PAD_X, PAD_Y);
    this.view.addChild(plate, label);
    this.view.eventMode = "none";

    const box = data.map.counter;
    const right = box.x + box.w;
    this.view.position.set(
      Math.round(right - width),
      Math.round(box.y + (box.h - height) / 2),
    );
  }
}
