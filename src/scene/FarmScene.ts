import { Application, Container, Graphics, Sprite, type Texture, type Ticker } from "pixi.js";
import { sceneFor } from "../data/load";
import { SOFT_CAP, foxNear } from "../data/shepherd";
import type { FarmState, FieldDef, Point, SceneData, Sheep } from "../data/types";
import { capturePixels, pixelsToCanvas } from "../export/capture";
import { floydSteinberg } from "../export/dither";
import { pointInPolygon, polygonArea } from "./geometry";
import { type GlenArt, type GlenField, loadGlen } from "./glen/manifest";
import { PanCamera } from "./glen/pan";
import { assignSlots, hash } from "./glen/slots";
import { startTilt } from "./glen/tilt";
import { type Walker, newWalker, stepWalker } from "./glen/wander";
import { type GrowthPreview, SLIP_AT, nextGrowthPreview, visibleUntended } from "./pasture";
import { defaultToggles, type ToggleKey, type Toggles } from "./toggles";

export interface BadgeText {
  name: string;
  counts: string;
}

/** One open piece of work, drifting in or near its flock's field. */
interface Actor {
  key: string;
  slot: GlenField;
  walker: Walker;
  deadline: boolean;
  sprite: Sprite;
  fox: Sprite | null;
}

interface Hold {
  id: string;
  parallax: number;
  holder: Container;
  ground: Container;
  actors: Container;
}

/**
 * One wide, pannable glen. Four parallax layers from public/glen, with the
 * farm's fields standing as flocks in glen fields. The farm state is drawn
 * as it is: nothing here changes it.
 */
export class FarmScene {
  private toggles: Toggles = defaultToggles();
  private growthPreview: GrowthPreview = "written";
  private current: SceneData;
  private art: GlenArt | null = null;
  private holds: Hold[] = [];
  private readonly stage = new Container();
  private cam = new PanCamera(() => this.maxCam());
  private view: readonly [number, number] = [1, 1];
  private placed = new Map<string, GlenField>();
  private walkers = new Map<string, Walker>();
  private actors: Actor[] = [];
  private fogs: { sprite: Sprite; base: number; seed: number }[] = [];
  private busy = 0;
  private time = 0;
  private tick: ((ticker: Ticker) => void) | null = null;
  private requested: string | null = null;
  private focus: FieldDef | null = null;
  private stopTilt: (() => void) | null = null;
  private ready = false;

  constructor(
    readonly app: Application,
    data: SceneData,
  ) {
    this.current = data;
    this.cam.calm = !this.toggles.motion;
    this.app.stage.addChild(this.stage);
  }

  get data(): SceneData {
    return this.current;
  }

  get toggleState(): Toggles {
    return this.toggles;
  }

  /** The field last stepped to, or null. The glen has no close-up. */
  get focused(): FieldDef | null {
    return this.focus;
  }

  get pasturePreview(): GrowthPreview {
    return this.growthPreview;
  }

  /** Fields from left to right along the valley, then any with no glen field. */
  get tour(): FieldDef[] {
    const x = (field: FieldDef) => this.placed.get(field.id)?.centroid[0] ?? Number.POSITIVE_INFINITY;
    return [...this.current.map.fields].sort((a, b) => x(a) - x(b) || a.order - b.order);
  }

  badgeText(field: FieldDef): BadgeText {
    const state = this.current.state.fields[field.id];
    return { name: field.name, counts: `${state?.active ?? 0} active · ${state?.penned ?? 0} penned` };
  }

  async load(): Promise<void> {
    this.art = await loadGlen();
    const art = this.art;
    for (const layer of art.manifest.layers) {
      const holder = new Container();
      const ground = new Container();
      const actors = new Container();
      actors.sortableChildren = true;
      holder.addChild(new Sprite(art.layers.get(layer.id)!), ground, actors);
      this.stage.addChild(holder);
      this.holds.push({ id: layer.id, parallax: layer.parallax, holder, ground, actors });
    }
    this.populate();
    this.tick = (ticker) => this.update(ticker.deltaMS / 1000);
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout(...this.view);
  }

  private hold(id: string): Hold {
    return this.holds.find((hold) => hold.id === id) ?? this.holds[this.holds.length - 1];
  }

