import { t } from "../../locale";
import type * as SiYuan from "siyuan";
import { attribute, decode } from "../../tools/page-bookmarks";
import { current, project } from "../page-bookmarks/data";
import { withBookmarks, type Heading, type OutlineTarget } from "../../tools/hover-outline";

type Host = Pick<typeof SiYuan, "fetchSyncPost" | "openTab">;
type Protyle = SiYuan.IProtyle;
const blockId = /^\d{14}-[a-z0-9]{7}$/;

// SiYuan returns paths at the first level, then blocks below. Markup is
// parsed only in an inert template. Nothing from the host enters the UI as HTML.
export function headings(data: (SiYuan.SearchPath | null)[] | null, root: string) {
  const ids = new Set<string>();
  const template = document.createElement("template");
  function parse(item: SiYuan.SearchPath | SiYuan.SearchBlock | null, parent: number): Heading {
    if (!item || !blockId.test(item.id) || ids.has(item.id) || !/^h[1-6]$/.test(item.subType)) {
      throw Error("Invalid outline");
    }
    ids.add(item.id);
    const level = Number(item.subType[1]);
    if (level <= parent || ("rootID" in item && item.rootID !== root)) throw Error("Invalid heading");
    const text = "content" in item ? item.content : item.name;
    template.innerHTML = text;
    for (const img of template.content.querySelectorAll("img")) img.replaceWith(img.alt);
    const title = (template.content.textContent ?? "").replace(/\s+/g, " ").trim() || t("无标题", "Untitled");
    const children = "content" in item ? item.children : item.blocks;
    return {
      id: item.id, level, title: item.number ? item.number + " " + title : title,
      children: (children ?? []).map(child => parse(child, level)),
    };
  }
  return { tree: (data ?? []).map(item => parse(item, 0)), ids };
}

function visible(element: HTMLElement) {
  return element.isConnected && element.clientWidth > 0 && element.clientHeight > 0;
}

// A caret may remain far above the view after scrolling. Use its actual
// rectangle, not the containing paragraph which can span several screens.
export function readingBlock(body: HTMLElement, viewport: HTMLElement) {
  const rect = viewport.getBoundingClientRect();
  const selection = body.ownerDocument.getSelection();
  if (selection?.isCollapsed && selection.rangeCount && body.contains(selection.focusNode)) {
    const range = selection.getRangeAt(0);
    let caret = range.getBoundingClientRect();
    // Chromium can return an empty rect at element boundaries. Measure
    // the adjacent text without changing the editor's selection.
    if (!caret.height && range.startContainer instanceof Element) {
      const nodes = range.startContainer.childNodes;
      const next = nodes[range.startOffset];
      const text = next ?? nodes[range.startOffset - 1];
      if (text instanceof Text && text.length) {
        const probe = range.cloneRange();
        const start = next ? 0 : text.length - 1;
        probe.setStart(text, start);
        probe.setEnd(text, start + 1);
        caret = probe.getBoundingClientRect();
      }
    }
    if (caret.height && caret.bottom > rect.top && caret.top < rect.bottom) {
      const node = range.startContainer;
      const block = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-node-id]");
      if (block && body.contains(block) && !block.closest('[data-type="NodeBlockQueryEmbed"]')) return block;
    }
  }
  for (const node of body.children) {
    if (!(node instanceof HTMLElement) || !node.dataset.nodeId) continue;
    const box = node.getBoundingClientRect();
    if (box.height && box.bottom > rect.top && box.top < rect.bottom) return node;
  }
}

function position(element: HTMLElement, width: number, gap: number, viewport: HTMLElement, rail: HTMLElement) {
  const rect = viewport.getBoundingClientRect();
  const anchor = rail.getBoundingClientRect();
  const right = Math.min(innerWidth - 8, anchor.left - gap);
  const left = Math.max(rect.left + 6, right - width, 4);
  const top = Math.max(6, rect.top + 8);
  const bottom = Math.min(innerHeight - 6, rect.bottom - 8);
  const height = Math.min(540, Math.max(0, bottom - top));
  Object.assign(element.style, {
    left: left + "px", top: Math.round((top + bottom - height) / 2) + "px",
    width: Math.max(0, right - left) + "px", height: height + "px",
  });
}

function watch(body: HTMLElement, viewport: HTMLElement, rail: HTMLElement,
  signal: AbortSignal, follow: () => void, reload: () => void, bookmarks: boolean) {
  viewport.addEventListener("scroll", follow, { signal, passive: true });
  document.addEventListener("selectionchange", follow, { signal });
  window.addEventListener("resize", follow, { signal });
  const resize = new ResizeObserver(follow);
  resize.observe(viewport);
  resize.observe(rail);
  const heading = '[data-type="NodeHeading"]' + (bookmarks ? `, [${attribute}]` : "");
  const changed = (node: Node) => node instanceof Element && (node.matches(heading) || node.querySelector(heading));
  const edits = new MutationObserver(records => {
    follow();
    if (records.some(record => {
      const node = record.target;
      return (node instanceof Element ? node : node.parentElement)?.closest(heading) ||
        record.type === "attributes" || [...record.addedNodes, ...record.removedNodes].some(changed);
    })) reload();
  });
  edits.observe(body, { childList: true, subtree: true, characterData: true,
    attributeFilter: ["data-type", "data-subtype", ...(bookmarks ? [attribute] : [])] });
  signal.addEventListener("abort", () => {
    resize.disconnect();
    edits.disconnect();
  }, { once: true });
}

