import { t } from "../locale";
import type { Plugin } from "siyuan";
import { applyDestination, createSettings, readDestination, selectNotebooks } from "../tools/shorthand-settings";
import { addDetail } from "./tool-details";

type Host = Pick<typeof import("siyuan"), "fetchSyncPost" | "getFrontend" | "getBackend" | "showMessage">;
const file = "shorthand.json";

export function connectShorthandSettings(plugin: Plugin, host: Host) {
  const post = host.fetchSyncPost;
  const frontend = host.getFrontend();
  const writable = () => window.siyuan.config?.readonly === false && !window.siyuan.isPublish;
  if (!writable()) return;
  let active: AbortController | undefined;
  let show: ((value: boolean) => void) | undefined;
  function enable(value: boolean) {
    if (!!active === value) return;
    active?.abort();
    active = value ? new AbortController() : undefined;
    show?.(value);
  }

  const store = {
    async read() {
      // loadData can fall back to a stale session cache on read failure.
      // Only a missing file means no desktop destination has been published.
      const path = "/data/storage/petal/" + plugin.name + "/" + file;
      const result = await post("/api/file/getFile", { path }, undefined, false);
      if (result && typeof result === "object" && "code" in result && result.code === 404) return;
      return readDestination(result);
    },
    async notebooks() {
      const result = await post("/api/notebook/lsNotebooks", {}, undefined, false);
      if (result.code !== 0 || !Array.isArray(result.data?.notebooks)) throw new Error("Notebook list unavailable");
      return selectNotebooks(result.data.notebooks);
    },
  };

  if (["android", "ios", "harmony"].includes(host.getBackend())) {
    if (frontend !== "mobile") return;
    const key = plugin.name + ".shorthand.applied";
    // SiYuan serializes the returned lifecycle promises. The receipt lives
    // in local.json, which the workspace sync excludes on each device.
    const apply = () => !active || !writable() ? undefined : applyDestination({
      ...store,
      async lastApplied() {
        const result = await post("/api/storage/getLocalStorageVal", { key }, undefined, false);
        if (result.code !== 0 || (result.data !== null && typeof result.data !== "string")) {
          throw new Error("Cannot read local receipt");
        }
        return result.data;
      },
      async apply({ notebook, path }) {
        if (!active || !writable()) throw new Error("Inactive session");
        const patch = { shorthandSaveBox: notebook, shorthandSavePath: path };
        const result = await post("/api/setting/setFiletree", patch, undefined, false);
        if (result.code !== 0 || result.data?.shorthandSaveBox !== notebook ||
            result.data.shorthandSavePath !== path) throw new Error("Unconfirmed mobile setting");
        if (active && window.siyuan.config) Object.assign(window.siyuan.config.fileTree, patch);
      },
      async remember(val) {
        const result = await post("/api/storage/setLocalStorageVal", { key, val }, undefined, false);
        if (result.code !== 0) throw new Error("Cannot save local receipt");
      },
      report(message, error) {
        if (!active) return;
        // SiYuan renders messages as HTML. Notebook names are plain text.
        const text = document.createElement("span");
        text.textContent = message;
        host.showMessage(text.innerHTML, 5000, error ? "error" : "info");
      },
    });
    return { enable, apply };
  }

  if (frontend !== "desktop" && frontend !== "browser-desktop") return;
  show = addDetail(plugin.setting, "memo",
    t("保存后，每台启用此功能的手机都会在同步后覆盖一次闪念速记笔记本和路径，包括手机上新改的设置。关闭窗口会放弃未保存的更改。",
      "After syncing, each phone with this feature enabled will overwrite its quick note notebook and path once, including any recent edits on the phone. Closing this window discards unsaved changes."),
    () => createSettings({
      ...store,
      session: () => active?.signal,
      async dailyPath(notebook) {
        const result = await post("/api/notebook/getNotebookConf", { notebook }, undefined, false);
        if (result.code !== 0 || result.data?.box !== notebook) throw new Error("Notebook unavailable");
        const conf = result.data.conf;
        if (!conf?.dailyNoteTarget && conf?.dailyNoteSavePath && conf.dailyNoteSavePath !== "/") {
          return conf.dailyNoteSavePath;
        }
      },
      async save(destination) {
        if (!active || !writable()) throw new Error("Inactive session");
        if ((await plugin.saveData(file, destination))?.code !== 0) throw new Error("Unconfirmed save");
      },
    }));
  return { enable };
}
