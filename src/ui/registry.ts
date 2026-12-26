import { maxCapacity } from "../data/load";
import {
  NAME_MAX,
  NOTE_MAX,
  addField,
  archiveField,
  cleanName,
  cleanNote,
  composeFarm,
  editField,
  freePlace,
  restoreField,
  seedRegistry,
  type Registry,
} from "../data/registry";
import { saveRegistry } from "../data/registrySync";
import type { FarmState } from "../data/types";
import type { FarmScene } from "../scene/FarmScene";

/** What the registry edits: the farm state as written, and the registry laid over it. */
export interface Farm {
  base: FarmState;
  registry: Registry | null;
}

const NEXT = "next";

/**
 * The Land Registry: add a field, name it, give it a note, or return one to
 * open hill. Edits redraw the hillside at once and are then stored apart from
 * the farm state, so a sheep count and a field's name never overwrite each other.
 */
export function landRegistry(
  scene: FarmScene,
  farm: Farm,
  redrawn: () => void,
  visit: (id: string) => void,
): { button: HTMLButtonElement; dialog: HTMLElement; isOpen: () => boolean; close: () => void } {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Land Registry";
  button.title = "Add, name, or return fields to open hill";
  button.setAttribute("aria-haspopup", "dialog");

  const dialog = document.createElement("section");
  dialog.className = "registry";
  dialog.hidden = true;
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "registry-title");

  let message = "";
  let busy = false;

  const working = (): Registry => farm.registry ?? seedRegistry(scene.data.state, scene.data.map);

  const open = () => {
    dialog.hidden = false;
    render();
    dialog.querySelector<HTMLElement>("input, button")?.focus();
  };
  const close = () => {
    dialog.hidden = true;
    button.focus();
  };
  button.addEventListener("click", () => (dialog.hidden ? open() : close()));

  /** Draws `next` at once, then stores it. */
  const commit = async (next: Registry, focusId: string | undefined, said: string) => {
    if (busy) return;
    busy = true;
    const before = farm.registry;
    try {
      farm.registry = next;
      await scene.setFarm(composeFarm(farm.base, next), focusId);
    } catch (error) {
      farm.registry = before;
      message = error instanceof Error ? error.message : "That could not be drawn";
      busy = false;
      render();
      return;
    }
    redrawn();
    message = said;
    render();
    const result = await saveRegistry(next);
    if (result.kind === "conflict") {
      // Someone else changed the registry first: draw theirs rather than clobber it.
      farm.registry = result.registry;
      try {
        await scene.setFarm(composeFarm(farm.base, result.registry));
        redrawn();
      } catch {
        // Keep what is drawn; the stored copy is the one that matters.
      }
      message = "The registry changed somewhere else, so that edit was not kept. Showing the latest.";
    } else if (result.kind === "local") {
      message = `${said} Kept on this device only.`;
    }
    busy = false;
    render();
  };

  const render = () => {
    const registry = working();
    const capacity = maxCapacity();
    const sections = scene.data.template.sections;
    const perSection = Math.max(1, Math.floor(scene.data.template.capacity / sections));
    dialog.replaceChildren();

    const head = document.createElement("header");
    const title = document.createElement("h2");
    title.id = "registry-title";
    title.textContent = "Land Registry";
    const count = document.createElement("p");
    count.className = "registry-count";
    count.textContent = `${registry.fields.length} of ${capacity} pastures walled`;
    const done = document.createElement("button");
    done.type = "button";
    done.className = "close";
    done.textContent = "Close";
    done.addEventListener("click", close);
    head.append(title, count, done);

    const note = document.createElement("p");
    note.className = "registry-message";
    note.setAttribute("role", "status");
    note.textContent = message;

    dialog.append(head, addForm(registry, capacity, sections, perSection), note);

    const list = document.createElement("ul");
    list.className = "registry-list";
    const fields = [...registry.fields].sort((a, b) => a.place - b.place);
    for (const field of fields) list.append(fieldRow(registry, field.id, sections, perSection));
    if (fields.length === 0) {
      const empty = document.createElement("li");
      empty.className = "registry-empty";
      empty.textContent = "All open hill. Add a field to wall off a pasture.";
      list.append(empty);
    }
    dialog.append(list);

    if (registry.archived.length > 0) {
      const heading = document.createElement("h3");
      heading.textContent = "Returned to open hill";
      const kept = document.createElement("ul");
      kept.className = "registry-list";
      for (const old of registry.archived) {
        const row = document.createElement("li");
        row.className = "registry-row";
        const label = document.createElement("span");
        label.className = "registry-name";
        label.textContent = old.name;
        const restore = rowButton("Wall off again", () => {
          const place = freePlace(registry, old.place, old.place + 1) ?? freePlace(registry, 0, capacity);
          if (place === null) {
            message = "Every pasture is walled. Return one to open hill first.";
            render();
            return;
          }
          void commit(restoreField(registry, old.id, place), old.id, `${old.name} is back.`);
        });
        row.append(label, restore);
        kept.append(row);
      }
      dialog.append(heading, kept);
    }
  };

  const addForm = (registry: Registry, capacity: number, sections: number, perSection: number) => {
    const form = document.createElement("form");
    form.className = "registry-add";
    const name = textInput("Field name", "Name", NAME_MAX);
    const noteInput = textInput("Short note or theme (optional)", "Note", NOTE_MAX);
    form.append(name.label, noteInput.label);

    let where: HTMLSelectElement | null = null;
    if (sections > 1) {
      where = document.createElement("select");
      where.setAttribute("aria-label", "Valley section");
      where.append(new Option("Next free pasture", NEXT));
      for (let section = 0; section < sections; section++) {
        const free = perSection - registry.fields.filter(
          (field) => Math.floor(field.place / perSection) === section,
        ).length;
        const option = new Option(`Section ${section + 1} \u00b7 ${free} free`, String(section));
        option.disabled = free <= 0;
        where.append(option);
      }
      form.append(where);
    }

    const add = document.createElement("button");
    add.type = "submit";
    add.textContent = "Add field";
    add.disabled = busy || registry.fields.length >= capacity;
    form.append(add);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const choice = where?.value ?? NEXT;
      const place =
        choice === NEXT
          ? freePlace(registry, 0, capacity)
          : freePlace(registry, Number(choice) * perSection, (Number(choice) + 1) * perSection);
      if (place === null) {
        message = "No free pasture there.";
        render();
        return;
      }
      try {
        const clean = cleanName(name.input.value);
        const { registry: next, id } = addField(registry, farm.base, {
          name: clean,
          note: cleanNote(noteInput.input.value),
          place,
        });
        void commit(next, id, `${clean} is walled off.`);
      } catch (error) {
        message = error instanceof Error ? error.message : "That field could not be added";
        render();
      }
    });
    return form;
  };

  const fieldRow = (registry: Registry, id: string, sections: number, perSection: number) => {
    const field = registry.fields.find((entry) => entry.id === id);
    const row = document.createElement("li");
    row.className = "registry-row";
    if (!field) return row;
    const name = textInput(`Name of ${field.name}`, "Name", NAME_MAX);
    name.input.value = field.name;
    const noteInput = textInput(`Note for ${field.name}`, "Note", NOTE_MAX);
    noteInput.input.value = field.note ?? "";
    const where = document.createElement("span");
    where.className = "registry-where";
    where.textContent = sections > 1 ? `Section ${Math.floor(field.place / perSection) + 1}` : "";

    const save = rowButton("Save", () => {
      try {
        const next = editField(registry, id, {
          name: name.input.value,
          note: cleanNote(noteInput.input.value),
        });
        void commit(next, undefined, "Saved.");
      } catch (error) {
        message = error instanceof Error ? error.message : "That could not be saved";
        render();
      }
    });
    const go = rowButton("Visit", () => {
      close();
      visit(id);
    });
    const retire = rowButton("Return to hill", () => {
      void commit(archiveField(registry, id), undefined, `${field.name} is open hill again.`);
    });
    row.append(name.label, noteInput.label, where, save, go, retire);
    return row;
  };

  return { button, dialog, isOpen: () => !dialog.hidden, close };
}

function textInput(
  label: string,
  placeholder: string,
  max: number,
): { label: HTMLLabelElement; input: HTMLInputElement } {
  const wrap = document.createElement("label");
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = max;
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  input.autocomplete = "off";
  wrap.append(input);
  return { label: wrap, input };
}

function rowButton(text: string, run: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.addEventListener("click", run);
  return button;
}
