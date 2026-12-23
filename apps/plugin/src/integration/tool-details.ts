import type { Setting } from "siyuan";

// SiYuan creates each row afresh on open. Mount its controls lazily, then
// keep the same draft across off/on while this dialog remains open.
export function addDetail(setting: Setting, title: string, description: string, create: () => HTMLElement) {
  let enabled = false;
  let panel: HTMLDivElement | undefined;
  function update() {
    if (!panel?.isConnected) return;
    panel.inert = !enabled;
    panel.closest(".config-item")?.classList.toggle("fn__none", !enabled);
    if (enabled && !panel.firstChild) panel.append(create());
  }
  setting.addItem({
    title, description, direction: "row",
    createActionElement() {
      panel = document.createElement("div");
      // The surrounding native row is inserted after this callback returns.
      queueMicrotask(update);
      return panel;
    },
  });
  return (value: boolean) => {
    enabled = value;
    update();
  };
}