  /** Draws flocks, lone sheep, condition, the gate and the collie from the state. */
  private populate(): void {
    const art = this.art!;
    const { manifest } = art;
    for (const hold of this.holds) {
      for (const child of [...hold.ground.removeChildren(), ...hold.actors.removeChildren()]) {
        child.destroy({ children: true });
      }
    }
    this.actors = [];
    this.fogs = [];

    const { state, map } = this.current;
    this.placed = assignSlots(map.fields, state.fields, manifest.fields);

    const live = new Set<string>();
    let total = 0;
    for (const field of map.fields) {
      const slot = this.placed.get(field.id);
      const info = state.fields[field.id];
      if (!slot || !info) continue;
      const hold = this.hold(slot.layer);
      const k = slot.scale;

      this.drawCondition(hold, field.id, slot, visibleUntended(info, this.growthPreview), info.status.includes("fog"));

      const flock = new Sprite(art.flocks[Math.floor(hash(field.id) * art.flocks.length) % art.flocks.length]);
      fit(flock, manifest.sprites.flock.displayWidth * k, manifest.sprites.flock.anchor);
      flock.position.set(slot.anchor[0], slot.anchor[1]);
      flock.zIndex = slot.anchor[1];
      hold.actors.addChild(flock);

      const sheep: readonly (Sheep | null)[] = info.sheep ?? Array.from({ length: Math.min(info.active, SOFT_CAP) }, () => null);
      sheep.forEach((one, index) => {
        const key = `${field.id}:${one?.id ?? `#${index}`}`;
        live.add(key);
        let walker = this.walkers.get(key);
        if (!walker) {
          walker = newWalker(key, slot.polygon, slot.anchor);
          this.walkers.set(key, walker);
        }
        const sprite = new Sprite(art.sheep.idle);
        const fox = one && one.deadline && foxNear(one) ? new Sprite(art.fox) : null;
        if (fox) fit(fox, manifest.sprites.fox.displayWidth * k, manifest.sprites.fox.anchor);
        hold.actors.addChild(sprite);
        if (fox) hold.actors.addChild(fox);
        this.actors.push({ key, slot, walker, deadline: fox !== null, sprite, fox });
        total++;
      });
    }
    for (const key of this.walkers.keys()) if (!live.has(key)) this.walkers.delete(key);
    // A few sheep out is calm; a lot is busier. Nothing is written on the glen.
    this.busy = Math.min(1, Math.max(0, (total - 4) / 16));

    const near = this.hold(manifest.gate.layer);
    const gate = new Sprite(art.gate);
    fit(gate, manifest.sprites.gate.displayWidth * manifest.gate.scale, manifest.sprites.gate.anchor);
    gate.position.set(manifest.gate.x, manifest.gate.y);
    gate.zIndex = manifest.gate.y;
    near.actors.addChild(gate);
    if (art.collie && manifest.collie) {
      const collie = new Sprite(art.collie);
      fit(collie, manifest.sprites.collie.displayWidth * manifest.collie.scale, manifest.sprites.collie.anchor);
      collie.position.set(manifest.collie.x, manifest.collie.y);
      collie.zIndex = manifest.collie.y;
      this.hold(manifest.collie.layer).actors.addChild(collie);
    }
    this.syncActors();
  }

  /** Fog and overgrowth, kept inside the field. */
  private drawCondition(hold: Hold, id: string, slot: GlenField, untended: number, fog: boolean): void {
    const art = this.art!;
    const grown = untended >= SLIP_AT;
    if (!grown && !fog) return;
    const sprites = art.manifest.sprites;
    const patch = new Container();
    const mask = new Graphics().poly(slot.polygon.flatMap((p) => [p[0], p[1]])).fill(0xffffff);
    patch.addChild(mask);
    patch.mask = mask;

    if (grown) {
      // Stronger neglect: more patches, bigger and fuller. Past OVERGROWN_AT they crowd in.
      const t = Math.min(1, (untended - SLIP_AT) / (1 - SLIP_AT));
      const count = 1 + Math.floor(t * 3.99);
      for (let i = 0; i < count; i++) {
        const sprite = new Sprite(art.overgrowth);
        fit(sprite, sprites.overgrowth.displayWidth * slot.scale * (0.55 + 0.55 * t), sprites.overgrowth.anchor);
        const at = i === 0 ? slot.anchor : spot(`${id}og${i}`, slot);
        sprite.position.set(at[0], at[1]);
        sprite.alpha = 0.55 + 0.45 * t;
        patch.addChild(sprite);
      }
    }
    if (fog) {
      const sprite = new Sprite(art.fog);
      fit(sprite, sprites.fog.displayWidth * slot.scale, sprites.fog.anchor);
      sprite.position.set(slot.centroid[0], slot.centroid[1]);
      sprite.alpha = 0.9;
      sprite.visible = this.toggles.fog;
      patch.addChild(sprite);
      this.fogs.push({ sprite, base: slot.centroid[0], seed: hash(id) * 6.28 });
    }
    hold.ground.addChild(patch);
  }

