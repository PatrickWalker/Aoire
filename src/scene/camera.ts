import type { FieldDef, Point } from "../data/types";

/** What the frame is looking at: a centre in design pixels and a zoom. */
export interface Pose {
  x: number;
  y: number;
  zoom: number;
}

const MARGIN = 1.22;
/** Close-up of a far slope needs more zoom than the old top-down fields. */
const MAX_ZOOM = 4.6;
const MIN_ZOOM = 1;
const OVERVIEW_MAX_ZOOM = 2.35;
const SECONDS = 0.8;

export function overviewPose(canvas: readonly [number, number]): Pose {
  return { x: canvas[0] / 2, y: canvas[1] / 2, zoom: 1 };
}

/** Frames one pasture closely, with a little hillside around it. */
export function fieldPose(field: FieldDef, canvas: readonly [number, number]): Pose {
  const [minX, minY, maxX, maxY] = field.bounds;
  const zoom = Math.min(
    MAX_ZOOM,
    canvas[0] / ((maxX - minX) * MARGIN),
    canvas[1] / ((maxY - minY) * MARGIN),
  );
  return clampPose(
    { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom: Math.max(1.35, zoom) },
    canvas,
  );
}

/** Keeps the frame on the painted picture. */
export function clampPose(pose: Pose, canvas: readonly [number, number]): Pose {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pose.zoom));
  const halfW = canvas[0] / zoom / 2;
  const halfH = canvas[1] / zoom / 2;
  return {
    x: Math.min(canvas[0] - halfW, Math.max(halfW, pose.x)),
    y: Math.min(canvas[1] - halfH, Math.max(halfH, pose.y)),
    zoom,
  };
}

/** Eases from wherever the view is now to a new pose. */
export class Camera {
  private from: Pose;
  private to: Pose;
  private current: Pose;
  private progress = 1;

  constructor(private readonly canvas: readonly [number, number]) {
    this.from = this.to = this.current = overviewPose(canvas);
  }

  get pose(): Pose {
    return this.current;
  }

  /** Where the view is heading. Exports use this, not a half-way frame. */
  get target(): Pose {
    return this.to;
  }

  get moving(): boolean {
    return this.progress < 1;
  }

  aim(pose: Pose, instant: boolean): void {
    this.from = this.current;
    this.to = clampPose(pose, this.canvas);
    this.progress = instant ? 1 : 0;
    if (instant) this.current = this.to;
  }

  /** Drag the window view. `dx`/`dy` are design pixels. */
  pan(dx: number, dy: number, closeUp: boolean): void {
    const maxZoom = closeUp ? MAX_ZOOM : OVERVIEW_MAX_ZOOM;
    const next = clampPose(
      {
        x: this.current.x - dx,
        y: this.current.y - dy,
        zoom: Math.min(maxZoom, this.current.zoom),
      },
      this.canvas,
    );
    this.from = this.to = this.current = next;
    this.progress = 1;
  }

  /** Zoom around a design point. Overview stays gentle; close-up can go closer. */
  zoomAt(factor: number, at: Point, closeUp: boolean): void {
    const maxZoom = closeUp ? MAX_ZOOM : OVERVIEW_MAX_ZOOM;
    const zoom = Math.min(maxZoom, Math.max(MIN_ZOOM, this.current.zoom * factor));
    const next = clampPose(
      {
        x: at[0] + (this.current.x - at[0]) * (this.current.zoom / zoom),
        y: at[1] + (this.current.y - at[1]) * (this.current.zoom / zoom),
        zoom,
      },
      this.canvas,
    );
    this.from = this.to = this.current = next;
    this.progress = 1;
  }

  update(seconds: number): void {
    if (!this.moving) return;
    this.progress = Math.min(1, this.progress + seconds / SECONDS);
    const t = this.progress;
    const ease = t * t * (3 - 2 * t);
    const mix = (a: number, b: number) => a + (b - a) * ease;
    this.current = clampPose(
      {
        x: mix(this.from.x, this.to.x),
        y: mix(this.from.y, this.to.y),
        zoom: mix(this.from.zoom, this.to.zoom),
      },
      this.canvas,
    );
  }

  /** Scale and offset that show `pose` in a frame `width` pixels wide. */
  transform(pose: Pose, width: number): { scale: number; offset: Point } {
    const base = width / this.canvas[0];
    const scale = base * pose.zoom;
    const height = this.canvas[1] * base;
    return { scale, offset: [width / 2 - pose.x * scale, height / 2 - pose.y * scale] };
  }
}
