import type { Setting } from "siyuan";
import { titles } from "./settings/options";

type DetailID = "memo" | "move";
type Detail = { description: string; mount(): HTMLElement };
export type Details = Map<DetailID, Detail>;
const slots = new WeakMap<Setting, Details>();

export function collectDetails(setting: Setting) {
  const details: Details = new Map();
  slots.set(setting, details);
  return details;
}

// Mount native detail content lazily. Keep the same draft across page
// changes and off/on for the lifetime of this dialog.
export function addDetail(setting: Setting, id: DetailID, description: string, create: () => HTMLElement) {
  let enabled = false;
  let panel: HTMLDivElement | undefined;
  function update() {
    if (!panel?.isConnected) return;
    panel.inert = !enabled;
    panel.closest(".config-item")?.classList.toggle("fn__none", !enabled);
    if (enabled && !panel.firstChild) panel.append(create());
  }
  function mount() {
    panel = document.createElement("div");
    queueMicrotask(update);
    return panel;
  }
  const details = slots.get(setting);
  if (details) details.set(id, { description, mount });
  else setting.addItem({ title: titles[id], description, direction: "row", createActionElement: mount });
  return (value: boolean) => {
    enabled = value;
    update();
  };
}
