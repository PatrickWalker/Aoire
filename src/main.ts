import { Application } from "pixi.js";
import { loadSceneData, readFarmState } from "./data/load";
import { loadRegistry } from "./data/registrySync";
import { loadFarm } from "./data/sync";
import { FarmScene } from "./scene/FarmScene";
import "./style.css";
import { mountOverlay } from "./ui/overlay";

async function main(): Promise<void> {
  const stage = document.querySelector<HTMLElement>("#stage");
  const overlay = document.querySelector<HTMLElement>("#overlay");
  if (!stage || !overlay) throw new Error("Aoire is missing its page shell");

  // ?template=valley previews another template without touching the state.
  const requested = new URLSearchParams(window.location.search).get("template");
  const [loaded, storedRegistry] = await Promise.all([loadFarm(), loadRegistry()]);
  let registry = storedRegistry;
  let raw: unknown = loaded.state ?? undefined;
  let data;
  try {
    data = loadSceneData(requested, raw, registry);
  } catch (error) {
    // A stored copy that no longer fits the templates must not blank the farm.
    console.warn("Stored farm state was not usable; showing the sample", error);
    registry = null;
    raw = undefined;
    data = loadSceneData(requested);
  }
  const base = readFarmState(raw);
  const app = new Application();
  await app.init({
    width: data.map.canvas[0],
    height: data.map.canvas[1],
    background: "#e6d5a8",
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: "webgl",
  });
  app.stage.eventMode = "none";
  app.canvas.setAttribute("aria-label", "Aoire hillside. Click a field to step out into it.");
  stage.append(app.canvas);

  const scene = new FarmScene(app, data);
  await scene.load();
  const fit = () => scene.layout(window.innerWidth, window.innerHeight);
  fit();
  window.addEventListener("resize", fit);
  mountOverlay(overlay, scene, { base, registry });
}

// An installed Aoire opens straight to the shell. Not in dev, where it would
// hold on to stale modules.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "The farm could not start";
  const note = document.createElement("p");
  note.className = "boot-error";
  note.textContent = message;
  document.body.append(note);
  console.error(error);
});