function bounded(signal: AbortSignal) {
  return AbortSignal.any([signal, AbortSignal.timeout(6000)]);
}

export function targetFor(editor: Protyle, rail: HTMLElement, host: Host, bookmarks = false): OutlineTarget | undefined {
  const root = editor.block.rootID;
  const body = editor.wysiwyg?.element;
  const viewport = editor.contentElement;
  const tab = editor.model?.parent;
  const notebook = editor.notebookId;
  if (!root || !blockId.test(root) || !body || !viewport || !tab || !notebook || editor.lite ||
      !editor.element.closest('[data-type="wnd"]') || !editor.element.contains(rail) ||
      editor.scroll?.element.parentElement !== rail) return;
  const live = () => editor.block.rootID === root && editor.notebookId === notebook &&
    editor.wysiwyg?.element === body && editor.contentElement === viewport &&
    editor.model?.parent === tab && visible(viewport) && visible(rail) && visible(body);
  if (!live()) return;
  const post = host.fetchSyncPost;
  const read = async (signal: AbortSignal) => {
    const result = await post("/api/outline/getDocOutline", { id: root, notebook, preview: false }, undefined, false, bounded(signal));
    if (result.code !== 0) throw Error("Outline unavailable");
    return headings(result.data, root);
  };
  let marks = new Set<string>();
  let failed = false;
  let known = new Set<string>();
  let last: { block: string; id: string } | undefined;
  return {
    root, live, editor: editor.element,
    get bookmarks() { return bookmarks ? failed ? "error" as const : "ready" as const : undefined; },
    place: (element, width, gap) => position(element, width, gap, viewport, rail),
    watch: (signal, follow, reload) => watch(body, viewport, rail, signal, follow, reload, bookmarks),
    async read(signal) {
      const result = await read(signal);
      signal.throwIfAborted();
      let next = new Set<string>();
      let error = false;
      if (bookmarks) {
        try {
          const data = await project(post, root, body, result.ids, bounded(signal));
          result.tree = withBookmarks(result.tree, data.order, data.marks);
          next = new Set(data.marks.keys());
        } catch {
          error = true;
        }
      }
      signal.throwIfAborted();
      marks = next;
      failed = error;
      last = undefined;
      known = result.ids;
      return result.tree;
    },
    async locate(signal) {
      const block = readingBlock(body, viewport);
      const id = block?.dataset.nodeId;
      if (!block || !id || !blockId.test(id)) return "";
      if (known.has(id) || marks.has(id)) return id;
      if (marks.size) {
        const parent = block.parentElement?.closest<HTMLElement>(`[data-node-id][${attribute}]`)?.dataset.nodeId;
        if (parent && marks.has(parent)) return parent;
      }
      if (last?.block === id) return last.id;
      // The common scrolling case is a run of ordinary paragraphs.
      // Ask SiYuan for context across fragment and container boundaries.
      if (block.parentElement === body) {
        for (let node = block; node; ) {
          const key = node.dataset.nodeId;
          if (key && known.has(key)) return key;
          if (node.dataset.type !== "NodeParagraph") break;
          const previous = node.previousElementSibling;
          if (!(previous instanceof HTMLElement)) break;
          node = previous;
        }
      }
      // A dynamically loaded fragment can start in the middle of a section.
      const result = await post("/api/block/getBlockBreadcrumb", { id, notebook, excludeTypes: [] }, undefined, false, bounded(signal));
      signal.throwIfAborted();
      if (result.code !== 0 || !result.data) return "";
      const heading = result.data.reverse().find(node => node && known.has(node.id));
      last = { block: id, id: heading?.id ?? "" };
      return last.id;
    },
    async jump(id, signal) {
      const marked = marks.has(id);
      if (!known.has(id) && !marked) throw Error("Unknown block");
      const [fresh, fold] = await Promise.all([
        marked ? current(post, root, id, bounded(signal)).then(value => decode(value) !== undefined)
          : read(signal).then(data => data.ids.has(id)),
        post("/api/block/checkBlockFold", { id, notebook }, undefined, false, bounded(signal)),
      ]);
      signal.throwIfAborted();
      if (fold.code !== 0 || !fresh || !live() || (marked && !marks.has(id))) throw Error("Stale heading");
      // openTab selects the active matching editor when a document appears
      // in two splits. Activate this view only for a deliberate title click.
      if (!editor.element.closest(".layout__wnd--active")) {
        tab.parent.switchTab(tab.headElement, false, false, false, false, false);
      }
      if (!live() || !editor.element.closest(".layout__wnd--active") ||
          !tab.headElement.classList.contains("item--focus")) throw Error("Inactive view");
      signal.throwIfAborted();
      const action: SiYuan.TProtyleAction[] = fold.data.isFolded
        ? ["cb-get-focus", "cb-get-all", "cb-get-html", "cb-get-outline"]
        : ["cb-get-focus", "cb-get-outline", "cb-get-setid", "cb-get-context", "cb-get-html"];
      const opened = await host.openTab({ app: editor.app, doc: { id, action }, removeCurrentTab: false });
      if (opened !== tab) throw Error("Could not open heading");
    },
  };
}
