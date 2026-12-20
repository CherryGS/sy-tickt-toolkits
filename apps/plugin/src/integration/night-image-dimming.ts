import type { IEventBusMap, Plugin } from "siyuan";
import { NightImages, type Storage } from "../tools/night-image-dimming";

type Host = Pick<typeof import("siyuan"), "fetchSyncPost" | "showMessage">;

// Private writes have no abort parameter. Stop waiting on timeout or
// teardown, without assuming how the kernel will finish a late write.
function bounded<T>(operation: (signal: AbortSignal) => Promise<T>, lifetime: AbortSignal) {
  const request = new AbortController();
  const cancel = () => request.abort();
  const timer = setTimeout(cancel, 10_000);
  lifetime.addEventListener("abort", cancel);
  return new Promise<T>((resolve, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason));
    operation(request.signal).then(resolve, reject);
  }).finally(() => {
    clearTimeout(timer);
    lifetime.removeEventListener("abort", cancel);
  });
}

function privateStorage(plugin: Plugin, { fetchSyncPost, showMessage }: Host, lifetime: AbortSignal): Storage {
  return {
    async list(directory) {
      const path = `/data/storage/petal/${plugin.name}/${directory}`;
      const result = await bounded(signal =>
        fetchSyncPost("/api/file/readDir", { path }, undefined, false, signal), lifetime);
      if (result.code === 404 && result.msg === "path does not exist" && result.data === null) return new Set();
      if (result.code !== 0 || !Array.isArray(result.data)) throw new Error("Cannot list preferences");
      const files = new Set<string>();
      for (const entry of result.data) {
        if (typeof entry?.name !== "string" || typeof entry.isDir !== "boolean" ||
            typeof entry.isSymlink !== "boolean") throw new Error("Invalid directory entry");
        if (!entry.isDir && !entry.isSymlink) files.add(entry.name);
      }
      return files;
    },
    async write(path, present) {
      const result = await bounded(() =>
        present ? plugin.saveData(path, "1") : plugin.removeData(path), lifetime);
      if (result?.code !== 0) throw new Error("Unconfirmed preference change");
    },
    report: message => showMessage(message, 5000, "error"),
  };
}

type MenuEvent = CustomEvent<IEventBusMap["open-menu-image"]>;

export function connectNightImages(plugin: Plugin, host: Host) {
  const lifetime = new AbortController();
  const images = new NightImages(privateStorage(plugin, host, lifetime.signal),
    () => !window.siyuan.config?.readonly && !window.siyuan.isPublish);
  let active: { current: () => boolean; remove: () => void } | undefined;

  function openMenu({ detail: { menu, element } }: MenuEvent) {
    active?.remove();
    const action = images.action(element.querySelector("img"));
    if (!action) return;
    let button: HTMLElement | undefined;
    function remove() {
      button?.remove();
      if (active?.remove === remove) active = undefined;
    }
    active = { current: () => button?.isConnected !== false && action.current(), remove };
    menu.addItem({
      label: action.label,
      bind: element => { button = element; },
      click() {
        if (active?.remove !== remove) return;
        // SiYuan closes the menu only if the clicked button still has
        // its parent when the callback returns.
        active = undefined;
        action.apply();
      },
    });
  }

  const trackViewer = (event: Event) => images.trackViewer(event.target);
  const observer = new MutationObserver(changes => {
    if (active && !active.current()) active.remove();
    if (changes.some(change => change.type === "attributes" ||
        [...change.addedNodes, ...change.removedNodes].some(node =>
          node instanceof Element && (node.matches("img") || node.querySelector("img"))))) {
      images.render();
    }
  });
  observer.observe(document.documentElement, { attributeFilter: ["data-theme-mode"] });
  observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ["src"] });
  document.addEventListener("click", trackViewer, true);
  document.addEventListener("dblclick", trackViewer, true);
  plugin.eventBus.on("open-menu-image", openMenu);
  return () => {
    plugin.eventBus.off("open-menu-image", openMenu);
    document.removeEventListener("click", trackViewer, true);
    document.removeEventListener("dblclick", trackViewer, true);
    observer.disconnect();
    active?.remove();
    images.close();
    lifetime.abort();
  };
}
