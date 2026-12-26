import { Container, Graphics, Text } from "pixi.js";
import { counterLabel } from "../../data/load";
import type { SceneData } from "../../data/types";

const PAD_X = 16;
const PAD_Y = 9;

/** Felt-tag tally, sized to its text and kept in the top-right corner. */
export class CounterLayer {
  /** Pinned to the frame by `pin`; the plate sits in its top-right corner. */
  readonly view = new Container();
  private readonly tag = new Container();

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
    this.tag.addChild(plate, label);
    this.view.addChild(this.tag);
    this.view.eventMode = "none";

    const box = data.map.counter;
    const right = box.x + box.w;
    this.tag.position.set(
      Math.round(right - width),
      Math.round(box.y + (box.h - height) / 2),
    );
  }

  /** Holds the tag in the frame's corner whatever the camera is looking at. */
  pin(pose: { x: number; y: number; zoom: number }, view: readonly [number, number]): void {
    this.view.scale.set(1 / pose.zoom);
    this.view.position.set(pose.x - view[0] / 2 / pose.zoom, pose.y - view[1] / 2 / pose.zoom);
  }
}