  private syncActors(): void {
    const art = this.art!;
    const sprites = art.manifest.sprites;
    for (const actor of this.actors) {
      const { walker, slot, sprite, fox } = actor;
      const texture: Texture = art.sheep[walker.mode];
      if (sprite.texture !== texture) sprite.texture = texture;
      fit(sprite, sprites.sheep.displayWidth * slot.scale, sprites.sheep.anchor, walker.dir);
      const bob = walker.mode === "walk" ? Math.sin(this.time * 6 + walker.x) * 1.2 * slot.scale : 0;
      sprite.position.set(walker.x, walker.y + bob);
      sprite.zIndex = walker.y;
      if (fox) {
        // The art faces left; the fox stays just behind the sheep.
        fit(fox, sprites.fox.displayWidth * slot.scale, sprites.fox.anchor, walker.dir);
        fox.position.set(walker.x - walker.dir * sprites.sheep.displayWidth * slot.scale * 0.7, walker.y);
        fox.zIndex = walker.y;
        fox.visible = this.toggles.fox;
      }
    }
  }

  private update(seconds: number): void {
    const dt = Math.min(seconds, 0.05);
    const still = !this.toggles.motion;
    if (!still) this.time += dt;
    for (const actor of this.actors) {
      stepWalker(actor.walker, dt, actor.slot.polygon, actor.slot.scale, this.busy, still);
    }
    for (const fog of this.fogs) fog.sprite.x = fog.base + (still ? 0 : Math.sin(this.time * 0.15 + fog.seed) * 14);
    this.syncActors();
    if (this.cam.moving) {
      this.cam.update(dt);
      this.place();
    }
  }

  // ---- camera ----------------------------------------------------------

  /** Pixels of screen per panorama pixel: fills the height, never stretches. */
  private fitScale(width = this.view[0], height = this.view[1]): number {
    const { panorama } = this.art?.manifest ?? { panorama: { width: 4280, height: 1200 } };
    // Taller than the glen: fit the height. Wider than it can fill: fit the width.
    return Math.max(height / panorama.height, width / panorama.width);
  }

  /** The furthest the left edge can go with the foreground still covering the view. */
  private maxCam(width = this.view[0], height = this.view[1]): number {
    const panorama = this.art?.manifest.panorama ?? { width: 4280, height: 1200 };
    return Math.max(0, panorama.width - width / this.fitScale(width, height));
  }

  private place(width = this.view[0], height = this.view[1]): void {
    if (!this.art) return;
    const s = this.fitScale(width, height);
    const top = height - this.art.manifest.panorama.height * s;
    this.cam.clamp();
    for (const hold of this.holds) {
      hold.holder.scale.set(s);
      hold.holder.position.set(-this.cam.x * hold.parallax * s, top);
    }
  }

  layout(viewWidth: number, viewHeight: number): void {
    this.view = [Math.max(1, viewWidth), Math.max(1, viewHeight)];
    this.app.renderer.resize(this.view[0], this.view[1]);
    this.place();
  }

  /** A finger or mouse dragging by this many screen pixels. */
  drag(dx: number): void {
    this.cam.drag(dx / this.fitScale());
    this.place();
  }

  /** Let go at this speed, in screen pixels per second. */
  fling(velocity: number): void {
    this.cam.fling(velocity / this.fitScale());
  }

  /** Turns the head to a field. No zoom: the glen is always the whole picture. */
  lookAt(field: FieldDef | null, pan = true): void {
    this.focus = field;
    if (!pan) return;
    const slot = field ? this.placed.get(field.id) : undefined;
    if (!slot) return;
    const p = this.hold(slot.layer).parallax;
    this.cam.aim((slot.centroid[0] - this.view[0] / (2 * this.fitScale())) / p);
  }

  /** Starts tilt-to-pan. Call from a tap. Resolves to whether it is on. */
  async enableTilt(): Promise<boolean> {
    if (this.stopTilt) return true;
    this.stopTilt = await startTilt((speed) => this.cam.setTilt(this.toggles.motion ? speed : 0));
    return this.stopTilt !== null;
  }

  disableTilt(): void {
    this.stopTilt?.();
    this.stopTilt = null;
  }

