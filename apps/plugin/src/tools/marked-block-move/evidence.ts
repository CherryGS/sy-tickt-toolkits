import type { Context, Post } from "./engine";

const selector = "[data-node-id]";
const unsupported = '[data-type="NodeBlockQueryEmbed"], [data-type="NodeAttributeView"], [data-sb-layout="col"], [custom-sy-list-mindmap="1"]';

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Missing or conflicting block evidence");
}

function valid(id?: string): id is string {
  return !!id && /^\d{14}-[a-z0-9]{7}$/.test(id);
}

function id(element: Element) {
  const value = element.getAttribute("data-node-id") ?? "";
  check(valid(value));
  return value;
}

export function identify({ protyle, blocks }: Context) {
  const root: string = protyle.block.rootID;
  const notebook: string = protyle.notebookId;
  const editor: HTMLElement = protyle.wysiwyg.element;
  check(valid(root) && valid(notebook) && editor.ownerDocument === document && editor.isConnected &&
    !protyle.disabled && !protyle.lite && !protyle.options?.backlinkData && !editor.closest(".protyle-lite-fragment"));
  const ids = blocks.map(block => {
    check(editor.contains(block) && !block.closest(unsupported) && !block.querySelector(unsupported));
    check(block.parentElement === blocks[0]!.parentElement);
    if (block.dataset.type === "NodeListItem") {
      check(blocks.length === 1 && block.parentElement?.dataset.type === "NodeList");
    } else {
      check(block.parentElement === editor && ["NodeHeading", "NodeParagraph"].includes(block.dataset.type!));
    }
    return id(block);
  });
  check(ids.length && new Set(ids).size === ids.length);
  return { root, notebook, ids };
}

export type Selection = ReturnType<typeof identify>;

// The kernel can emit the same block attributes in a different order on
// consecutive reads. Preserve every value, child and text node in the comparison.
function canonical(block: HTMLElement) {
  const copy = block.cloneNode(true) as HTMLElement;
  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    const attributes = Array.from(element.attributes);
    for (const attr of attributes) element.removeAttributeNode(attr);
    attributes.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const attr of attributes) element.setAttributeNodeNS(attr);
  }
  return copy;
}

function find(scope: ParentNode, ids: string[]) {
  const wanted = new Set(ids);
  const blocks = Array.from(scope.querySelectorAll<HTMLElement>(selector))
    .filter(node => wanted.has(node.dataset.nodeId!));
  check(blocks.length === ids.length && blocks.every((block, i) => id(block) === ids[i]));
  return blocks;
}

function children(scope: ParentNode) {
  return Array.from(scope.children).filter((item): item is HTMLElement => item.hasAttribute("data-node-id"));
}

function section(node: HTMLElement) {
  if (node.dataset.type !== "NodeHeading" || node.getAttribute("fold") !== "1") return [];
  const level = node.dataset.subtype;
  check(level && /^h[1-6]$/.test(level));
  const members: HTMLElement[] = [];
  for (let next = node.nextElementSibling; next; next = next.nextElementSibling) {
    if (!next.matches(selector)) continue;
    if (next.getAttribute("data-type") === "NodeHeading" && next.getAttribute("data-subtype")! <= level) break;
    members.push(next as HTMLElement);
  }
  return members;
}

function position(node: HTMLElement, scope: ParentNode) {
  const path = [];
  for (let item = node; ; item = item.parentElement!) {
    let previous = item.previousElementSibling;
    let next = item.nextElementSibling;
    while (previous && !previous.matches(selector)) previous = previous.previousElementSibling;
    while (next && !next.matches(selector)) next = next.nextElementSibling;
    path.push([previous && id(previous), id(item), next && id(next)]);
    if (item.parentNode === scope) return path;
  }
}

function descendants(node: HTMLElement) {
  return Array.from(node.querySelectorAll<HTMLElement>(selector), id);
}

function structure(node: HTMLElement) {
  return JSON.stringify([node.dataset.type, ...Array.from(node.querySelectorAll<HTMLElement>(selector),
    child => [id(child), child.dataset.type, child.parentElement?.closest(selector)?.getAttribute("data-node-id")])]);
}

export async function readDocument({ root, notebook, ids }: Selection, post: Post) {
  // getBlockDOM on the document includes folded blocks omitted by the
  // paginated editor. Parse inertly so assets and embeds aren't activated.
  const [info, result] = await Promise.all([
    post("/api/block/getBlockInfo", { id: ids[0], notebook }),
    post("/api/block/getBlockDOM", { id: root, notebook }),
  ]);
  check(info.rootID === root && info.box === notebook && result.id === root && typeof result.dom === "string" && result.dom);
  const template = document.createElement("template");
  template.innerHTML = result.dom;
  return template.content;
}

export async function evidence(selection: Selection, post: Post, snapshot?: DocumentFragment) {
  const tree = snapshot ?? await readDocument(selection, post);
  const blocks = find(tree, selection.ids);
  const groups = await Promise.all(blocks.map(async block => {
    check(block.parentNode === blocks[0]!.parentNode);
    const members = section(block);
    if (block.dataset.type === "NodeHeading" && block.getAttribute("fold") === "1") {
      const saved = await post("/api/block/getHeadingChildrenIDs", { id: id(block) });
      check(Array.isArray(saved) && saved.length === members.length && members.every((node, i) => id(node) === saved[i]));
    }
    return [block, ...members];
  }));
  const moving = groups.flat();
  const order = moving.map(id);
  const subtrees = moving.map(descendants);
  const all = [...order, ...subtrees.flat()];
  check(new Set(all).size === all.length);
  const signature = JSON.stringify(moving.map(block => {
    const copy = canonical(block);
    // Absolute page indices can change after unrelated edits.
    copy.removeAttribute("data-node-index");
    return [position(block, tree), copy.outerHTML];
  }));
  const item = blocks[0]!.dataset.type === "NodeListItem";
  return {
    tree, blocks, signature, order, structures: moving.map(structure), all, item,
    folded: moving.length > blocks.length,
    nested: item && subtrees[0]!.length > 1,
  };
}

