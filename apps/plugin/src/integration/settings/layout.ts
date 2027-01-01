import { t } from "../../locale";
import { icon } from "./art";
import { fields, pages, titles, tools, type Field, type Page, type Tool } from "./options";

export const keywords: Record<Page, string> = {
  bookmarks: t("块浮标 命名 标记 快捷键 大纲 Ctrl+Alt+Shift+B", "block gutter mark name shortcut outline Ctrl+Alt+Shift+B"),
  columns: t("表格 表头 宽度 块浮标", "table header width gutter"),
  general: t("工作区 同步 功能状态", "workspace sync tool status"),
  tags: t("层级 聚合 展开 折叠", "hierarchy grouping expand collapse"),
  links: t("网站 B站 Bilibili GitHub 仓库 悬停 延迟 弹出 缓存 封面", "website Bilibili GitHub repository hover delay popup cache cover"),
  outline: t("章节 目录 滑条 导航条 右侧 标题 图钉 固定 悬停 outline", "section table of contents slider navigation right heading pin hover outline"),
  keep: t("Ctrl+S 快捷键 窗口 标签页 预览 替换 已编辑", "Ctrl+S shortcut window preview replace edited"),
  move: t("标记 移动源 高亮 颜色 验证 兼容 透明度 确认 通知", "mark source highlight color verification compatibility opacity confirmation notifications"),
};

// Only local static labels and artwork enter the template. Host data and
// stored settings are assigned to DOM properties after construction.
function row(title: string, note: string, control: string) {
  return `<div class="tt-row"><div>${title}${note ? `<p>${note}</p>` : ""}</div><div class="tt-control">${control}</div></div>`;
}

function field(page: Tool, key: string, spec: Field) {
  const { title, note, items, range } = spec;
  const attrs = `aria-label="${title}" data-key="${key}"`;
  let control: string;
  if (range) {
    const [min, max, step, unit] = range;
    control = `<input type="range" ${attrs} min="${min}" max="${max}" step="${step}"><output data-unit="${unit}"></output>`;
  } else if (items) {
    control = `<select class="b3-select" ${attrs}>${Object.entries(items).map(([v, label]) =>
      `<option value="${v}">${label}</option>`).join("")}</select>`;
  } else {
    control = `<input ${attrs} ${key === "color" ? 'type="color"' : 'type="checkbox" class="b3-switch" role="switch"'}>`;
  }
  let heading = "";
  if (page === "links" && key === "bili") heading = t("支持的网站", "Supported sites");
  if (page === "links" && key === "trigger") heading = t("预览设置", "Preview settings");
  if (page === "move" && key === "mark") heading = t("移动源标记", "Source marker");
  const example = key === "alpha" ? `<div class="tt-note tt-example">${t("今天的工作计划", "Today’s plan")}
    <div>${t("整理读书笔记，补充章节索引", "Organize reading notes and index the chapters")}</div></div>` : "";
  return (heading ? `<h2>${heading}</h2>` : "") + row(title, note ?? "", control) + example;
}

