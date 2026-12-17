import { Application, Container } from "pixi.js";
import { counterLabel } from "../data/load";
import type { FieldDef, Point, SceneData } from "../data/types";
import { stampBadge } from "../export/badge";
import { capturePixels, pixelsToCanvas } from "../export/capture";
import { floydSteinberg } from "../export/dither";
import { polygonArea, pointInPolygon } from "./geometry";
import { BackgroundLayer } from "./layers/background";
import { BacklogLayer } from "./layers/backlog";
import { CounterLayer } from "./layers/counter";
import { PensLayer } from "./layers/pens";
import { RoamingLayer } from "./layers/roaming";
import { SmokeLayer } from "./layers/smoke";
import { GrowthLayer } from "./layers/growth";
import { StatusLayer } from "./layers/status";
import { type GrowthPreview, nextGrowthPreview } from "./pasture";
import { loadTextures } from "./textures";
import { defaultToggles, type ToggleKey, type Toggles } from "./toggles";

interface Updatable {
  update(dt: number, time: number): void;
  apply(toggles: Toggles): void;
}

export class FarmScene {
  readonly world = new Container();
  private toggles: Toggles;
  private growthPreview: GrowthPreview = "written";
  private growth: GrowthLayer | null = null;
  private backlog: BacklogLayer | null = null;
  private counter: CounterLayer | null = null;
  private time = 0;
  private readonly layers: Updatable[] = [];
  private ready = false;

  constructor(
    readonly app: Application,
    readonly data: SceneData,
  ) {
    this.toggles = defaultToggles();
    this.world.eventMode = "none";
  }

  get toggleState(): Toggles {
    return this.toggles;
  }

  get pasturePreview(): GrowthPreview {
    return this.growthPreview;
  }

  async load(): Promise<void> {
    const textures = await loadTextures(this.data.sprites);
    const props = new Container();
    props.sortableChildren = true;
    props.eventMode = "none";

    const background = new BackgroundLayer(this.data.map);
    const backlog = new BacklogLayer(this.data);
    const pens = new PensLayer(this.data, props, textures);
    const roaming = new RoamingLayer(this.data, props, textures);
    const status = new StatusLayer(this.data, props, textures);
    const growth = new GrowthLayer(this.data, props, textures);
    this.growth = growth;
    this.backlog = backlog;
    const smoke = new SmokeLayer(this.data.map);
    const counter = new CounterLayer(this.data);
    this.counter = counter;

    this.world.addChild(background.view);
    this.world.addChild(backlog.view);
    this.world.addChild(props);
    this.world.addChild(status.fogView);
    this.world.addChild(smoke.view);
    this.world.addChild(counter.view);
    this.app.stage.addChild(this.world);

    this.layers.push(backlog, pens, roaming, status, growth);
    for (const layer of this.layers) layer.apply(this.toggles);
    backlog.update(0, 0);
    pens.update(0, 0);
    roaming.update(0, 0);
    status.update(0, 0);

    this.app.ticker.add((ticker) => {
      const dt = this.toggles.motion ? Math.min(ticker.deltaMS / 1000, 0.05) : 0;
      if (dt > 0) this.time += dt;
      for (const layer of this.layers) layer.update(dt, this.time);
      smoke.update(dt);
    });
    this.ready = true;
  }

  layout(viewWidth: number, viewHeight: number): void {
    const [designW, designH] = this.data.map.canvas;
    const fittedW = Math.max(1, Math.round(Math.min(viewWidth, (viewHeight * designW) / designH)));
    const fittedH = Math.max(1, Math.round((fittedW * designH) / designW));
    this.app.renderer.resize(fittedW, fittedH);
    this.world.position.set(0, 0);
    this.world.scale.set(fittedW / designW, fittedH / designH);
  }

  setToggle(key: ToggleKey, on: boolean): void {
    this.toggles = { ...this.toggles, [key]: on };
    for (const layer of this.layers) layer.apply(this.toggles);
  }

  /** Step the pasture preview: as written, kept, slipping, overgrown. */
  cycleGrowth(): GrowthPreview {
    this.growthPreview = nextGrowthPreview(this.growthPreview);
    this.growth?.show(this.growthPreview);
    return this.growthPreview;
  }

  pick(x: number, y: number): FieldDef | null {
    let best: FieldDef | null = null;
    let bestArea = Number.POSITIVE_INFINITY;
    for (const field of this.data.map.fields) {
      if (!pointInPolygon(x, y, field.polygon)) continue;
      const area = polygonArea(field.polygon);
      if (area < bestArea) {
        best = field;
        bestArea = area;
      }
    }
    return best;
  }

  designToClient(point: Point): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    const [designW, designH] = this.data.map.canvas;
    return {
      x: rect.left + (point[0] / designW) * rect.width,
      y: rect.top + (point[1] / designH) * rect.height,
    };
  }

  clientToDesign(clientX: number, clientY: number): Point {
    const rect = this.app.canvas.getBoundingClientRect();
    const [designW, designH] = this.data.map.canvas;
    return [
      ((clientX - rect.left) / rect.width) * designW,
      ((clientY - rect.top) / rect.height) * designH,
    ];
  }

  async exportPng(): Promise<HTMLCanvasElement> {
    this.assertReady();
    const [width, height] = this.data.map.canvas;
    const { pixels, width: w, height: h } = this.snapshot(width, height);
    return pixelsToCanvas(pixels, w, h);
  }

  async exportEink(): Promise<HTMLCanvasElement> {
    this.assertReady();
    const [width, height] = this.data.map.canvas;
    this.prepareForEink(true);
    let frame: ReturnType<FarmScene["snapshot"]>;
    try {
      frame = this.snapshot(width / 2, height / 2);
    } finally {
      this.prepareForEink(false);
    }
    const { pixels, width: w, height: h } = frame;
    const canvas = pixelsToCanvas(floydSteinberg(pixels, w, h), w, h);
    const box = this.data.map.counter;
    stampBadge(canvas, counterLabel(this.data.state), {
      x: box.x / 2,
      y: box.y / 2,
      w: box.w / 2,
      h: box.h / 2,
    });
    return canvas;
  }

  /**
   * Adjusts the scene for the e-ink capture only. The tag is left out, to be
   * stamped on after dithering, and faint details are made bolder.
   */
  private prepareForEink(on: boolean): void {
    if (this.counter) this.counter.view.visible = !on;
    this.backlog?.setEink(on);
    this.growth?.setEink(on);
  }

  private snapshot(width: number, height: number) {
    return capturePixels(this.app.renderer, this.world, width, height, {
      designWidth: this.data.map.canvas[0],
      designHeight: this.data.map.canvas[1],
    });
  }

  private assertReady(): void {
    if (!this.ready) throw new Error("The farm is still loading");
  }
}
