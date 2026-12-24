import { t } from "../../locale";
import { icon, mountain } from "./art";
import { fields, pages, titles, tools, type Field, type Page, type Tool } from "./options";

const picture = mountain();
export const samples = { auto: t("跟随默认", "Default"), ...fields.night.mode.items };
export const keywords: Record<Page, string> = {
  general: t("工作区 同步 功能状态", "workspace sync tool status"),
  avif: t("压缩 质量 粘贴 手动 右键 大小 通知 AVIF 节省", "compression quality paste manual right-click size notifications AVIF savings"),
  night: t("暗色 降低亮度 原图 反色 放大 例外 默认", "dark brightness original invert zoom exception default"),
  tags: t("层级 聚合 展开 折叠", "hierarchy grouping expand collapse"),
  links: t("网站 B站 Bilibili GitHub 仓库 悬停 延迟 弹出 缓存 封面", "website Bilibili GitHub repository hover delay popup cache cover"),
  outline: t("章节 目录 滑条 导航条 右侧 标题 图钉 固定 悬停 outline", "section table of contents slider navigation right heading pin hover outline"),
  memo: t("日记 路径 笔记本 Daily Note 手机", "journal path notebook daily note mobile phone shorthand"),
  move: t("标记 移动源 高亮 颜色 验证 兼容 透明度 确认 通知", "mark source highlight color verification compatibility opacity confirmation notifications"),
};

// Only local static labels and artwork enter the template. Host data and
// stored settings are assigned to DOM properties after construction.
function segment(key: string, title: string, items: Record<string, string>) {
  return `<div class="tt-segment" role="group" aria-label="${title}" data-key="${key}">
    ${Object.entries(items).map(([v, label]) => `<button data-value="${v}">${label}</button>`).join("")}
  </div>`;
}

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
    control = key === "mode" ? segment(key, title, items) :
      `<select class="b3-select" ${attrs}>${Object.entries(items).map(([v, label]) =>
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

function preview(page: Tool) {
  if (page === "tags") return `<h2>${t("层级预览", "Hierarchy preview")}</h2><div class="tt-note tt-tree"></div>`;
  if (page !== "night") return "";
  return `<h2>${t("效果预览", "Preview")}<small>${t("可右键右图切换单图效果", "Right-click the second image to change its filter.")}</small></h2>
    <div class="tt-pair">
      <figure>${picture}<figcaption>${t("原图", "Original")}</figcaption></figure>
      <figure class="tt-after">${picture}<figcaption></figcaption></figure>
    </div>` + row(t("这张图片的效果", "Filter for this image"), t("仅供预览，不会修改笔记中的图片。", "Preview only. Images in notes stay unchanged."),
      segment("sample", t("单图效果", "Per-image filter"), samples));
}

function panel(page: Tool) {
  const detail = page === "memo" || page === "move" ? '<div class="tt-detail config-item"></div>' : "";
  return `<section data-panel="${page}" hidden>
    <header><h1>${titles[page]}</h1><label><span></span>
      <input type="checkbox" class="b3-switch" role="switch" aria-label="${t("启用", "Enable ")}${titles[page]}" name="${tools[page]}">
    </label></header>
    <div class="tt-pane">
      <div class="tt-off tt-note"></div>
      <div class="tt-fields">${detail}
        ${Object.entries<Field>(fields[page]).map(([key, spec]) => field(page, key, spec)).join("")}
        ${preview(page)}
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
          <p>${t("闪念速记的目标需要手动保存。块移动的兼容性验证只对本机有效。",
            "Save the Quick notes destination manually. Block move verification applies only to this device.")}</p></div>
      </div>
    </section>
    ${pages.map(panel).join("")}
    <footer><span role="status"></span><button class="tt-reset">${icon("reset")}<span></span></button></footer>
  </main>`;
}
