import { Application, Container, type Ticker } from "pixi.js";
import { counterLabel, sceneFor } from "../data/load";
import type { FieldDef, Point, SceneData } from "../data/types";
import { stampBadge, stampNameOnBoard } from "../export/badge";
import { capturePixels, pixelsToCanvas } from "../export/capture";
import { floydSteinberg } from "../export/dither";
import { Camera, fieldPose, overviewPose, type Pose } from "./camera";
import { polygonArea, pointInPolygon } from "./geometry";
import { BackgroundLayer } from "./layers/background";
import { BacklogLayer } from "./layers/backlog";
import { CounterLayer } from "./layers/counter";
import { GatepostLayer } from "./layers/gatepost";
import { PensLayer } from "./layers/pens";
import { RoamingLayer } from "./layers/roaming";
import { GrowthLayer } from "./layers/growth";
import { LandmarksLayer } from "./layers/landmarks";
import { StatusLayer } from "./layers/status";
import { type GrowthPreview, nextGrowthPreview } from "./pasture";
import { loadTextures } from "./textures";
import { defaultToggles, type ToggleKey, type Toggles } from "./toggles";

export interface BadgeText {
  name: string;
  counts: string;
}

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
  private status: StatusLayer | null = null;
  private gatepost: GatepostLayer | null = null;
  private time = 0;
  private readonly layers: Updatable[] = [];
  private ready = false;
  private tick: ((ticker: Ticker) => void) | null = null;
  private current: SceneData;
  private viewSize: readonly [number, number] = [1600, 900];
  private readonly camera: Camera;
  private focus: FieldDef | null = null;

  constructor(
    readonly app: Application,
    data: SceneData,
  ) {
    this.current = data;
    this.toggles = defaultToggles();
    this.world.eventMode = "none";
    this.camera = new Camera(data.map.canvas);
  }

  /** The farm as drawn: the template, and the fields on its slots. */
  get data(): SceneData {
    return this.current;
  }

  get toggleState(): Toggles {
    return this.toggles;
  }

  /** The field in close-up, or null at the window. */
  get focused(): FieldDef | null {
    return this.focus;
  }

  /** Fields from the far ridge down to the foreground, left to right. */
  get tour(): FieldDef[] {
    return [...this.data.map.fields].sort(
      (a, b) => a.centre[1] - b.centre[1] || a.centre[0] - b.centre[0],
    );
  }

  badgeText(field: FieldDef): BadgeText {
    const state = this.data.state.fields[field.id];
    return {
      name: field.name,
      counts: `${state?.active ?? 0} active · ${state?.penned ?? 0} penned`,
    };
  }

  /** Move into one pasture, or back to the window with null. */
  lookAt(field: FieldDef | null): void {
    this.focus = field;
    this.status?.setFocus(field?.id ?? null);
    this.gatepost?.show(field, field ? this.badgeText(field).name : "");
    const canvas = this.data.map.canvas;
    this.camera.aim(field ? fieldPose(field, canvas) : overviewPose(canvas), !this.toggles.motion);
    this.frame();
  }

  get pasturePreview(): GrowthPreview {
    return this.growthPreview;
  }

  async load(): Promise<void> {
    const data = this.data;
    const textures = await loadTextures(data.sprites, data.map.background);
    this.clear();
    const props = new Container();
    props.sortableChildren = true;
    props.eventMode = "none";

    const background = new BackgroundLayer(data);
    const backlog = new BacklogLayer(this.data, textures);
    const pens = new PensLayer(this.data, props, textures);
    const roaming = new RoamingLayer(this.data, props, textures);
    const status = new StatusLayer(this.data, props, textures);
    const growth = new GrowthLayer(this.data, props, textures);
    const gatepost = new GatepostLayer(this.data, textures);
    this.growth = growth;
    this.backlog = backlog;
    this.status = status;
    this.gatepost = gatepost;
    new LandmarksLayer(this.data, props, textures);
    const counter = new CounterLayer(this.data);
    this.counter = counter;

    this.world.addChild(background.view);
    this.world.addChild(backlog.view);
    this.world.addChild(props);
    this.world.addChild(status.fogView);
    this.world.addChild(gatepost.view);
    this.world.addChild(background.foreground);
    this.world.addChild(counter.view);
    this.app.stage.addChild(this.world);

    this.layers.push(backlog, pens, roaming, status, growth);
    for (const layer of this.layers) layer.apply(this.toggles);
    backlog.update(0, 0);
    pens.update(0, 0);
    roaming.update(0, 0);
    status.update(0, 0);

    this.tick = (ticker) => {
      const dt = this.toggles.motion ? Math.min(ticker.deltaMS / 1000, 0.05) : 0;
      if (dt > 0) this.time += dt;
      for (const layer of this.layers) layer.update(dt, this.time);
      if (this.camera.moving) {
        this.camera.update(ticker.deltaMS / 1000);
        this.frame();
      }
    };
    this.app.ticker.add(this.tick);
    this.ready = true;
  }

  /**
   * Shows the same farm on another template, or on the one the state and
   * field count choose with null. The state is not touched. Fields move to
   * the slots of the new template, and any slot left over is open hill.
   */
  async useTemplate(id: string | null): Promise<void> {
    const next = sceneFor(this.current.state, this.current.sprites, id);
    this.ready = false;
    this.current = next;
    this.focus = null;
    this.camera.aim(overviewPose(next.map.canvas), true);
    await this.load();
    this.growth?.show(this.growthPreview);
    this.layout(this.viewSize[0], this.viewSize[1]);
  }

  /** Drops the layers of the farm being replaced. */
  private clear(): void {
    if (this.tick) this.app.ticker.remove(this.tick);
    this.tick = null;
    this.layers.length = 0;
    for (const child of this.world.removeChildren()) child.destroy({ children: true });
  }

  layout(viewWidth: number, viewHeight: number): void {
    this.viewSize = [viewWidth, viewHeight];
    const [designW, designH] = this.data.map.canvas;
    const fittedW = Math.max(1, Math.round(Math.min(viewWidth, (viewHeight * designW) / designH)));
    const fittedH = Math.max(1, Math.round((fittedW * designH) / designW));
    this.app.renderer.resize(fittedW, fittedH);
    this.frame();
  }

  pan(dx: number, dy: number): void {
    const scale = this.world.scale.x || 1;
    this.camera.pan(dx / scale, dy / scale, this.focus !== null);
    this.frame();
  }

  zoomAt(factor: number, clientX: number, clientY: number): void {
    this.camera.zoomAt(factor, this.clientToDesign(clientX, clientY), this.focus !== null);
    this.frame();
  }

  /** Places the world for the camera. */
  private frame(): void {
    const width = this.app.screen.width;
    this.pose(this.camera.pose, width);
    if (this.counter) this.counter.view.visible = !this.focus;
  }

  private pose(pose: Pose, width: number): void {
    const { scale, offset } = this.camera.transform(pose, width);
    this.world.scale.set(scale);
    this.world.position.set(offset[0], offset[1]);
    if (this.counter) this.counter.view.visible = !this.focus;
  }

  setToggle(key: ToggleKey, on: boolean): void {
    this.toggles = { ...this.toggles, [key]: on };
    for (const layer of this.layers) layer.apply(this.toggles);
  }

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
    const { width, height } = this.app.screen;
    const { scale, position } = this.world;
    return {
      x: rect.left + ((point[0] * scale.x + position.x) / width) * rect.width,
      y: rect.top + ((point[1] * scale.y + position.y) / height) * rect.height,
    };
  }

  clientToDesign(clientX: number, clientY: number): Point {
    const rect = this.app.canvas.getBoundingClientRect();
    const { width, height } = this.app.screen;
    const { scale, position } = this.world;
    return [
      (((clientX - rect.left) / rect.width) * width - position.x) / scale.x,
      (((clientY - rect.top) / rect.height) * height - position.y) / scale.y,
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
    const field = this.focus;
    this.prepareForEink(true);
    let frame: ReturnType<FarmScene["snapshot"]>;
    try {
      frame = this.snapshot(800, 450, false);
    } finally {
      this.prepareForEink(false);
    }
    const { pixels, width: w, height: h } = frame;
    const canvas = pixelsToCanvas(floydSteinberg(pixels, w, h), w, h);
    if (field) {
      const board = this.gatepost?.boardRect();
      if (board) {
        stampNameOnBoard(canvas, this.badgeText(field).name, this.designBoxToExport(board, 800));
      }
      return canvas;
    }
    const box = this.data.map.counter;
    stampBadge(canvas, counterLabel(this.data.state), this.designBoxToExport(box, 800));
    return canvas;
  }

  private designBoxToExport(
    box: { x: number; y: number; w: number; h: number },
    exportWidth: number,
  ): { x: number; y: number; w: number; h: number } {
    const pose = this.camera.target;
    const { scale, offset } = this.camera.transform(pose, exportWidth);
    return {
      x: box.x * scale + offset[0],
      y: box.y * scale + offset[1],
      w: box.w * scale,
      h: box.h * scale,
    };
  }

  private prepareForEink(on: boolean): void {
    this.backlog?.setEink(on);
    this.growth?.setEink(on);
    this.gatepost?.setEink(on);
  }

  /** Renders the active view at an exact size, then puts the screen back. */
  private snapshot(width: number, height: number, tags = true) {
    this.pose(this.camera.target, width);
    if (!tags) {
      if (this.counter) this.counter.view.visible = false;
    }
    try {
      return capturePixels(this.app.renderer, this.app.stage, width, height);
    } finally {
      this.frame();
    }
  }

  private assertReady(): void {
    if (!this.ready) throw new Error("The farm is still loading");
  }
}
