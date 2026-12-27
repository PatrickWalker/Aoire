import { templateChoices } from "../data/load";
import type { FieldDef, FieldState } from "../data/types";
import type { FarmScene } from "../scene/FarmScene";

import { growthPreviewLabel, pastureLine, pastureStage } from "../scene/pasture";
import { TOGGLE_KEYS, type ToggleKey } from "../scene/toggles";
import { downloadCanvas } from "../export/capture";
import { backupSection } from "./backup";
import { landRegistry, type Farm } from "./registry";
import { shepherding } from "./shepherd";

interface Inspected {
  id: string;
  name: string;
  centre: readonly [number, number];
}

const WINDOW_LABEL = "Aoire hillside. Click a field to step out into it.";
const TAP_SLOP = 10;
const SWIPE = 48;

export function mountOverlay(root: HTMLElement, scene: FarmScene, farm: Farm): void {
  const controls = document.createElement("div");
  controls.className = "controls";

  const panel = document.createElement("div");
  panel.className = "panel";
  panel.hidden = true;

  for (const key of TOGGLE_KEYS) {
    panel.append(layerToggle(scene, key));
    if (key === "fog") panel.append(growthToggle(scene));
  }
  panel.append(backupSection(scene));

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

  const evening = document.createElement("button");
  evening.type = "button";
  evening.textContent = "Evening round";
  evening.title = "Step out into the first pasture";
  evening.addEventListener("click", () => view(scene.tour[0]));

  const nav = document.createElement("div");
  nav.className = "bar";
  nav.hidden = true;
  nav.append(
    navButton("‹ Prev", "Previous field", () => step(-1)),
    navButton("To the window", "Back to the window view", () => view(null)),
    navButton("Next ›", "Next field", () => step(1)),
  );

  const sectionBar = document.createElement("div");
  sectionBar.className = "bar sections";
  sectionBar.setAttribute("role", "group");
  sectionBar.setAttribute("aria-label", "Valley sections");
  let painted = "";
  const paintSections = () => {
    const count = scene.sections;
    const here = scene.section;
    const key = `${count}:${here}:${scene.focused ? "in" : "out"}`;
    if (key === painted) return;
    painted = key;
    sectionBar.hidden = count < 2 || scene.focused !== null;
    sectionBar.replaceChildren(
      navButton("\u2039", "Section to the left", () => scene.lookAtSection(-1, true)),
    );
    for (let section = 0; section < count; section++) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "section-dot";
      dot.textContent = String(section + 1);
      dot.title = `Valley section ${section + 1}`;
      dot.setAttribute("aria-label", `Valley section ${section + 1} of ${count}`);
      dot.setAttribute("aria-pressed", section === here ? "true" : "false");
      dot.addEventListener("click", () => scene.lookAtSection(section));
      sectionBar.append(dot);
    }
    sectionBar.append(navButton("\u203a", "Section to the right", () => scene.lookAtSection(1, true)));
  };
  scene.app.ticker.add(paintSections);

  const closeUp = document.createElement("button");
  closeUp.type = "button";
  closeUp.className = "toggle";
  closeUp.setAttribute("aria-pressed", "false");
  const closeUpMark = document.createElement("span");
  closeUpMark.className = "mark";
  closeUpMark.setAttribute("aria-hidden", "true");
  closeUp.append(closeUpMark, document.createTextNode("out in the field"));
  closeUp.addEventListener("click", () => view(scene.focused ? null : lastViewed));
  panel.append(closeUp);

  let lastViewed: FieldDef = scene.tour[0];

  const view = (field: FieldDef | null) => {
    clear();
    if (field) lastViewed = field;
    scene.lookAt(field);
    nav.hidden = !field;
    closeUp.setAttribute("aria-pressed", field ? "true" : "false");
    const badge = field && scene.badgeText(field);
    scene.app.canvas.setAttribute(
      "aria-label",
      badge
        ? `Out in the field, ${badge.name}: ${badge.counts}. Arrow keys step between fields.`
        : WINDOW_LABEL,
    );
  };

  const buildTemplates = () =>
    templateControl(scene, async (id) => {
      clear();
      await scene.useTemplate(id);
      view(null);
      lastViewed = scene.tour[0] ?? lastViewed;
      evening.hidden = scene.tour.length === 0;
      painted = "";
    });
  let templates = buildTemplates();
  panel.append(templates);

  // Called once the Land Registry has redrawn the hillside.
  const redrawn = () => {
    clear();
    nav.hidden = true;
    closeUp.setAttribute("aria-pressed", "false");
    scene.app.canvas.setAttribute("aria-label", WINDOW_LABEL);
    lastViewed = scene.tour[0] ?? lastViewed;
    evening.hidden = scene.tour.length === 0;
    const fresh = buildTemplates();
    templates.replaceWith(fresh);
    templates = fresh;
    painted = "";
  };
  const registry = landRegistry(scene, farm, redrawn, (id) => {
    const field = scene.tour.find((entry) => entry.id === id);
    if (field) view(field);
  });

  // Shepherding redraws the pasture, then steps back out into it.
  const shepherd = shepherding(scene, farm, (focusId) => {
    redrawn();
    const field = focusId ? scene.tour.find((entry) => entry.id === focusId) : undefined;
    if (field) view(field);
  });

  const step = (by: number) => {
    const current = scene.focused;
    if (!current) return;
    const tour = scene.tour;
    const index = tour.findIndex((field) => field.id === current.id);
    view(tour[(index + by + tour.length) % tour.length]);
  };

  bar.append(chip, evening, shepherd.addButton, registry.button, shepherd.ridgeButton, savePng, saveEink);
  controls.append(panel, nav, sectionBar, bar);

  const card = document.createElement("aside");
  card.className = "card";
  card.hidden = true;
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  const heading = document.createElement("h2");
  const aside = document.createElement("p");
  aside.className = "note";
  const active = document.createElement("p");
  const penned = document.createElement("p");
  const pasture = document.createElement("p");
  const status = document.createElement("p");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "Close";
  const shepherdField = document.createElement("button");
  shepherdField.type = "button";
  shepherdField.textContent = "Shepherd";
  shepherdField.title = "Add, bring home, or let go of sheep in this field";
  shepherdField.setAttribute("aria-haspopup", "dialog");
  shepherdField.addEventListener("click", () => {
    if (!inspected) return;
    const id = inspected.id;
    clear();
    shepherd.open(id);
  });
  card.append(eyebrow, heading, aside, active, penned, pasture, status, shepherdField, close);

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

  root.append(controls, card, registry.dialog, shepherd.dialog, shepherd.addDialog);

  let press: { id: number; x: number; y: number; lastX: number; lastY: number; dragged: boolean } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number } | null = null;

  scene.app.canvas.addEventListener("pointerdown", (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
      press = null;
      return;
    }
    if (!event.isPrimary || event.button !== 0) return;
    press = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      dragged: false,
    };
    scene.app.canvas.setPointerCapture(event.pointerId);
  });

  scene.app.canvas.addEventListener("pointermove", (event) => {
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.distance > 0) {
        scene.zoomAt(distance / pinch.distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      pinch.distance = distance;
      return;
    }
    if (!press || press.id !== event.pointerId) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    if (!press.dragged && Math.hypot(dx, dy) <= TAP_SLOP) return;
    press.dragged = true;
    scene.pan(event.clientX - press.lastX, event.clientY - press.lastY);
    press.lastX = event.clientX;
    press.lastY = event.clientY;
  });

  const endPointer = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
  };

  scene.app.canvas.addEventListener("pointercancel", (event) => {
    endPointer(event);
    press = null;
  });

  scene.app.canvas.addEventListener("pointerup", (event) => {
    endPointer(event);
    if (!press || press.id !== event.pointerId) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    const dragged = press.dragged;
    press = null;
    if (dragged || Math.hypot(dx, dy) > TAP_SLOP) {
      if (!scene.focused && Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy) && Math.hypot(dx, dy) < 80) {
        // A short sideways flick still counts as looking, not a field tap.
      }
      return;
    }

    const [x, y] = scene.clientToDesign(event.clientX, event.clientY);
    const field = scene.pick(x, y);
    if (!field) {
      clear();
      return;
    }
    if (scene.focused?.id !== field.id) {
      view(field);
      return;
    }
    if (inspected?.id === field.id) {
      clear();
      return;
    }
    const state: FieldState | undefined = scene.data.state.fields[field.id];
    eyebrow.textContent = field.id;
    heading.textContent = field.name;
    aside.textContent = state?.note ?? "";
    aside.hidden = !state?.note;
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

  scene.app.canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        // A sideways scroll turns the head along the valley.
        scene.pan(-event.deltaX, 0);
        return;
      }
      const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
      scene.zoomAt(factor, event.clientX, event.clientY);
    },
    { passive: false },
  );

  window.addEventListener("resize", placeCard);
  window.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape" && shepherd.isOpen()) {
      shepherd.close();
      return;
    }
    if (event.key === "Escape" && registry.isOpen()) {
      registry.close();
      return;
    }
    // Typing a name must not step through the fields.
    const target = event.target;
    if (
      registry.isOpen() ||
      shepherd.isOpen() ||
      (target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)))
    ) {
      return;
    }
    if (event.key === "Escape") {
      if (!card.hidden) clear();
      else if (scene.focused) view(null);
    } else if (scene.focused && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    } else if (!scene.focused && scene.sections > 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      scene.lookAtSection(event.key === "ArrowLeft" ? -1 : 1, true);
    }
  });
}

