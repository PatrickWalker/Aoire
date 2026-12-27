import { drawnFarm } from "../data/registry";
import {
  HOME_MAX,
  HORIZON_MAX,
  NOTE_MAX,
  SOFT_CAP,
  TITLE_MAX,
  WHY_MAX,
  addSheep,
  deadlineLabel,
  foxNear,
  letGo,
  moveToRidge,
  penSheep,
  pullIntoPasture,
  setStuck,
  shepherded,
  tendField,
  today,
} from "../data/shepherd";
import { saveFarm } from "../data/sync";
import type { FarmState, Sheep } from "../data/types";
import type { FarmScene } from "../scene/FarmScene";
import type { Farm } from "./registry";

type Place = string | "ridge";

/**
 * Shepherding: add a sheep, then bring it home, free it from the mud, move it
 * between a pasture and the upper ridge, or let it go. The pasture is redrawn
 * at once, and the farm state is stored with the same optimistic save the rest
 * of the app uses.
 */
export function shepherding(
  scene: FarmScene,
  farm: Farm,
  redrawn: (focusId?: string) => void,
): {
  ridgeButton: HTMLButtonElement;
  addButton: HTMLButtonElement;
  dialog: HTMLElement;
  addDialog: HTMLElement;
  open: (place: Place) => void;
  openAdd: (preferred?: string | null) => void;
  isOpen: () => boolean;
  close: () => void;
} {
  const ridgeButton = document.createElement("button");
  ridgeButton.type = "button";
  ridgeButton.textContent = "Ridge";
  ridgeButton.title = "Sheep waiting on the upper open ridge";
  ridgeButton.setAttribute("aria-haspopup", "dialog");

  const dialog = document.createElement("section");
  dialog.className = "registry shepherd";
  dialog.hidden = true;
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "shepherd-title");

  let place: Place = "ridge";
  let message = "";
  let busy = false;
  let opener: HTMLElement | null = null;

  const open = (where: Place) => {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    place = where;
    message = "";
    dialog.hidden = false;
    render();
    dialog.querySelector<HTMLElement>("input")?.focus();
  };
  const close = () => {
    const wasAdd = !addDialog.hidden;
    dialog.hidden = true;
    addDialog.hidden = true;
    (opener ?? (wasAdd ? addButton : ridgeButton)).focus();
  };
  ridgeButton.addEventListener("click", () => (dialog.hidden ? open("ridge") : close()));

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.textContent = "Add a sheep";
  addButton.title = "Add a sheep to a field or the open ridge";
  addButton.setAttribute("aria-haspopup", "dialog");

  const addDialog = document.createElement("section");
  addDialog.className = "registry shepherd add-sheep";
  addDialog.hidden = true;
  addDialog.setAttribute("role", "dialog");
  addDialog.setAttribute("aria-modal", "true");
  addDialog.setAttribute("aria-labelledby", "add-sheep-title");

  let addPreferred: string | null = null;
  let addMessage = "";

  const openAdd = (preferred?: string | null) => {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    addPreferred = preferred ?? scene.focused?.id ?? null;
    addMessage = "";
    addDialog.hidden = false;
    renderAdd();
    addDialog.querySelector<HTMLElement>("select, input")?.focus();
  };
  const closeAdd = () => {
    addDialog.hidden = true;
    (opener ?? addButton).focus();
  };
  addButton.addEventListener("click", () => (addDialog.hidden ? openAdd(scene.focused?.id ?? null) : closeAdd()));

  /** The farm as the scene has it, with the registry's fields laid over the stored state. */
  const working = (): FarmState => drawnFarm(farm.base, farm.registry);

  /** Runs one change, draws it at once, then stores it. */
  const apply = async (change: (state: FarmState) => FarmState, said: string, focusId?: string) => {
    if (busy) return;
    busy = true;
    const before = farm.base;
    try {
      const current = working();
      const next = change(current);
      // Only the fields that changed go back into the stored state: the
      // registry's names and places stay in the registry, and an archived
      // field keeps what it had.
      const fields = { ...before.fields };
      for (const [id, field] of Object.entries(next.fields)) {
        if (field === current.fields[id]) continue;
        const { active, penned, untended, status, sheep } = field;
        const kept = { ...before.fields[id], active, penned, untended, status };
        if (sheep) Object.assign(kept, { sheep });
        fields[id] = kept;
      }
      farm.base = { ...before, fields };
      if (next.ridge !== current.ridge) {
        if (next.ridge && next.ridge.length) farm.base.ridge = next.ridge;
        else delete farm.base.ridge;
      }
      await scene.setFarm(working(), focusId);
    } catch (error) {
      farm.base = before;
      message = error instanceof Error ? error.message : "That could not be done";
      addMessage = message;
      busy = false;
      if (!dialog.hidden) render();
      if (!addDialog.hidden) renderAdd();
      return;
    }
    redrawn(focusId);
    message = said;
    addMessage = said;
    busy = false;
    if (!dialog.hidden) render();
    if (!addDialog.hidden) renderAdd();
    const stored = await saveFarm(farm.base);
    if (!stored) {
      message = `${said} Kept on this device only.`;
      addMessage = message;
      if (!dialog.hidden) render();
      if (!addDialog.hidden) renderAdd();
    }
  };

  const fail = (error: unknown) => {
    message = error instanceof Error ? error.message : "That could not be done";
    addMessage = message;
    if (!dialog.hidden) render();
    if (!addDialog.hidden) renderAdd();
  };

  const renderAdd = () => {
    const state = working();
    const fields = scene.data.map.fields;
    addDialog.replaceChildren();

    const head = document.createElement("header");
    const title = document.createElement("h2");
    title.id = "add-sheep-title";
    title.textContent = "Add a sheep";
    const count = document.createElement("p");
    count.className = "registry-count";
    count.textContent = "Choose the field it belongs in";
    const done = document.createElement("button");
    done.type = "button";
    done.className = "close";
    done.textContent = "Close";
    done.addEventListener("click", closeAdd);
    head.append(title, count, done);
    addDialog.append(head);

    const status = document.createElement("p");
    status.className = "registry-message";
    status.setAttribute("role", "status");
    status.textContent = addMessage;
    addDialog.append(status);

    const form = document.createElement("form");
    form.className = "registry-add";

    const fieldWrap = document.createElement("label");
    fieldWrap.append(document.createTextNode("Field"));
    const pick = document.createElement("select");
    pick.setAttribute("aria-label", "Field");
    const preferred =
      addPreferred && fields.some((entry) => entry.id === addPreferred)
        ? addPreferred
        : (fields[0]?.id ?? "ridge");
    for (const entry of fields) {
      const out = state.fields[entry.id]?.sheep?.length ?? state.fields[entry.id]?.active ?? 0;
      const option = new Option(`${entry.name} · ${out} out`, entry.id);
      option.selected = entry.id === preferred;
      pick.append(option);
    }
    const ridge = new Option("Open ridge", "ridge");
    ridge.selected = preferred === "ridge";
    pick.append(ridge);
    fieldWrap.append(pick);

    const titleField = input("Title", "What is the sheep?", TITLE_MAX);
    titleField.label.prepend(document.createTextNode("Title"));
    const home = input("What home looks like", "Home looks like\u2026", HOME_MAX);
    home.label.prepend(document.createTextNode("Home"));
    const date = document.createElement("input");
    date.type = "date";
    date.min = today();
    date.setAttribute("aria-label", "Real deadline date (optional)");
    const dateWrap = document.createElement("label");
    dateWrap.append(document.createTextNode("Fox date (optional)"), date);
    const why = input("Why the deadline is real", "Why it is real (needed with a date)", WHY_MAX);
    why.label.prepend(document.createTextNode("Why the date is real"));
    const horizon = input("Rough horizon (optional)", "Rough horizon, e.g. this season", HORIZON_MAX);
    horizon.label.prepend(document.createTextNode("Horizon (optional)"));
    form.append(fieldWrap, titleField.label, home.label, dateWrap, why.label, horizon.label);

    const actions = document.createElement("div");
    actions.className = "add-actions";
    const add = document.createElement("button");
    add.type = "submit";
    add.textContent = "Add a sheep";
    add.disabled = busy;
    actions.append(add);
    form.append(actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const deadline = date.value ? { date: date.value, why: why.input.value } : undefined;
        if (!date.value && why.input.value.trim()) {
          throw new Error("A reason needs a date. Leave both empty for no deadline.");
        }
        const target = pick.value === "ridge" ? "ridge" : { field: pick.value };
        addPreferred = pick.value;
        const probe = addSheep(working(), target, {
          title: titleField.input.value,
          home: home.input.value,
          deadline,
          horizon: horizon.input.value,
        });
        const where = probe.placed === "ridge" ? "waits on the ridge" : "is out in the field";
        const stay = scene.focused?.id;
        void apply(
          (current) =>
            addSheep(current, target, {
              title: titleField.input.value,
              home: home.input.value,
              deadline,
              horizon: horizon.input.value,
            }).state,
          `${probe.sheep.title} ${where}.`,
          stay,
        );
      } catch (error) {
        fail(error);
      }
    });
    addDialog.append(form);
  };

  const render = () => {
    const state = working();
    const field = place === "ridge" ? undefined : scene.data.map.fields.find((entry) => entry.id === place);
    if (place !== "ridge" && !field) place = "ridge";
    const sheep: readonly Sheep[] =
      place === "ridge"
        ? (state.ridge ?? [])
        : shepherdedSheep(state, place);
    dialog.replaceChildren();

    const head = document.createElement("header");
    const title = document.createElement("h2");
    title.id = "shepherd-title";
    title.textContent = field ? field.name : "The upper ridge";
    const count = document.createElement("p");
    count.className = "registry-count";
    count.textContent = field
      ? `${sheep.length} of ${SOFT_CAP} sheep out`
      : `${sheep.length} waiting, uncounted`;
    const done = document.createElement("button");
    done.type = "button";
    done.className = "close";
    done.textContent = "Close";
    done.addEventListener("click", close);
    head.append(title, count, done);
    dialog.append(head);

    const status = document.createElement("p");
    status.className = "registry-message";
    status.setAttribute("role", "status");
    status.textContent = message;
    dialog.append(status);

    if (field) {
      const tend = button("Tend field", () => {
        void apply((s) => tendField(s, field.id), `${field.name} is tended.`, field.id);
      });
      const bar = document.createElement("div");
      bar.className = "registry-add";
      const grass = state.fields[field.id]?.untended ?? 0;
      const mist = state.fields[field.id]?.status.includes("fog") ?? false;
      tend.disabled = busy || (grass === 0 && !mist);
      tend.title = "Cut back the overgrowth and lift the mist";
      bar.append(tend);
      dialog.append(bar);
    }

    dialog.append(addForm(field?.id ?? null, sheep.length));

    const list = document.createElement("ul");
    list.className = "registry-list";
    for (const entry of sheep) list.append(row(entry, field?.id ?? null, state));
    if (sheep.length === 0) {
      const empty = document.createElement("li");
      empty.className = "registry-empty";
      empty.textContent = field ? "Nothing out here. Add a sheep above." : "The ridge is quiet.";
      list.append(empty);
    }
    dialog.append(list);
  };

  const addForm = (fieldId: string | null, out: number) => {
    const form = document.createElement("form");
    form.className = "registry-add";
    const title = input("Title", "What is the sheep?", TITLE_MAX);
    const home = input("What home looks like", "Home looks like\u2026", HOME_MAX);
    const date = document.createElement("input");
    date.type = "date";
    date.min = today();
    date.setAttribute("aria-label", "Real deadline date (optional)");
    const why = input("Why the deadline is real", "Why it is real (needed with a date)", WHY_MAX);
    const horizon = input("Rough horizon (optional)", "Rough horizon, e.g. this season", HORIZON_MAX);
    const dateWrap = document.createElement("label");
    dateWrap.append(date);
    form.append(title.label, home.label, dateWrap, why.label, horizon.label);

    const add = document.createElement("button");
    add.type = "submit";
    const full = fieldId !== null && out >= SOFT_CAP;
    add.textContent = full ? "Add to the ridge" : "Add sheep";
    add.title = full ? `${SOFT_CAP} are already out, so this one waits on the ridge` : "";
    add.disabled = busy;
    form.append(add);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const deadline = date.value ? { date: date.value, why: why.input.value } : undefined;
        if (!date.value && why.input.value.trim()) throw new Error("A reason needs a date. Leave both empty for no deadline.");
        const probe = addSheep(working(), fieldId === null ? "ridge" : { field: fieldId }, {
          title: title.input.value,
          home: home.input.value,
          deadline,
          horizon: horizon.input.value,
        });
        const where = probe.placed === "ridge" ? "waits on the ridge" : "is out in the field";
        void apply(
          (state) =>
            addSheep(state, fieldId === null ? "ridge" : { field: fieldId }, {
              title: title.input.value,
              home: home.input.value,
              deadline,
              horizon: horizon.input.value,
            }).state,
          `${probe.sheep.title} ${where}.`,
          fieldId ?? undefined,
        );
      } catch (error) {
        fail(error);
      }
    });
    return form;
  };

  const row = (sheep: Sheep, fieldId: string | null, state: FarmState) => {
    const li = document.createElement("li");
    li.className = "registry-row shepherd-row";

    const text = document.createElement("div");
    text.className = "shepherd-text";
    const name = document.createElement("strong");
    name.textContent = sheep.title;
    const home = document.createElement("span");
    home.textContent = `Home: ${sheep.home}`;
    text.append(name, home);
    if (sheep.deadline) {
      const fox = document.createElement("span");
      fox.className = foxNear(sheep) ? "shepherd-fox" : "";
      fox.textContent = `${foxNear(sheep) ? "Fox \u00b7 " : ""}${deadlineLabel(sheep.deadline)} (${sheep.deadline.date}) \u00b7 ${sheep.deadline.why}`;
      text.append(fox);
    }
    if (sheep.horizon) {
      const horizon = document.createElement("span");
      horizon.textContent = `Horizon: ${sheep.horizon}`;
      text.append(horizon);
    }
    if (sheep.stuck) {
      const mud = document.createElement("span");
      mud.textContent = sheep.stuck.note ? `Stuck in the mud: ${sheep.stuck.note}` : "Stuck in the mud";
      text.append(mud);
    }
    li.append(text);

    const actions = document.createElement("div");
    actions.className = "shepherd-actions";
    const said = (what: string) => `${sheep.title} ${what}.`;

    if (fieldId) {
      actions.append(
        button("Bring home", () => void apply((s) => penSheep(s, fieldId, sheep.id), said("is home in the pen"), fieldId)),
      );
      if (sheep.stuck) {
        actions.append(
          button("Free from mud", () => void apply((s) => setStuck(s, fieldId, sheep.id, null), said("is out of the mud"), fieldId)),
        );
      } else {
        const note = input("What is in the way (optional)", "What is in the way?", NOTE_MAX);
        const stuck = button("Stuck in mud", () => {
          void apply((s) => setStuck(s, fieldId, sheep.id, { note: note.input.value }), said("is stuck in the mud"), fieldId);
        });
        actions.append(note.label, stuck);
      }
      actions.append(
        button("To the ridge", () => void apply((s) => moveToRidge(s, fieldId, sheep.id), said("is up on the ridge"), fieldId)),
      );
    } else {
      const fields = scene.data.map.fields;
      const pick = document.createElement("select");
      pick.setAttribute("aria-label", `Pasture for ${sheep.title}`);
      const preferred = scene.focused?.id ?? fields[0]?.id;
      for (const entry of fields) {
        const count = state.fields[entry.id]?.sheep?.length ?? state.fields[entry.id]?.active ?? 0;
        const option = new Option(`${entry.name} \u00b7 ${count} out`, entry.id);
        option.selected = entry.id === preferred;
        pick.append(option);
      }
      const pull = button("Pull into pasture", () => {
        const target = pick.value;
        if (!target) return;
        void apply((s) => pullIntoPasture(s, target, sheep.id), said("is out in the pasture"), target);
      });
      pull.disabled = fields.length === 0;
      actions.append(pick, pull);
    }
    actions.append(
      button("Let go", () => void apply((s) => letGo(s, fieldId ?? "ridge", sheep.id), said("is let go. That is allowed."), fieldId ?? undefined)),
    );
    li.append(actions);
    return li;
  };

  return {
    ridgeButton,
    addButton,
    dialog,
    addDialog,
    open,
    openAdd,
    isOpen: () => !dialog.hidden || !addDialog.hidden,
    close,
  };
}

/** A field that is still a plain count shows unnamed sheep until one is touched. */
function shepherdedSheep(state: FarmState, id: string): readonly Sheep[] {
  const field = state.fields[id];
  return field ? (shepherded(field, id).sheep ?? []) : [];
}

function input(label: string, placeholder: string, max: number): { label: HTMLLabelElement; input: HTMLInputElement } {
  const wrap = document.createElement("label");
  const field = document.createElement("input");
  field.type = "text";
  field.maxLength = max;
  field.placeholder = placeholder;
  field.setAttribute("aria-label", label);
  field.autocomplete = "off";
  wrap.append(field);
  return { label: wrap, input: field };
}

function button(text: string, run: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = text;
  el.addEventListener("click", run);
  return el;
}
