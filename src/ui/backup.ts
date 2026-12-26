import { loadSceneData } from "../data/load";
import { seedRegistry } from "../data/registry";
import { saveRegistry } from "../data/registrySync";
import { onSyncStatus, saveFarm, type SyncStatus } from "../data/sync";
import type { FarmScene } from "../scene/FarmScene";

const STATUS_TEXT: Record<SyncStatus, string> = {
  synced: "saved to the farm",
  saving: "saving\u2026",
  offline: "offline \u00b7 kept on this device",
  local: "this device only",
};

/** Quiet sync status plus a JSON export/import escape hatch for the panel. */
export function backupSection(scene: FarmScene): HTMLElement {
  const section = document.createElement("div");
  section.className = "backup";

  const status = document.createElement("p");
  status.className = "backup-status";
  status.setAttribute("role", "status");
  onSyncStatus((next) => {
    status.textContent = STATUS_TEXT[next];
  });

  const message = document.createElement("p");
  message.className = "backup-status";
  message.setAttribute("role", "status");

  const exportButton = row("Export JSON", () => {
    const blob = new Blob([JSON.stringify(scene.data.state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aoire-farm.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.hidden = true;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    void importFile(file, message);
  });
  const importButton = row("Import JSON", () => input.click());

  section.append(status, exportButton, importButton, message, input);
  return section;
}

async function importFile(file: File, message: HTMLElement): Promise<void> {
  try {
    const raw: unknown = JSON.parse(await file.text());
    // Reads the file against the templates before anything is saved.
    const imported = loadSceneData(null, raw);
    message.textContent = "importing\u2026";
    const stored = await saveFarm(raw, "import");
    // The file's fields become the registry too, or the old list would win.
    await saveRegistry(seedRegistry(imported.state, imported.map), true);
    message.textContent = stored ? "imported" : "imported on this device only";
    setTimeout(() => window.location.reload(), 400);
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : "that file could not be read";
  }
}

function row(text: string, run: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "toggle";
  button.textContent = text;
  button.addEventListener("click", run);
  return button;
}