  // ---- picking ---------------------------------------------------------

  /** The farm field under a screen point, from the glen field it stands in. */
  pick(clientX: number, clientY: number): FieldDef | null {
    const rect = this.app.canvas.getBoundingClientRect();
    const s = this.fitScale();
    const y = (clientY - rect.top - (this.view[1] - this.art!.manifest.panorama.height * s)) / s;
    let best: FieldDef | null = null;
    let bestArea = Number.POSITIVE_INFINITY;
    for (const field of this.current.map.fields) {
      const slot = this.placed.get(field.id);
      if (!slot) continue;
      const x = (clientX - rect.left) / s + this.cam.x * this.hold(slot.layer).parallax;
      if (!pointInPolygon(x, y, slot.polygon)) continue;
      const area = polygonArea(slot.polygon);
      if (area < bestArea) {
        best = field;
        bestArea = area;
      }
    }
    return best;
  }

  /** Where a field stands on screen, for placing its card. */
  clientPointOf(field: FieldDef): { x: number; y: number } | null {
    const slot = this.placed.get(field.id);
    if (!slot || !this.art) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const s = this.fitScale();
    const top = this.view[1] - this.art.manifest.panorama.height * s;
    return {
      x: rect.left + (slot.centroid[0] - this.cam.x * this.hold(slot.layer).parallax) * s,
      y: rect.top + top + slot.centroid[1] * s,
    };
  }

  // ---- state -----------------------------------------------------------

  setToggle(key: ToggleKey, on: boolean): void {
    this.toggles = { ...this.toggles, [key]: on };
    if (key === "motion") {
      this.cam.calm = !on;
      if (!on) this.cam.setTilt(0);
    }
    for (const fog of this.fogs) fog.sprite.visible = this.toggles.fog;
    this.syncActors();
  }

  cycleGrowth(): GrowthPreview {
    this.growthPreview = nextGrowthPreview(this.growthPreview);
    this.populate();
    return this.growthPreview;
  }

  /** Shows the same farm on another template's field list, or the automatic one with null. */
  async useTemplate(id: string | null): Promise<void> {
    this.requested = id;
    this.current = sceneFor(this.current.state, this.current.sprites, id);
    this.populate();
  }

  /** Draws a changed farm, such as after a sheep is added. The view stays where it is. */
  async setFarm(state: FarmState, focusId?: string): Promise<void> {
    this.current = sceneFor(state, this.current.sprites, this.requested);
    this.focus = focusId ? (this.current.map.fields.find((field) => field.id === focusId) ?? null) : this.focus;
    if (this.ready) this.populate();
  }

  // ---- export ----------------------------------------------------------

  async exportPng(): Promise<HTMLCanvasElement> {
    this.assertReady();
    const [width, height] = this.view;
    return pixelsToCanvas(...pixelTriple(capturePixels(this.app.renderer, this.stage, width, height)));
  }

  async exportEink(): Promise<HTMLCanvasElement> {
    this.assertReady();
    try {
      this.place(800, 450);
      const { pixels, width, height } = capturePixels(this.app.renderer, this.stage, 800, 450);
      return pixelsToCanvas(floydSteinberg(pixels, width, height), width, height);
    } finally {
      this.place();
    }
  }

  private assertReady(): void {
    if (!this.ready) throw new Error("The farm is still loading");
  }
}

function pixelTriple(frame: { pixels: Uint8ClampedArray; width: number; height: number }): [Uint8ClampedArray, number, number] {
  return [frame.pixels, frame.width, frame.height];
}

/** Sizes a sprite to a drawn width, anchors it, and faces it. The art faces left. */
function fit(sprite: Sprite, width: number, anchor: readonly [number, number], dir: 1 | -1 = -1): void {
  const k = width / sprite.texture.width;
  sprite.anchor.set(anchor[0], anchor[1]);
  sprite.scale.set(dir === 1 ? -k : k, k);
}

/** A repeatable point inside a field. */
function spot(seed: string, slot: GlenField): Point {
  const xs = slot.polygon.map((p) => p[0]);
  const ys = slot.polygon.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  for (let i = 0; i < 16; i++) {
    const x = x0 + hash(`${seed}x${i}`) * (Math.max(...xs) - x0);
    const y = y0 + hash(`${seed}y${i}`) * (Math.max(...ys) - y0);
    if (pointInPolygon(x, y, slot.polygon)) return [x, y];
  }
  return slot.anchor;
}
