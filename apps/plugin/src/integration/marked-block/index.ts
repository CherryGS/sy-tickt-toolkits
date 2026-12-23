import type * as SiYuan from "siyuan";
import { actions, type Store } from "../../tools/marked-block-move";
import { api, environment } from "./environment";
import { deviceStore } from "./device";
import { runDesktop } from "./runtime";
import bootstrap from "./desktop.cjs?raw";

type BlockMenu = SiYuan.IEventBusMap["click-blockicon"];

export function connectBlockMove(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  const writable = () => window.siyuan.config?.readonly === false && !window.siyuan.isPublish;
  if (!writable() || sy.getFrontend() !== "desktop" || sy.getBackend() !== "windows" ||
      typeof process === "undefined" || process.platform !== "win32") return;
  const { workspace } = environment(sy);
  if (!workspace) return;
  const abort = new AbortController();
  const current = () => !abort.signal.aborted && workspace === window.siyuan.config?.system.workspaceDir;
  let store: Store;
  try {
    store = deviceStore(process);
  } catch {
    plugin.setting?.addItem({ title: "块移动", description: "当前桌面无法访问本机验证记录，块移动已停用。" });
    return;
  }
  function notify(text: string, error = false) {
    const escaped = document.createElement("span");
    escaped.textContent = text;
    sy.showMessage(escaped.innerHTML, error ? 5000 : 3000, error ? "error" : "info", "sy-tickt-block-move");
  }
  let render: (() => void) | undefined;
  const tool = actions({
    current: () => current() && writable(), store, key: () => environment(sy).key,
    post: api(sy, current), notify, settings: () => { if (current()) plugin.openSetting(); },
    refresh: () => render?.(),
    check: async key => {
      const folder = process.getBuiltinModule("path").join(workspace, "data/plugins", plugin.name);
      await runDesktop(process, environment(sy).version, key, folder, bootstrap, abort.signal);
    },
  });
  plugin.setting ??= new sy.Setting({ width: "620px", height: "auto" });
  plugin.setting.addItem({
    title: "块移动",
    description: "仅在本机的临时工作空间验证，不改动个人笔记。重新验证会清除原结果和移动标记。",
    direction: "row",
    createActionElement() {
      const element = document.createElement("div");
      element.className = "fn__flex";
      const status = document.createElement("output");
      status.className = "fn__flex-1 fn__flex-center";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "b3-button b3-button--outline fn__flex-center";
      button.onclick = () => void tool.check();
      element.append(status, button);
      render = () => {
        const env = environment(sy);
        status.textContent = "思源 " + (env.version || "版本未知") + " · " + tool.state();
        button.disabled = !!tool.busy() || !env.key || !current();
        button.textContent = tool.busy() === "verify" ? "验证中…" : tool.passed() ? "重新验证" : "验证块移动";
      };
      render();
      return element;
    },
  });
  function open({ detail }: CustomEvent<BlockMenu>) {
    const ctx = { protyle: detail.protyle, blocks: Array.from(detail.blockElements) };
    for (const item of tool.menu(ctx)) detail.menu.addItem(item);
  }
  plugin.eventBus.on("click-blockicon", open);
  return () => {
    abort.abort();
    render = undefined;
    plugin.eventBus.off("click-blockicon", open);
  };
}
