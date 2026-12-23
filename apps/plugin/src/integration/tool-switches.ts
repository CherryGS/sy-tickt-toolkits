import type * as SiYuan from "siyuan";
import { connectAutomaticAvif } from "./automatic-avif";
import { connectCodedTags } from "./coded-tag-display";
import { connectLinkHoverCard } from "./link-hover-card";
import { connectNightImages } from "./night-image-dimming";
import { connectShorthandSettings } from "./shorthand-settings";
import { connectBlockMove } from "./marked-block";

const labels = {
  "automatic-avif": "AVIF 转换（粘贴和手动）",
  "night-image-dimming": "夜间图片滤镜",
  "coded-tag-display": "编码标签",
  "link-hover-card": "链接悬停卡片",
  "shorthand-settings": "闪念速记设置",
  "marked-block-move": "块移动",
};
type Tool = keyof typeof labels;
type Choices = Record<Tool, boolean>;
const ids = Object.keys(labels) as Tool[];
const file = "tool-switches.json";

async function read(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  // loadData falls back to cached values on errors and missing files.
  const path = "/data/storage/petal/" + plugin.name + "/" + file;
  const data = await sy.fetchSyncPost("/api/file/getFile", { path }, undefined, false, AbortSignal.timeout(10000));
  if (data && typeof data === "object" && "code" in data && data.code === 404 &&
      "msg" in data && typeof data.msg === "string" && "data" in data && data.data === null) {
    return Object.fromEntries(ids.map(id => [id, true])) as Choices;
  }
  if (!data || typeof data !== "object" || ids.some(id => typeof (data as Partial<Choices>)[id] !== "boolean")) {
    throw Error("Invalid tool switches");
  }
  return data as Choices;
}

function connection(start: () => () => void) {
  let stop: (() => void) | undefined;
  return (enabled: boolean) => {
    if (enabled) stop ??= start();
    else {
      stop?.();
      stop = undefined;
    }
  };
}

export function connectTools(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  let closed = false;
  let ready = false;
  let choices: Choices | undefined;
  let pending = 0;
  let queue = Promise.resolve();
  let status = "";
  let readable = false;
  let render: (() => void) | undefined;

  if (["desktop", "browser-desktop"].includes(sy.getFrontend()) &&
      window.siyuan.config?.readonly === false && !window.siyuan.isPublish) {
    plugin.setting = new sy.Setting({ width: "620px", height: "auto", destroyCallback: () => { render = undefined; } });
    plugin.setting.addItem({
      title: "工具开关",
      description: "更改后立即保存到本机。同一工作空间的其他设备同步插件数据后生效。关闭工具不会撤销已应用的更改。",
      direction: "row",
      createActionElement() {
        const section = document.createElement("div");
        const grid = document.createElement("div");
        grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px 32px;padding:4px 0";
        const output = document.createElement("output");
        output.className = "b3-label__text";
        section.append(grid, output);
        const inputs = ids.map(id => {
          const row = document.createElement("label");
          row.style.cssText = "display:flex;justify-content:space-between;align-items:center;cursor:pointer";
          const input = document.createElement("input");
          input.type = "checkbox";
          input.className = "b3-switch";
          input.name = id;
          input.onchange = () => {
            if (closed || pending || !readable || !input.isConnected) return;
            void refresh({ id, checked: input.checked });
          };
          row.append(labels[id], input);
          grid.append(row);
          return { id, input };
        });
        render = () => {
          for (const { id, input } of inputs) {
            input.disabled = pending > 0 || !readable;
            input.indeterminate = !choices;
            input.checked = !!choices?.[id];
          }
          output.value = status;
        };
        void refresh();
        return section;
      },
    });
  }

  const shorthand = connectShorthandSettings(plugin, sy);
  const moves = connectBlockMove(plugin, sy);
  const adapters = {
    "automatic-avif": connection(() => connectAutomaticAvif(plugin, sy)),
    "night-image-dimming": connection(() => connectNightImages(plugin, sy)),
    "coded-tag-display": connection(() => connectCodedTags(sy.getModelByDockType)),
    "link-hover-card": connection(() => connectLinkHoverCard(plugin, sy.fetchSyncPost)),
    "shorthand-settings": shorthand?.enable,
    "marked-block-move": moves?.enable,
  };
  function activate() {
    for (const id of ids) {
      try {
        adapters[id]?.(!closed && !!choices?.[id] && (id !== "coded-tag-display" || ready));
      } catch (error) {
        console.error(plugin.name, id, error);
        if (!closed) sy.showMessage(labels[id] + "状态更新失败，请重新打开插件设置重试。", 5000, "error");
      }
    }
  }

  function enqueue(task: () => Promise<void>) {
    queue = queue.then(task).catch(error => {
      console.error(plugin.name, error);
      if (!closed) sy.showMessage("工具状态更新失败，请重新打开插件设置或同步后重试。", 5000, "error");
    });
    return queue;
  }

  // Settings callbacks can overlap SiYuan's lifecycle hooks. Each change
  // merges one explicit choice into a fresh read, never the displayed draft.
  function refresh(change?: { id: Tool; checked: boolean }) {
    if (closed) return Promise.resolve();
    pending++;
    status = change ? "正在保存…" : "正在读取开关…";
    render?.();
    return enqueue(async () => {
      if (closed) return;
      let next: Choices;
      try {
        next = await read(plugin, sy);
      } catch {
        if (closed) return;
        readable = false;
        status = "工具开关读取失败，" + (choices ? "沿用上次设置。" : "暂未启用工具。") + "请重新打开插件设置或同步后重试。";
        sy.showMessage(status, 5000, "error");
        return;
      }
      if (closed) return;
      readable = true;
      status = "";
      if (change) {
        const updated = { ...next, [change.id]: change.checked };
        try {
          if ((await plugin.saveData(file, updated))?.code !== 0) throw Error("Unconfirmed save");
          next = updated;
          status = "已保存到本机。";
        } catch {
          if (closed) return;
          status = "未能确认保存，请重新切换开关重试。";
          sy.showMessage(status, 5000, "error");
        }
        if (closed) return;
      }
      choices = next;
      activate();
      if (ready) await shorthand?.apply?.();
    }).finally(() => {
      pending--;
      if (!closed) render?.();
    });
  }

  return {
    refresh,
    layoutReady() {
      return enqueue(async () => {
        if (closed || ready) return;
        ready = true;
        activate();
        if (readable) await shorthand?.apply?.();
      });
    },
    close() {
      closed = true;
      render = undefined;
      activate();
      moves?.close();
    },
  };
}
