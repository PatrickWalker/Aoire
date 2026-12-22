import { Assets, Container, Sprite } from "pixi.js";
import type { FieldMap } from "../../data/types";
import { BACKGROUND_URL, foregroundTexture } from "../textures";

/**
 * The felt hillside is 1280×720, scaled into the 1600×900 design frame.
 * The foreground fence is drawn again on top so feet stay behind the rails.
 */
export class BackgroundLayer {
  readonly view = new Container();
  readonly foreground = new Container();

  constructor(map: FieldMap) {
    const sprite = new Sprite(Assets.get(BACKGROUND_URL));
    sprite.eventMode = "none";
    sprite.width = map.canvas[0];
    sprite.height = map.canvas[1];
    this.view.addChild(sprite);

    const fence = new Sprite(foregroundTexture(map.canvas[1], map.foregroundTop));
    fence.eventMode = "none";
    fence.y = map.foregroundTop;
    fence.width = map.canvas[0];
    fence.height = map.canvas[1] - map.foregroundTop;
    this.foreground.addChild(fence);
    this.foreground.eventMode = "none";
  }
}
