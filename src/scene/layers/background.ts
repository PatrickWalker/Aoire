import { Assets, Container, Sprite } from "pixi.js";
import type { FieldMap } from "../../data/types";
import { BACKGROUND_URL } from "../textures";

/**
 * The painted hillside is 1280×720. Field coordinates live in the 1600×900
 * design frame, which is the same picture scaled by 1.25.
 */
export class BackgroundLayer {
  readonly view = new Container();

  constructor(map: FieldMap) {
    const sprite = new Sprite(Assets.get(BACKGROUND_URL));
    sprite.eventMode = "none";
    sprite.width = map.canvas[0];
    sprite.height = map.canvas[1];
    this.view.addChild(sprite);
  }
}
