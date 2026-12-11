import { BlurFilter, Container, Graphics } from "pixi.js";
import type { FieldMap } from "../../data/types";

interface Puff {
  view: Graphics;
  age: number;
  life: number;
  seed: number;
}

/** Slow cream puffs continuing the cottage chimney. */
export class SmokeLayer {
  readonly view = new Container();
  private readonly puffs: Puff[] = [];

  constructor(map: FieldMap) {
    this.view.position.set(map.cottage.chimney[0], map.cottage.chimney[1] - 6);
    this.view.filters = [new BlurFilter({ strength: 7, quality: 3 })];
    this.view.eventMode = "none";
    const count = 5;
    for (let i = 0; i < count; i++) {
      const view = new Graphics();
      view.eventMode = "none";
      const life = 10 + i * 0.8;
      const puff: Puff = {
        view,
        age: (i / count) * life,
        life,
        seed: i * 1.7,
      };
      this.puffs.push(puff);
      this.view.addChild(view);
      this.draw(puff);
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    for (const puff of this.puffs) {
      puff.age += dt;
      if (puff.age >= puff.life) puff.age -= puff.life;
      this.draw(puff);
    }
  }

  private draw(puff: Puff): void {
    const t = puff.age / puff.life;
    const x = Math.sin(t * 2.4 + puff.seed) * (3 + t * 16);
    const y = -t * 72;
    const alpha = Math.sin(Math.PI * t) * 0.28;
    const radius = 4.5 + t * 11;
    puff.view.clear();
    puff.view.circle(x, y, radius);
    puff.view.fill({ color: 0xf7f2e8, alpha });
  }
}