type Evidence = Awaited<ReturnType<typeof evidence>>;

export function live(ctx: Context, original: Selection, saved: Evidence) {
  const current = identify(ctx);
  check(current.root === original.root && current.notebook === original.notebook && current.ids.join() === original.ids.join());
  const editor: HTMLElement = ctx.protyle.wysiwyg.element;
  const blocks = find(editor, original.ids);
  for (const [i, node] of blocks.entries()) {
    const block = saved.blocks[i]!;
    check(node === ctx.blocks[i] && node.dataset.type === block.dataset.type &&
      node.dataset.subtype === block.dataset.subtype && node.getAttribute("fold") === block.getAttribute("fold"));
    const content = (element: HTMLElement) => {
      // The live renderer adds incoming-reference counts to the block IAL,
      // including nested blocks, while getBlockDOM omits these derived badges.
      const copy = canonical(element);
      // After native undo, SiYuan can leave the previous timestamp in
      // the editor. Compare content against the saved timestamp on this
      // clone only. The full saved signature still detects later changes.
      const updated = block.getAttribute("updated");
      const rendered = copy.getAttribute("updated");
      if (updated && rendered && /^\d{14}$/.test(updated) && /^\d{14}$/.test(rendered) && rendered < updated) {
        copy.setAttribute("updated", updated);
      }
      copy.removeAttribute("refcount");
      copy.querySelectorAll("[data-node-id][refcount]").forEach(child => child.removeAttribute("refcount"));
      for (const name of Array.from(copy.style)) {
        if (name.startsWith("--drag-")) copy.style.removeProperty(name);
      }
      if (!copy.style.length) copy.removeAttribute("style");
      return ctx.protyle.lute.BlockDOM2Md(copy.outerHTML);
    };
    const markdown = content(block);
    check(typeof markdown === "string" && markdown.length && markdown === content(node));
    check(descendants(node).join() === descendants(block).join());
    // The editor can omit siblings at page edges and inside folded sections.
    // Compare every loaded neighbor, including the enclosing list's position.
    const path = position(node, editor);
    const expected = position(block, saved.tree);
    check(path.length === expected.length);
    for (const [depth, [previous, self, next]] of path.entries()) {
      const [before, current, after] = expected[depth]!;
      check(self === current);
      if (previous && previous !== before) check(section(find(saved.tree, [previous])[0]!).at(-1)?.dataset.nodeId === before);
      if (next && next !== after) check(section(find(saved.tree, [self!])[0]!).at(-1)?.nextElementSibling?.getAttribute("data-node-id") === next);
    }
  }
  return editor;
}

// A partial editor can still expose an unsaved change. Verify the loaded
// subset before distinguishing missing pages from a stale original.
export function checkLoaded(protyle: any, original: Selection, saved: Evidence) {
  const editor: HTMLElement = protyle.wysiwyg.element;
  if (!editor.isConnected || protyle.block.rootID !== original.root) return false;
  const loaded = new Set(Array.from(editor.querySelectorAll<HTMLElement>(selector), node => node.dataset.nodeId));
  const ids = original.ids.filter(key => loaded.has(key));
  if (ids.length) {
    const blocks = saved.blocks.filter(node => loaded.has(id(node)));
    live({ protyle, blocks: find(editor, ids) }, { ...original, ids }, { ...saved, blocks });
  }
  return ids.length === original.ids.length;
}

export function sourceEditor(protyle: any, original: Selection, saved: Evidence) {
  const editor: HTMLElement = protyle.wysiwyg.element;
  if (!editor.isConnected || protyle.block.rootID !== original.root) return;
  return live({ protyle, blocks: find(editor, original.ids) }, original, saved);
}

export function destination(source: Evidence, target: Evidence, side: "before" | "after") {
  const anchor = target.blocks[0]!;
  check(!source.all.includes(id(anchor)) && (!target.item || source.item));
  const boundary = side === "before" ? id(anchor) : target.order.at(-1)!;
  const parent = anchor.parentElement?.dataset.nodeId;
  const wrap = source.item && !target.item;
  const siblings = children(anchor.parentNode!).map(id);
  const matches = (order: string[]) => {
    const index = order.indexOf(boundary);
    const offset = side === "before" ? index - source.order.length : index + 1;
    return index >= 0 && source.order.every((value, i) => order[offset + i] === value);
  };
  if (!wrap) check(!matches(siblings));
  else {
    // Moving the only item in an adjacent list would merely replace its wrapper.
    const list = source.blocks[0]!.parentElement!;
    if (children(list).length === 1) check(!matches(siblings.map(key => key === id(list) ? source.order[0]! : key)));
  }
  return (tree: DocumentFragment) => {
    const current = find(tree, [id(anchor)])[0]!;
    check(current.parentElement?.dataset.nodeId === parent);
    const siblings = children(current.parentNode!).map(id);
    const start = siblings.indexOf(id(anchor));
    check(target.order.every((key, i) => siblings[start + i] === key));
    const moved = find(tree, source.order);
    const container = wrap ? moved[0]!.parentElement : undefined;
    if (wrap) check(container?.dataset.type === "NodeList" && children(container).length === 1);
    for (const [i, node] of moved.entries()) {
      check(node.parentNode === (container || current.parentNode));
      check(structure(node) === source.structures[i]);
    }
    const order = children(current.parentNode!).map(node => node === container ? id(moved[0]!) : id(node));
    return matches(order);
  };
}
