import type * as SiYuan from "siyuan";
import { actions, type Store } from "../../tools/marked-block-move";
import { api, environment } from "./environment";
import { deviceStore } from "./device";
import { runDesktop, type Stage } from "./runtime";
import bootstrap from "./desktop.cjs?raw";

type BlockMenu = SiYuan.IEventBusMap["click-blockicon"];

const labels: Record<Stage, string> = {
  prepare: "准备临时工作空间",
  launch: "启动隔离桌面",
  Single: "同文档移动单块",
  Open: "跨文档移动连续块",
  Closed: "关闭源文档后移动不连续块",
  Edited: "拦截已修改的源块",
  Folded: "移动折叠标题及其内容",
  Nested: "移动含子项的列表项",
  finish: "关闭桌面并清理临时文件",
};
const stages = Object.keys(labels);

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
  let stage: Stage = "prepare";
  // Style validated IDs outside the editor. Native drag serializes block HTML,
  // and a reopened tab can render the same selection with entirely new nodes.
  const marker = document.createElement("style");
  marker.media = "screen";
  function showSource(ids: readonly string[]) {
    marker.remove();
    if (!ids.length || !current()) return;
    const blocks = ids.map(id => `[data-node-id="${id}"]`).join(",");
    marker.textContent = `
      [data-type="wnd"] .protyle-content > .protyle-wysiwyg > :is(${blocks}),
      [data-type="wnd"] .protyle-content > .protyle-wysiwyg [data-type="NodeList"] > :is(${blocks}) {
        box-shadow: -3px 0 #e69a26, inset 0 0 0 100vmax rgb(230 154 38 / 14%);
      }`;
    document.head.append(marker);
  }
  const tool = actions({
    showSource,
    current: () => current() && writable(), store, key: () => environment(sy).key,
    post: api(sy, current), notify, settings: () => { if (current()) plugin.openSetting(); },
    refresh: () => render?.(),
    check: async key => {
      const folder = process.getBuiltinModule("path").join(workspace, "data/plugins", plugin.name);
      try {
        await runDesktop(process, environment(sy).version, key, folder, bootstrap, abort.signal, next => {
          if (!current() || stages.indexOf(next) <= stages.indexOf(stage)) return;
          stage = next;
          render?.();
        });
      } finally {
        stage = "prepare";
      }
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
      const details = document.createElement("div");
      details.className = "fn__flex-1 fn__flex-center";
      const status = document.createElement("output");
      const bar = document.createElement("progress");
      bar.setAttribute("aria-label", "块移动验证进度");
      bar.max = stages.length;
      bar.style.cssText = "width:100%;height:8px;accent-color:var(--b3-theme-primary)";
      details.append(status, bar);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "b3-button b3-button--outline fn__flex-center";
      button.onclick = () => void tool.check();
      element.style.gap = "16px";
      element.append(details, button);
      render = () => {
        const env = environment(sy);
        const checking = tool.busy() === "verify";
        const step = stages.indexOf(stage) + 1;
        const message = checking ? `验证中 ${step}/${stages.length} · ${labels[stage]}` : tool.state();
        status.textContent = "思源 " + (env.version || "版本未知") + " · " + message;
        bar.hidden = !checking;
        bar.value = step - 1;
        bar.setAttribute("aria-valuetext", message);
        button.disabled = !!tool.busy() || !env.key || !current();
        button.textContent = checking ? "验证中…" : tool.passed() ? "重新验证" : "验证块移动";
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
  const recheck = () => { if (marker.isConnected) tool.passed(); };
  window.addEventListener("focus", recheck);
  return () => {
    abort.abort();
    window.removeEventListener("focus", recheck);
    marker.remove();
    render = undefined;
    plugin.eventBus.off("click-blockicon", open);
  };
}
