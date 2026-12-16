import type { FieldState } from "../data/types";
import type { FarmScene } from "../scene/FarmScene";
import { growthPreviewLabel, pastureLine, pastureStage } from "../scene/pasture";
import { TOGGLE_KEYS, type ToggleKey } from "../scene/toggles";
import { downloadCanvas } from "../export/capture";

interface Inspected {
  id: string;
  name: string;
  centre: readonly [number, number];
}

export function mountOverlay(root: HTMLElement, scene: FarmScene): void {
  const controls = document.createElement("div");
  controls.className = "controls";

  const panel = document.createElement("div");
  panel.className = "panel";
  panel.hidden = true;

  for (const key of TOGGLE_KEYS) {
    panel.append(layerToggle(scene, key));
    if (key === "fog") panel.append(growthToggle(scene));
  }

  const bar = document.createElement("div");
  bar.className = "bar";

  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.textContent = "Aoire";
  chip.setAttribute("aria-expanded", "false");
  chip.setAttribute("aria-controls", "aoire-layers");
  panel.id = "aoire-layers";
  chip.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open;
    chip.setAttribute("aria-expanded", open ? "true" : "false");
  });

  const savePng = document.createElement("button");
  savePng.type = "button";
  savePng.textContent = "Save PNG";
  savePng.addEventListener("click", () => {
    void exportFrame(savePng, "Save PNG", async () => {
      await downloadCanvas(await scene.exportPng(), "aoire.png");
    });
  });

  const saveEink = document.createElement("button");
  saveEink.type = "button";
  saveEink.textContent = "E-ink";
  saveEink.title = "800×450 Spectra 6";
  saveEink.addEventListener("click", () => {
    void exportFrame(saveEink, "E-ink", async () => {
      await downloadCanvas(await scene.exportEink(), "aoire-eink.png");
    });
  });

  bar.append(chip, savePng, saveEink);
  controls.append(panel, bar);

  const card = document.createElement("aside");
  card.className = "card";
  card.hidden = true;
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  const heading = document.createElement("h2");
  const active = document.createElement("p");
  const penned = document.createElement("p");
  const pasture = document.createElement("p");
  const status = document.createElement("p");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "Close";
  card.append(eyebrow, heading, active, penned, pasture, status, close);

  let inspected: Inspected | null = null;

  const placeCard = () => {
    if (!inspected || card.hidden) return;
    const anchor = scene.designToClient(inspected.centre);
    const margin = 12;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    let x = anchor.x - width / 2;
    let y = anchor.y - height - 18;
    if (y < margin) y = anchor.y + 18;
    x = Math.min(Math.max(margin, x), window.innerWidth - width - margin);
    y = Math.min(Math.max(margin, y), window.innerHeight - height - margin);
    card.style.left = `${Math.round(x)}px`;
    card.style.top = `${Math.round(y)}px`;
  };

  const clear = () => {
    inspected = null;
    card.hidden = true;
  };

  close.addEventListener("click", clear);

  root.append(controls, card);

  scene.app.canvas.addEventListener("pointerdown", (event) => {
    const [x, y] = scene.clientToDesign(event.clientX, event.clientY);
    const field = scene.pick(x, y);
    if (!field || inspected?.id === field.id) {
      clear();
      return;
    }
    const state: FieldState | undefined = scene.data.state.fields[field.id];
    eyebrow.textContent = `Field ${field.id}`;
    heading.textContent = field.name;
    const sheep = state?.active ?? 0;
    active.textContent = sheep === 1 ? "1 active sheep" : `${sheep} active sheep`;
    const shipped = state?.penned ?? 0;
    penned.textContent =
      shipped === 1 ? "1 penned this week" : `${shipped} penned this week`;
    pasture.textContent = pastureLine(state);
    const flags = state?.status ?? [];
    const quiet = flags.length === 0 && pastureStage(state?.untended ?? 0) === "kept";
    status.hidden = flags.length === 0 && !quiet;
    status.textContent = flags.length > 0 ? flags.join(" · ") : "quiet";
    inspected = { id: field.id, name: field.name, centre: field.centre };
    card.hidden = false;
    placeCard();
  });

  window.addEventListener("resize", placeCard);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") clear();
  });
}

function layerToggle(scene: FarmScene, key: ToggleKey): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "toggle";
  const pressed = scene.toggleState[key];
  button.setAttribute("aria-pressed", pressed ? "true" : "false");
  const mark = document.createElement("span");
  mark.className = "mark";
  mark.setAttribute("aria-hidden", "true");
  button.append(mark, document.createTextNode(key));
  button.addEventListener("click", () => {
    const next = button.getAttribute("aria-pressed") !== "true";
    scene.setToggle(key, next);
    button.setAttribute("aria-pressed", next ? "true" : "false");
  });
  return button;
}

function growthToggle(scene: FarmScene): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "toggle";
  button.title = "Preview kept, slipping, or overgrown pasture";
  const mark = document.createElement("span");
  mark.className = "mark";
  mark.setAttribute("aria-hidden", "true");
  const label = document.createTextNode("");
  button.append(mark, label);

  const paint = () => {
    const preview = scene.pasturePreview;
    label.textContent = growthPreviewLabel(preview);
    const showing = preview !== "kept";
    button.setAttribute("aria-pressed", showing ? "true" : "false");
  };
  paint();
  button.addEventListener("click", () => {
    scene.cycleGrowth();
    paint();
  });
  return button;
}

async function exportFrame(
  button: HTMLButtonElement,
  label: string,
  run: () => Promise<void>,
): Promise<void> {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await run();
  } catch {
    button.textContent = "Try again";
    setTimeout(() => {
      button.textContent = label;
    }, 1600);
  } finally {
    button.disabled = false;
  }
}
