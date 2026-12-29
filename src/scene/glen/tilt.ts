/** Tilt-to-pan. Optional: nothing here runs until a person taps for it. */

interface PermissionedEvent {
  requestPermission?: () => Promise<"granted" | "denied">;
}

const DEAD_ZONE = 6; // degrees of tilt that count as level
const MAX_TILT = 30;
const SPEED = 7; // panorama px per second, per degree past the dead zone

/** True where tilt could work: a touch device that has the API at all. */
export function tiltAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "DeviceOrientationEvent" in window &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

/**
 * Asks (on iOS) and starts listening. Call from a tap. Resolves to a stop
 * function, or null when permission is refused or the API is unavailable.
 */
export async function startTilt(onSpeed: (pxPerSecond: number) => void): Promise<(() => void) | null> {
  if (!tiltAvailable()) return null;
  const Event = window.DeviceOrientationEvent as unknown as PermissionedEvent;
  if (typeof Event.requestPermission === "function") {
    try {
      if ((await Event.requestPermission()) !== "granted") return null;
    } catch {
      return null;
    }
  }
  const listener = (event: DeviceOrientationEvent) => {
    const angle = window.screen.orientation?.angle ?? 0;
    const raw =
      angle === 90 ? event.beta : angle === 270 ? -(event.beta ?? 0) : angle === 180 ? -(event.gamma ?? 0) : event.gamma;
    if (raw === null || raw === undefined || Number.isNaN(raw)) return;
    const over = Math.min(MAX_TILT, Math.abs(raw)) - DEAD_ZONE;
    onSpeed(over > 0 ? Math.sign(raw) * over * SPEED : 0);
  };
  window.addEventListener("deviceorientation", listener);
  return () => {
    window.removeEventListener("deviceorientation", listener);
    onSpeed(0);
  };
}