function panel(page: Tool) {
  const bookmarks = page === "bookmarks" ? `<div class="tt-note">
    <b>${t("标记当前块", "Bookmark a block")}</b>
    <p>${t("点击单个块的浮标，在「插件 → TickT Toolkits」中添加页内书签、命名或移除。名称留空时显示正文开头的 12 个字，超出部分用省略号表示。",
      "Open one block’s menu and use Plugin → TickT Toolkits to add, name or remove a page bookmark. Leave the name blank for the first 12 characters, followed by an ellipsis for longer text.")}</p>
    <p>${t("在编辑处按 Ctrl+Alt+Shift+B（macOS 为 ⌥⇧⌘B）添加或移除。可在思源快捷键设置中更改。",
      "At the caret, press Ctrl+Alt+Shift+B (⌥⇧⌘B on macOS) to toggle a bookmark. Reassign it in SiYuan’s shortcut settings.")}</p>
    <p>${t("启用悬浮大纲后，悬停在右侧块滑条或箭头上，点击书签图标可只看本页书签。",
      "With Hover outline on, hover over the right block slider or arrows and click the bookmark icon to see only this page’s bookmarks.")}</p>
  </div>` : "";
  const columns = page === "columns" ? `<div class="tt-note">
    <b>${t("按内容调整当前表格", "Size one table to its contents")}</b>
    <p>${t("点击普通表格的块浮标，选择「插件 → TickT Toolkits → 舒展列宽」。短列留出空白，长列按内容分配剩余空间。",
      "Open the table’s block menu and choose Plugin → TickT Toolkits → Fit table columns. Short columns get extra room and longer ones share the remaining space.")}</p>
    <p>${t("列宽会保存到文档中，可用思源撤销。编辑内容或缩放窗口后，需要时可再次执行。",
      "SiYuan saves the widths in the document. Use Undo to restore them or run again after editing or resizing.")}</p>
  </div>` : "";
  const preview = page === "tags" ? `<h2>${t("层级预览", "Hierarchy preview")}</h2><div class="tt-note tt-tree"></div>` : "";
  const detail = page === "move" ? '<div class="tt-detail config-item"></div>' : "";
  const shortcut = page === "keep" ? `<div class="tt-note">
    <b>${t("保留当前文档页签", "Keep current document tab open")}</b>
    <p class="tt-keep-hint">${t("思源的「在当前页签中打开」已关闭。请先在思源设置中启用它，才能按需保留页签。",
      "“Open in the current tab” is off. Enable it in SiYuan settings to keep tabs on demand.")}</p>
    <p>${t("浏览时按 Ctrl+S（macOS 为 ⌘S），再打开其他文档时就会保留这一页。操作不会修改文档或固定页签。",
      "Press Ctrl+S (⌘S on macOS) to keep this tab when opening another document. This leaves the document unchanged and the tab unpinned.")}</p>
    <p>${t("可在思源快捷键设置中更改按键。", "You can change the shortcut in SiYuan settings.")}</p>
  </div>` : "";
  return `<section data-panel="${page}" hidden>
    <header><h1>${titles[page]}</h1><label><span></span>
      <input type="checkbox" class="b3-switch" role="switch" aria-label="${t("启用", "Enable ")}${titles[page]}" name="${tools[page]}">
    </label></header>
    <div class="tt-pane">
      <div class="tt-off tt-note"></div>
      <div class="tt-fields">${detail}${shortcut}${columns}${bookmarks}
        ${Object.entries<Field>(fields[page]).map(([key, spec]) => field(page, key, spec)).join("")}
        ${preview}
      </div>
    </div>
  </section>`;
}

export const all: Page[] = ["general", ...pages];
export function layout() {
  const search = t("搜索设置", "Search settings");
  return `<aside>
    <div class="tt-find">${icon("search")}<input type="search" class="b3-text-field" placeholder="${search}" aria-label="${search}"></div>
    <nav aria-label="${t("功能列表", "Tools")}">
      ${all.map(page => `<button data-page="${page}">${icon(page)}${titles[page]}<small></small></button>`).join("")}
      <p hidden>${t("没有匹配的设置", "No matching settings")}</p>
    </nav>
    <select class="b3-select" aria-label="${t("选择功能", "Choose a tool")}">${all.map(page =>
      `<option value="${page}">${titles[page]}</option>`).join("")}</select>
  </aside>
  <main>
    <section data-panel="general">
      <header><h1>${titles.general}</h1></header>
      <div class="tt-pane">
        <h2>${t("功能状态", "Tool status")}<small></small></h2>
        <div class="tt-grid">${pages.map(page =>
          `<button data-page="${page}">${icon(page)}${titles[page]}<span></span></button>`).join("")}</div>
        <div class="tt-note"><b>${t("工作区同步", "Workspace sync")}</b>
          <p>${t("开关和偏好会自动保存，其他设备收到工作区同步后生效。关闭功能会保留偏好和已经应用的更改。",
            "Switches and preferences save automatically and take effect on other devices after sync. " +
            "Turning off a tool keeps its preferences and past changes.")}</p>
          <p>${t("块移动的兼容性验证只对本机有效。",
            "Block move verification applies only to this device.")}</p></div>
      </div>
    </section>
    ${pages.map(panel).join("")}
    <footer><span role="status"></span><button class="tt-reset">${icon("reset")}<span></span></button></footer>
  </main>`;
}
