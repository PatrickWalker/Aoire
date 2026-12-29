/**
 * Horizontal camera for the glen. `x` is the left edge of the view in
 * panorama pixels. Drag moves it directly, a release glides, tilt drifts.
 */
export class PanCamera {
  x = 0;
  private velocity = 0; // panorama px per second
  private tilt = 0; // panorama px per second, from the device
  private glideTo: { from: number; to: number; t: number } | null = null;
  /** Reduced motion: no glide, no easing. */
  calm = false;

  constructor(private max: () => number) {}

  clamp(): void {
    this.x = Math.min(this.max(), Math.max(0, this.x));
  }

  get moving(): boolean {
    return Math.abs(this.velocity) > 4 || this.tilt !== 0 || this.glideTo !== null;
  }

  drag(dx: number): void {
    this.velocity = 0;
    this.glideTo = null;
    this.x -= dx;
    this.clamp();
  }

  fling(velocity: number): void {
    this.velocity = this.calm ? 0 : -velocity;
  }

  setTilt(speed: number): void {
    this.tilt = speed;
  }

  /** Eases to a new left edge, or jumps there when calm. */
  aim(x: number): void {
    const to = Math.min(this.max(), Math.max(0, x));
    this.velocity = 0;
    if (this.calm) {
      this.x = to;
      this.glideTo = null;
    } else {
      this.glideTo = { from: this.x, to, t: 0 };
    }
  }

  update(dt: number): void {
    if (this.glideTo) {
      const g = this.glideTo;
      g.t = Math.min(1, g.t + dt / 0.8);
      this.x = g.from + (g.to - g.from) * (g.t * g.t * (3 - 2 * g.t));
      if (g.t >= 1) this.glideTo = null;
    }
    if (Math.abs(this.velocity) > 4) {
      this.x += this.velocity * dt;
      this.velocity *= Math.exp(-dt * 4); // a short glide, about a third of a second
    } else {
      this.velocity = 0;
    }
    if (this.tilt) this.x += this.tilt * dt;
    const before = this.x;
    this.clamp();
    if (this.x !== before) this.velocity = 0;
  }
}