function navButton(text: string, title: string, run: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.title = title;
  button.setAttribute("aria-label", title);
  button.addEventListener("click", run);
  return button;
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
  button.append(mark, document.createTextNode(key === "fog" ? "mist" : key));
  button.addEventListener("click", () => {
    const next = button.getAttribute("aria-pressed") !== "true";
    scene.setToggle(key, next);
    button.setAttribute("aria-pressed", next ? "true" : "false");
  });
  return button;
}

/**
 * Previews each template with the same fields. It does not change the state.
 * The choice is kept in the address as ?template=, so a reload shows it again.
 */
function templateControl(
  scene: FarmScene,
  choose: (id: string | null) => Promise<void>,
): HTMLElement {
  const group = document.createElement("div");
  group.className = "templates";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Farm template");
  const heading = document.createElement("p");
  heading.className = "templates-label";
  heading.textContent = "template";
  group.append(heading);

  let requested = new URLSearchParams(window.location.search).get("template");
  const rows = new Map<string | null, HTMLButtonElement>();
  const paint = () => {
    const showing = scene.data.template;
    const previewing = requested !== null && showing.id === requested;
    for (const [id, button] of rows) {
      const on = id === null ? !previewing : previewing && id === showing.id;
      button.setAttribute("aria-pressed", on ? "true" : "false");
    }
    const auto = rows.get(null)?.lastChild;
    if (auto) {
      auto.textContent = previewing ? "automatic" : `automatic \u00b7 ${showing.title.toLowerCase()}`;
    }
  };

  const add = (id: string | null, text: string, title: string, fits: boolean) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toggle";
    button.title = title;
    button.disabled = !fits;
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.setAttribute("aria-hidden", "true");
    button.append(mark, document.createTextNode(text));
    button.addEventListener("click", () => {
      if (button.disabled) return;
      requested = id;
      const url = new URL(window.location.href);
      if (id) url.searchParams.set("template", id);
      else url.searchParams.delete("template");
      window.history.replaceState(null, "", url);
      void choose(id).then(paint);
    });
    rows.set(id, button);
    group.append(button);
  };

  add(null, "automatic", "Follow the state, or the number of fields", true);
  for (const choice of templateChoices(scene.data.state)) {
    add(
      choice.id,
      `${choice.title.toLowerCase()} \u00b7 ${choice.capacity}`,
      choice.fits
        ? `Preview the ${choice.title} template`
        : `${choice.title} has room for ${choice.capacity} fields`,
      choice.fits,
    );
  }
  paint();
  return group;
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
