import type { FieldDef, Point } from "../data/types";

/** What the frame is looking at: a centre in design pixels and a zoom. */
export interface Pose {
  x: number;
  y: number;
  zoom: number;
}

const MARGIN = 1.3;
/** Past this the painted background turns soft. */
const MAX_ZOOM = 2.7;
const SECONDS = 0.8;

export function overviewPose(canvas: readonly [number, number]): Pose {
  return { x: canvas[0] / 2, y: canvas[1] / 2, zoom: 1 };
}

/** Frames one field, leaving headroom at the top for its name tag. */
export function fieldPose(field: FieldDef, canvas: readonly [number, number]): Pose {
  const xs = field.polygon.map((point) => point[0]);
  const ys = field.polygon.map((point) => point[1]);
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  const zoom = Math.min(
    MAX_ZOOM,
    canvas[0] / ((maxX - minX) * MARGIN),
    canvas[1] / ((maxY - minY) * MARGIN),
  );
  const headroom = (canvas[1] / zoom) * 0.06;
  return clampPose({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 - headroom, zoom }, canvas);
}

/** Keeps the frame on the painted picture. */
function clampPose(pose: Pose, canvas: readonly [number, number]): Pose {
  const halfW = canvas[0] / pose.zoom / 2;
  const halfH = canvas[1] / pose.zoom / 2;
  return {
    x: Math.min(canvas[0] - halfW, Math.max(halfW, pose.x)),
    y: Math.min(canvas[1] - halfH, Math.max(halfH, pose.y)),
    zoom: pose.zoom,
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
    this.to = pose;
    this.progress = instant ? 1 : 0;
    if (instant) this.current = pose;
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
