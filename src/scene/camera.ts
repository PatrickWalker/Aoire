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

/** What the camera looks through, and the hillside it can travel along. */
export interface Frame {
  /** The 16:9 frame, in design pixels. */
  view: readonly [number, number];
  /** The whole hillside, one frame wide per valley section. */
  world: readonly [number, number];
}

/** One valley section, filling the frame. */
export function overviewPose(frame: Frame, section = 0): Pose {
  return clampPose(
    { x: frame.view[0] * (section + 0.5), y: frame.view[1] / 2, zoom: 1 },
    frame,
  );
}

/** Which valley section the middle of the frame is over. */
export function sectionAt(pose: Pose, frame: Frame): number {
  const sections = Math.max(1, Math.round(frame.world[0] / frame.view[0]));
  return Math.min(sections - 1, Math.max(0, Math.floor(pose.x / frame.view[0])));
}

/** Frames one pasture closely, with a little hillside around it. */
export function fieldPose(field: FieldDef, frame: Frame): Pose {
  const canvas = frame.view;
  const [minX, minY, maxX, maxY] = field.bounds;
  const zoom = Math.min(
    MAX_ZOOM,
    canvas[0] / ((maxX - minX) * MARGIN),
    canvas[1] / ((maxY - minY) * MARGIN),
  );
  return clampPose(
    { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom: Math.max(1.35, zoom) },
    frame,
  );
}

/** Keeps the frame on the painted picture. */
export function clampPose(pose: Pose, frame: Frame): Pose {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pose.zoom));
  const halfW = frame.view[0] / zoom / 2;
  const halfH = frame.view[1] / zoom / 2;
  return {
    x: Math.min(frame.world[0] - halfW, Math.max(halfW, pose.x)),
    y: Math.min(frame.world[1] - halfH, Math.max(halfH, pose.y)),
    zoom,
  };
}

/** Eases from wherever the view is now to a new pose. */
export class Camera {
  private from: Pose;
  private to: Pose;
  private current: Pose;
  private progress = 1;

  constructor(private readonly frame: Frame) {
    this.from = this.to = this.current = overviewPose(frame);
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
    this.to = clampPose(pose, this.frame);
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
      this.frame,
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
      this.frame,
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
      this.frame,
    );
  }

  /** Scale and offset that show `pose` in a frame `width` pixels wide. */
  transform(pose: Pose, width: number): { scale: number; offset: Point } {
    const base = width / this.frame.view[0];
    const scale = base * pose.zoom;
    const height = this.frame.view[1] * base;
    return { scale, offset: [width / 2 - pose.x * scale, height / 2 - pose.y * scale] };
  }
}
