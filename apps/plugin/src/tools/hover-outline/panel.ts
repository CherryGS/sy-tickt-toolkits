import { t } from "../../locale";
import { bookmarksOnly, filterHeadings, indexParents, setDepth, type Heading } from "./tree";
import css from "./panel.css?inline";

export type { Heading };
export type OutlineOptions = {
  delay: number;
  leave: number;
  width: number;
  depth: number;
  remember: boolean;
  locate: boolean;
  closeOnJump: boolean;
};

type Config = {
  depth: number;
  folds: Map<string, boolean>;
  jump: (id: string) => void;
  pin: (pinned: boolean) => void;
  retry: () => void;
  close: () => void;
};

const chevron = '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg>';

export function createPanel(config: Config) {
  const element = document.createElement("nav");
  element.className = "tt-outline";
  element.setAttribute("aria-label", t("大纲", "Outline"));
  element.innerHTML = `
    <header>
      <strong title="${t("拖动以移动大纲", "Drag to move outline")}">${t("大纲", "Outline")}</strong>
      <select aria-label="${t("展开层级", "Heading depth")}" title="${t("展开层级", "Heading depth")}">
        <option value="" disabled>${t("自定义", "Custom")}</option>
        <option value="all">${t("全部展开", "Expand all")}</option>
      </select>
      <button type="button" aria-pressed="false" aria-label="${t("固定大纲", "Pin outline")}" title="${t("固定大纲", "Pin outline")}">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3h10M8 3l-1 9-3 3v1h16v-1l-3-3-1-9M12 16v6"/></svg>
      </button>
      <button type="button" hidden data-bookmarks aria-pressed="false" aria-label="${t("只看页内书签", "Bookmarks only")}" title="${t("只看页内书签", "Bookmarks only")}">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>
      </button>
      <button type="button" hidden aria-label="${t("关闭大纲", "Close outline")}" title="${t("关闭大纲", "Close outline")}">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></svg>
      </button>
    </header>
    <label>
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input type="search" placeholder="${t("搜索标题", "Search headings")}" aria-label="${t("搜索标题", "Search headings")}" autocomplete="off" spellcheck="false">
    </label>
    <ul class="b3-list b3-list--background"></ul>
    <p role="status" hidden></p>
    <button type="button" hidden>${t("重新加载大纲", "Reload outline")}</button>`;
  const style = document.createElement("style");
  style.textContent = css;
  element.prepend(style);
  const depth = element.querySelector("select")!;
  const pin = element.querySelector("button")!;
  const toggle = element.querySelector<HTMLButtonElement>("[data-bookmarks]")!;
  const close = element.querySelector<HTMLButtonElement>("header button:last-child")!;
  close.onclick = config.close;
  const search = element.querySelector("input")!;
  const list = element.querySelector("ul")!;
  const empty = element.querySelector("p")!;
  const retry = element.querySelector<HTMLButtonElement>("p + button")!;
  retry.onclick = config.retry;
  for (let level = 1; level <= 6; level++) depth.add(new Option(t(`至 ${level} 级`, `Level ${level}`), String(level)));

  let headings: Heading[] = [];
  let shown: Heading[] = [];
  let flat = false;
  let error = false;
  let treeScroll = 0;
  function filter() {
    const source = flat ? bookmarksOnly(headings) : headings;
    shown = query ? filterHeadings(source, query) : source;
  }
  let query = "";
  let browsingScroll = 0;
  let browsingDepth = config.folds.size ? "" : config.depth === 6 ? "all" : String(config.depth);
  depth.value = browsingDepth;
  let currentId = "";
  const parents = new Map<string, string>();
  const searchFolds = new Map<string, boolean>();
  const folds = () => query ? searchFolds : config.folds;
  const visible = new Map<string, HTMLButtonElement>();
  let highlighted: HTMLButtonElement | undefined;

  function highlight() {
    let id = currentId;
    while (id && !visible.has(id)) id = parents.get(id) ?? "";
    const next = visible.get(id);
    if (next === highlighted) return;
    highlighted?.removeAttribute("aria-current");
    highlighted?.parentElement?.classList.remove("b3-list-item--focus");
    next?.setAttribute("aria-current", "location");
    next?.parentElement?.classList.add("b3-list-item--focus");
    highlighted = next;
  }

  function append(fragment: DocumentFragment, items: Heading[], indent: number) {
    for (const { id, title, level, children, bookmark } of items) {
      const collapsed = folds().get(id) ?? (!query && config.depth < 6 && level >= config.depth);
      const row = document.createElement("li");
      row.className = "b3-list-item";
      if (indent) row.style.paddingInlineStart = (4 + indent * 14) + "px";
      row.setAttribute("aria-level", String(indent + 1));
      if (children.length) {
        const fold = document.createElement("button");
        fold.type = "button";
        fold.innerHTML = chevron;
        fold.setAttribute("aria-label", (collapsed ? t("展开 ", "Expand ") : t("折叠 ", "Collapse ")) + title);
        fold.setAttribute("aria-expanded", String(!collapsed));
        fold.onclick = () => {
          folds().set(id, !collapsed);
          depth.value = "";
          render();
        };
        row.append(fold);
      }
      const jump = document.createElement("button");
      jump.type = "button";
      jump.dataset.id = id;
      jump.dataset.level = String(level);
      jump.textContent = jump.title = title;
      if (bookmark) {
        jump.dataset.bookmark = "";
        if (level && bookmark.named && bookmark.title !== title) jump.textContent = bookmark.title + " · " + title;
        const flag = document.createElement("span");
        flag.className = "tt-flag";
        jump.prepend(flag);
        jump.title = bookmark.tooltip;
        jump.setAttribute("aria-label", t("页内书签，", "Page bookmark, ") + jump.textContent);
      }
      jump.onclick = () => config.jump(id);
      row.append(jump);
      visible.set(id, jump);
      fragment.append(row);
      if (!collapsed) append(fragment, children, indent + 1);
    }
  }

  function render(scroll = list.scrollTop) {
    const focused = document.activeElement;
    const prior = focused && list.contains(focused) ?
      focused.parentElement?.querySelector<HTMLButtonElement>("button[data-id]") : null;
    visible.clear();
    const fragment = document.createDocumentFragment();
    append(fragment, shown, 0);
    list.replaceChildren(fragment);
    empty.hidden = !error && shown.length > 0;
    if (!empty.hidden) {
      empty.textContent = error ? t("页内书签读取失败", "Could not load bookmarks")
        : !retry.hidden ? t("大纲刷新失败", "Could not refresh outline")
        : flat && !bookmarksOnly(headings).length ? t("本页暂无书签", "No bookmarks on this page")
        : !toggle.hidden && query ? t("没有匹配项", "No matches")
        : !toggle.hidden ? t("暂无标题或页内书签", "No headings or bookmarks yet")
        : headings.length ? t("没有匹配的标题", "No matching headings")
        : t("暂无标题，添加标题后将在这里显示。", "Headings will appear here as you add them.");
    }
    highlight();
    if (prior) {
      const next = visible.get(prior.dataset.id!);
      const button = prior === focused ? next : next?.previousElementSibling;
      if (button instanceof HTMLButtonElement) button.focus({ preventScroll: true });
    }
    list.scrollTop = scroll;
  }

  function mode(onlyBookmarks: boolean) {
    flat = onlyBookmarks;
    const title = flat ? t("页内书签", "Bookmarks") : t("大纲", "Outline");
    element.querySelector("strong")!.textContent = title;
    element.setAttribute("aria-label", title);
    search.placeholder = flat ? t("搜索页内书签", "Search bookmarks") : toggle.hidden
      ? t("搜索标题", "Search headings") : t("搜索标题和书签", "Search headings and bookmarks");
    search.setAttribute("aria-label", search.placeholder);
    toggle.setAttribute("aria-pressed", String(flat));
    toggle.title = flat ? t("返回完整大纲", "Return to full outline") : t("只看页内书签", "Bookmarks only");
    depth.disabled = flat;
  }

  toggle.onclick = () => {
    if (!flat) treeScroll = list.scrollTop;
    mode(!flat);
    filter();
    render(flat ? 0 : treeScroll);
  };
  pin.onclick = () => {
    const pinned = pin.getAttribute("aria-pressed") !== "true";
    pin.setAttribute("aria-pressed", String(pinned));
    pin.title = pinned ? t("取消固定大纲", "Unpin outline") : t("固定大纲", "Pin outline");
    pin.setAttribute("aria-label", pin.title);
    close.hidden = !pinned;
    config.pin(pinned);
  };
  depth.onchange = () => {
    setDepth(shown, depth.value === "all" ? 6 : Number(depth.value), folds());
    render();
  };
  search.oninput = () => {
    const term = search.value.trim().toLowerCase();
    if (query === term) return;
    if (!query) {
      browsingScroll = list.scrollTop;
      browsingDepth = depth.value;
    }
    query = term;
    searchFolds.clear();
    depth.value = query ? "all" : browsingDepth;
    filter();
    render(query ? 0 : browsingScroll);
  };

  function update(data: Heading[] | null, bookmarks?: "ready" | "error") {
    error = bookmarks === "error";
    retry.hidden = data !== null && !error;
    toggle.hidden = bookmarks !== "ready";
    mode(flat && !toggle.hidden);
    headings = data ?? [];
    if (!headings.length) currentId = "";
    parents.clear();
    indexParents(headings, parents);
    if (data) {
      for (const map of [config.folds, searchFolds]) {
        for (const id of map.keys()) if (!parents.has(id)) map.delete(id);
      }
    }
    filter();
    render();
  }

  function current(id: string, reveal: boolean) {
    currentId = id;
    if (reveal && parents.has(id)) {
      if (!visible.has(id)) {
        for (let parent = parents.get(id); parent; parent = parents.get(parent)) {
          folds().set(parent, false);
        }
        depth.value = "";
        render();
      }
      const row = visible.get(id)?.parentElement;
      if (row) list.scrollTop = Math.max(0, row.offsetTop + (row.offsetHeight - list.clientHeight) / 2);
    }
    highlight();
  }

  return { element, update, current, get hasHeadings() { return headings.length > 0; } };
}
