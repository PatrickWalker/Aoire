import { Container, RenderTexture, type Renderer } from "pixi.js";

export interface CaptureSize {
  designWidth: number;
  designHeight: number;
}

/**
 * Renders the farm in design coordinates into an exact pixel buffer.
 * The on-screen scale is restored before the call returns, so the view
 * does not flicker and the controls (they live outside the canvas) stay off
 * the frame.
 */
export function capturePixels(
  renderer: Renderer,
  world: Container,
  width: number,
  height: number,
  design: CaptureSize,
): { pixels: Uint8ClampedArray; width: number; height: number } {
  const texture = RenderTexture.create({
    width,
    height,
    resolution: 1,
  });
  const previous = {
    x: world.position.x,
    y: world.position.y,
    sx: world.scale.x,
    sy: world.scale.y,
  };
  world.position.set(0, 0);
  world.scale.set(width / design.designWidth, height / design.designHeight);
  renderer.render({
    container: world,
    target: texture,
    clear: true,
    clearColor: "#e6d5a8",
  });
  world.position.set(previous.x, previous.y);
  world.scale.set(previous.sx, previous.sy);

  const extracted = renderer.extract.pixels({ target: texture, resolution: 1 });
  texture.destroy(true);

  if (extracted.width !== width || extracted.height !== height) {
    throw new Error(
      `Expected a ${width}×${height} frame, received ${extracted.width}×${extracted.height}`,
    );
  }
  const needed = width * height * 4;
  const pixels =
    extracted.pixels.length === needed
      ? extracted.pixels
      : extracted.pixels.slice(0, needed);
  return { pixels, width, height };
}

export function pixelsToCanvas(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not open a 2D canvas");
  const copy = new Uint8ClampedArray(pixels);
  context.putImageData(new ImageData(copy, width, height), 0, 0);
  return canvas;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not encode PNG"));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, "image/png");
  });
}
