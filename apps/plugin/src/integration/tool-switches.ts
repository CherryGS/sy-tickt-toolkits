import type * as SiYuan from "siyuan";
import { blockMenu } from "./block-menu";
import { t } from "../locale";
import { connectCodedTags } from "./coded-tag-display";
import { connectLinkHoverCard } from "./link-hover-card";
import { connectHoverOutline } from "./hover-outline";
import { connectKeepTab } from "./keep-tab";
import { connectPageBookmarks } from "./page-bookmarks";
import { connectTableColumns } from "./table-column-width";
import { connectBlockMove } from "./marked-block";
import { defaults, edit, pages, resolveOptions, titles, tools, type Change, type Choices, type Tool } from "./settings/options";
import { settingsView } from "./settings/view";
import { collectDetails } from "./tool-details";

const file = "tool-switches.json";

async function read(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  // loadData falls back to cached values on errors and missing files.
  const path = "/data/storage/petal/" + plugin.name + "/" + file;
  const data = await sy.fetchSyncPost("/api/file/getFile", { path }, undefined, false, AbortSignal.timeout(10000));
  if (data && typeof data === "object" && !Array.isArray(data) && data.code === 404 &&
      typeof data.msg === "string" && data.data === null) {
    const initial = {} as Choices;
    for (const page of pages) initial[tools[page]] = true;
    return initial;
  }
  // Default newer switches in memory. Stored values take precedence.
  if (data && typeof data === "object" && !Array.isArray(data)) {
    return { [tools.outline]: true, [tools.keep]: true, [tools.columns]: true, [tools.bookmarks]: true, ...data } as Choices;
  }
  throw Error("Invalid tool settings");
}

type Disconnect = (() => void) & { refresh?(): void };
function connection(start: () => Disconnect) {
  let stop: Disconnect | undefined;
  return (enabled: boolean, changed: boolean) => {
    if (!enabled) {
      stop?.();
      stop = undefined;
    } else if (!stop) stop = start();
    else if (changed) stop.refresh?.();
  };
}

export function connectTools(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  let closed = false;
  let ready = false;
  let choices: Choices | undefined;
  let options = defaults;
  let pending = 0;
  let queue = Promise.resolve();
  let status = "";
  let readable = false;
  let view: ReturnType<typeof settingsView> | undefined;
  let jumpToMove = false;

  function render() {
    view?.render(choices, options, pending > 0 || !readable, status);
  }
  if (["desktop", "browser-desktop"].includes(sy.getFrontend()) &&
      window.siyuan.config?.readonly === false && !window.siyuan.isPublish) {
    const setting = plugin.setting = new sy.Setting({
      width: "min(962px, 94vw)", height: "min(740px, 92vh)", destroyCallback: () => { view = undefined; },
    });
    const details = collectDetails(setting);
    setting.addItem({
      title: "", direction: "row",
      createActionElement() {
        const current = settingsView(sy, details, change => {
          if (!closed && !pending && readable && current === view && current.root.isConnected) void refresh(change);
        });
        view = current;
        view.go(jumpToMove ? "move" : "general");
        jumpToMove = false;
        void refresh();
        return view.root;
      },
    });
  }

  const menu = blockMenu(plugin);
  const moves = connectBlockMove(plugin, sy, menu, () => options.move, () => {
    if (view?.root.isConnected) view.go("move");
    else {
      jumpToMove = true;
      plugin.openSetting();
    }
  });
  const adapters = {
    tags: connection(() => connectCodedTags(sy.getModelByDockType, () => options.tags)),
    links: connection(() => connectLinkHoverCard(plugin, sy.fetchSyncPost, () => options.links)),
    outline: connection(() => connectHoverOutline(plugin, sy, () => options.outline, () => !!choices?.[tools.bookmarks])),
    keep: connectKeepTab(plugin, sy),
    columns: connection(() => connectTableColumns(plugin, sy, menu)),
    bookmarks: connectPageBookmarks(plugin, sy, menu),
    move(enabled: boolean, changed: boolean) {
      moves?.enable(enabled);
      if (enabled && changed) moves?.refresh?.();
    },
  };
  function activate(previous = options, bookmarksChanged = false) {
    for (const page of pages) {
      try {
        const enabled = !closed && !!choices?.[tools[page]] && (page !== "tags" || ready);
        adapters[page]?.(enabled, changed(page, previous, options) || (page === "outline" && bookmarksChanged));
      } catch (error) {
        console.error(plugin.name, page, error);
        if (!closed) sy.showMessage(t(`${titles[page]}状态更新失败，请重新打开插件设置重试。`,
          `Could not update ${titles[page]}. Reopen plugin settings to retry.`), 5000, "error");
      }
    }
  }

  function enqueue(task: () => Promise<void>) {
    queue = queue.then(task).catch(error => {
      console.error(plugin.name, error);
      if (!closed) sy.showMessage(t("工具状态更新失败，请重新打开插件设置或同步后重试。",
        "Could not update tools. Reopen plugin settings or sync to retry."), 5000, "error");
    });
    return queue;
  }

  // Merge just the current control into a fresh read of all tools.
  function refresh(change?: Change) {
    if (closed) return Promise.resolve();
    pending++;
    status = change ? t("正在保存…", "Saving…") : t("正在读取设置…", "Loading settings…");
    render();
    return enqueue(async () => {
      if (closed) return;
      let next: Choices;
      let parsed: typeof defaults;
      try {
        next = await read(plugin, sy);
        parsed = resolveOptions(next);
      } catch {
        if (closed) return;
        readable = false;
        status = t("工具设置读取失败，" + (choices ? "沿用上次设置。" : "暂未启用工具。") + "请重新打开插件设置或同步后重试。",
          "Could not load settings. " + (choices ? "Using previous settings." : "Tools are inactive.") +
          " Reopen plugin settings or sync to retry.");
        sy.showMessage(status, 5000, "error");
        return;
      }
      if (closed) return;
      readable = true;
      status = "";
      if (change) {
        try {
          const updated = edit(next, change);
          const validated = resolveOptions(updated);
          if ((await plugin.saveData(file, updated))?.code !== 0) throw Error("Unconfirmed save");
          next = updated;
          parsed = validated;
          status = t("已保存到本机。", "Saved on this device.");
        } catch {
          if (closed) return;
          status = t("未能确认保存，请重新更改设置重试。", "Save unconfirmed. Change the setting again to retry.");
          sy.showMessage(status, 5000, "error");
        }
        if (closed) return;
      }
      const previous = options;
      const bookmarksChanged = choices?.[tools.bookmarks] !== next[tools.bookmarks];
      choices = next;
      options = parsed;
      activate(previous, bookmarksChanged);
    }).finally(() => {
      pending--;
      if (!closed) render();
    });
  }

  return {
    refresh: () => refresh(),
    layoutReady() {
      return enqueue(async () => {
        if (closed || ready) return;
        ready = true;
        activate();
      });
    },
    close() {
      closed = true;
      view = undefined;
      activate();
      moves?.close();
    },
  };
}

function changed(page: Tool, before: typeof defaults, after: typeof defaults) {
  const a: Record<string, unknown> = before[page];
  const b: Record<string, unknown> = after[page];
  return Object.keys(a).some(key => a[key] !== b[key]);
}
