import { Container, type Texture } from "pixi.js";
import type { SceneData } from "../../data/types";
import { landmarkFile, landmarkOf } from "../landmarks";
import { spriteFrom } from "../textures";

/**
 * One felt prop per field, so each can be told apart by sight. A landmark is
 * drawn only when a painted sprite exists; procedural stand-ins stay off the
 * hillside so the felt panorama stays visually cohesive.
 */
export class LandmarksLayer {
  constructor(data: SceneData, props: Container, textures: Map<string, Texture>) {
    for (const field of data.map.fields) {
      const landmark = landmarkOf(field, data);
      if (!landmark) continue;
      const spec = data.sprites.sprites[landmarkFile(landmark.kind)];
      if (!spec || !textures.has(spec.file)) continue;
      const view = spriteFrom(textures, spec);
      view.position.set(landmark.at[0], landmark.at[1]);
      view.scale.set(field.scale);
      view.zIndex = landmark.at[1];
      view.eventMode = "none";
      props.addChild(view);
    }
  }
}
