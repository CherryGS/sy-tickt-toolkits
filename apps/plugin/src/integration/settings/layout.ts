import { icon, mountain } from "./art";
import { fields, pages, titles, tools, type Field, type Page, type Tool } from "./options";

const picture = mountain();
export const samples = { auto: "跟随默认", ...fields.night.mode.items };
export const keywords: Record<Page, string> = {
  general: "工作区 同步 功能状态", avif: "压缩 质量 粘贴 手动 右键 大小 通知 AVIF 节省",
  night: "暗色 降低亮度 原图 反色 放大 例外 默认", tags: "层级 聚合 展开 折叠",
  links: "网站 B站 Bilibili GitHub 仓库 悬停 延迟 弹出 缓存 封面",
  outline: "章节 目录 滑条 导航条 右侧 标题 图钉 固定 悬停 outline",
  memo: "日记 路径 笔记本 Daily Note 手机", move: "标记 移动源 高亮 颜色 验证 兼容 透明度 确认 通知",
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
  if (page === "links" && key === "bili") heading = "支持的网站";
  if (page === "links" && key === "trigger") heading = "预览设置";
  if (page === "move" && key === "mark") heading = "移动源标记";
  const example = key === "alpha" ? `<div class="tt-note tt-example">今天的工作计划
    <div>整理读书笔记，补充章节索引</div></div>` : "";
  return (heading ? `<h2>${heading}</h2>` : "") + row(title, note ?? "", control) + example;
}

function preview(page: Tool) {
  if (page === "tags") return '<h2>层级预览</h2><div class="tt-note tt-tree"></div>';
  if (page !== "night") return "";
  return `<h2>效果预览<small>可右键右图切换单图效果</small></h2>
    <div class="tt-pair">
      <figure>${picture}<figcaption>原图</figcaption></figure>
      <figure class="tt-after">${picture}<figcaption></figcaption></figure>
    </div>` + row("这张图片的效果", "仅供预览，不会修改笔记中的图片。", segment("sample", "单图效果", samples));
}

function panel(page: Tool) {
  const detail = page === "memo" || page === "move" ? '<div class="tt-detail config-item"></div>' : "";
  return `<section data-panel="${page}" hidden>
    <header><h1>${titles[page]}</h1><label><span></span>
      <input type="checkbox" class="b3-switch" role="switch" aria-label="启用${titles[page]}" name="${tools[page]}">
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
  return `<aside>

    <div class="tt-find">${icon("search")}<input type="search" class="b3-text-field" placeholder="搜索设置" aria-label="搜索设置"></div>
    <nav aria-label="功能列表">
      ${all.map(page => `<button data-page="${page}">${icon(page)}${titles[page]}<small></small></button>`).join("")}
      <p hidden>没有匹配的设置</p>
    </nav>
    <select class="b3-select" aria-label="选择功能">${all.map(page =>
      `<option value="${page}">${titles[page]}</option>`).join("")}</select>
  </aside>
  <main>
    <section data-panel="general">
      <header><h1>通用</h1></header>
      <div class="tt-pane">
        <h2>功能状态<small></small></h2>
        <div class="tt-grid">${pages.map(page =>
          `<button data-page="${page}">${icon(page)}${titles[page]}<span></span></button>`).join("")}</div>
        <div class="tt-note"><b>工作区同步</b><p>开关和偏好会自动保存，其他设备收到工作区同步后生效。关闭功能会保留偏好和已经应用的更改。</p>
          <p>闪念速记的目标需要手动保存。块移动的兼容性验证只对本机有效。</p></div>
      </div>
    </section>
    ${pages.map(panel).join("")}
    <footer><span role="status"></span><button class="tt-reset">${icon("reset")}<span></span></button></footer>
  </main>`;
}
