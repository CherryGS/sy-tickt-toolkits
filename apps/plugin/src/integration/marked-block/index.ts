import type * as SiYuan from "siyuan";
import { actions, type MoveOptions, type Store } from "../../tools/marked-block-move";
import { api, environment } from "./environment";
import { deviceStore } from "./device";
import { runDesktop, type Stage } from "./runtime";
import bootstrap from "./desktop.cjs?raw";
import { addDetail } from "../tool-details";

type BlockMenu = SiYuan.IEventBusMap["click-blockicon"];

const labels: Record<Stage, string> = {
  prepare: "准备临时工作空间",
  launch: "启动隔离桌面",
  Single: "同文档移动单块",
  Open: "跨文档移动连续块",
  Closed: "关闭源文档后移动不连续块",
  Edited: "拦截已修改的源块",
  Incremental: "追加、移除并跨文档移动选中块",
  Folded: "移动折叠标题及其内容",
  Nested: "移动含子项的列表项",
  Database: "移动数据库块并核对绑定",
  List: "移动整张列表",
  Sublist: "移动嵌套列表",
  Branches: "跨父项移动到已有列表",
  Levels: "跨层级移动列表项并生成新列表",
  finish: "关闭桌面并清理临时文件",
};
const stages = Object.keys(labels);

export function connectBlockMove(plugin: SiYuan.Plugin, sy: typeof SiYuan,
  options: () => MoveOptions = () => ({ mark: true, color: "#e69a26", alpha: 14, confirm: "none", toast: true }),
  openSettings: () => void = () => plugin.openSetting()) {
  const writable = () => window.siyuan.config?.readonly === false && !window.siyuan.isPublish;
  if (!writable() || sy.getFrontend() !== "desktop" || sy.getBackend() !== "windows" ||
      typeof process === "undefined" || process.platform !== "win32") return;
  const { workspace } = environment(sy);
  if (!workspace) return;
  // Disabling retires this activation's menu callbacks and verifier. Already
  // submitted drops still need the original workspace for saved-state checks.
  let closed = false;
  let abort: AbortController | undefined;
  const current = () => !closed && workspace === window.siyuan.config?.system.workspaceDir;
  const activation = () => writable() ? abort?.signal : undefined;
  let store: Store;
  try {
    store = deviceStore(process);
  } catch {
    const enable = addDetail(plugin.setting, "块移动", "当前桌面无法访问本机验证记录，块移动已停用。",
      () => document.createElement("div"));
    return { enable, refresh() {}, close: () => enable(false) };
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
    const { mark, color, alpha } = options();
    if (!mark || !/^#[0-9a-f]{6}$/i.test(color) || !Number.isFinite(alpha)) return;
    const fill = color + Math.round(alpha * 255 / 100).toString(16).padStart(2, "0");
    const blocks = ids.map(id => `[data-node-id="${id}"]`).join(",");
    marker.textContent = `
      [data-type="wnd"] .protyle-content > .protyle-wysiwyg > :is(${blocks}),
      [data-type="wnd"] .protyle-content > .protyle-wysiwyg :is([data-type="NodeList"], [data-type="NodeListItem"]) > :is(${blocks}) {
        box-shadow: -3px 0 ${color}, inset 0 0 0 100vmax ${fill};
      }`;
    document.head.append(marker);
  }
  const tool = actions({
    showSource, options,
    async confirm(message, signal) {
      let cancel!: () => void;
      try {
        return await new Promise<boolean>(resolve => {
          cancel = () => resolve(false);
          signal.addEventListener("abort", cancel, { once: true });
          sy.confirm("确认移动", message, () => resolve(true), cancel);
        });
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    },
    current, activation, store, key: () => environment(sy).key,
    post: api(sy, current), notify, settings: () => { if (current()) openSettings(); },
    refresh: () => render?.(),
    check: async key => {
      const signal = activation();
      if (!signal) throw Error("验证已中断");
      const folder = process.getBuiltinModule("path").join(workspace, "data/plugins", plugin.name);
      try {
        await runDesktop(process, environment(sy).version, key, folder, bootstrap, signal, next => {
          if (!current() || signal.aborted || stages.indexOf(next) <= stages.indexOf(stage)) return;
          stage = next;
          render?.();
        });
      } finally {
        stage = "prepare";
      }
    },
  });
  const show = addDetail(plugin.setting, "块移动",
    "仅在本机的临时工作空间验证，不改动个人笔记。重新验证会清除原结果和移动标记。",
    () => {
      const element = document.createElement("div");
      element.className = "fn__flex";
      const details = document.createElement("div");
      details.className = "fn__flex-1 fn__flex-center";
      const heading = document.createElement("strong");
      heading.textContent = "兼容性验证";
      const status = document.createElement("output");
      status.className = "b3-label__text fn__block";
      const bar = document.createElement("progress");
      bar.setAttribute("aria-label", "块移动验证进度");
      bar.max = stages.length;
      bar.style.cssText = "width:100%;height:8px;accent-color:var(--b3-theme-primary)";
      details.append(heading, status, bar);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "b3-button b3-button--outline fn__flex-center";
      button.onclick = () => { if (button.isConnected) void tool.check(); };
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
        button.disabled = !!tool.busy() || !env.key || !current() || !activation();
        button.textContent = checking ? "验证中…" : tool.passed() ? "重新验证" : "验证块移动";
      };
      render();
      return element;
    });
  function open({ detail }: CustomEvent<BlockMenu>) {
    const ctx = { protyle: detail.protyle, blocks: Array.from(detail.blockElements) };
    const items = tool.menu(ctx);
    if (!items[0]) return;
    const { standalone, ...entry } = items[0];
    const icon = "iconMove";
    detail.menu.addItem(standalone ? { ...entry, icon } : {
      label: "块移动", icon, type: "submenu", submenu: items,
    });
  }
  const recheck = () => { tool.passed(); render?.(); };
  function enable(value: boolean) {
    if ((closed && value) || !!abort === value) return;
    if (value) {
      abort = new AbortController();
      plugin.eventBus.on("click-blockicon", open);
      window.addEventListener("focus", recheck);
    } else {
      abort?.abort();
      abort = undefined;
      window.removeEventListener("focus", recheck);
      tool.clear();
      plugin.eventBus.off("click-blockicon", open);
    }
    show(value);
    render?.();
  }
  return {
    enable,
    refresh() { if (activation() && current()) tool.repaint(); },
    close() { closed = true; enable(false); render = undefined; },
  };
}
