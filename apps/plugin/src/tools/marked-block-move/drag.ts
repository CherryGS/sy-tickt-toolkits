import type { Context } from "./engine";

const blockType = "application/siyuan-block";
const gutterType = "application/siyuan-gutter";
const selected = "protyle-wysiwyg--select";

function workspace() {
  const path = window.siyuan.config?.system.workspaceDir;
  if (!path) throw new Error("Workspace unavailable");
  return path.toLowerCase();
}

function dispatch(element: HTMLElement, type: string, transfer: DataTransfer, point?: MouseEventInit) {
  return element.dispatchEvent(new DragEvent(type, {
    dataTransfer: transfer, bubbles: true, cancelable: true, ...point,
  }));
}

function finish(element: HTMLElement, transfer: DataTransfer) {
  try {
    dispatch(element.isConnected ? element : document.body, "dragend", transfer);
  } finally {
    delete window.siyuan.dragElement;
    window.siyuan.dragTitle = "";
  }
}

function project(selection: HTMLElement[], blocks: HTMLElement[]) {
  const prior = new Set(selection);
  const projected = new Set(blocks);
  for (const node of prior) if (!projected.has(node)) node.classList.remove(selected);
  for (const node of projected) if (!prior.has(node)) node.classList.add(selected);
  return () => {
    for (const node of projected) if (!prior.has(node)) node.classList.remove(selected);
    for (const node of prior) node.classList.add(selected);
  };
}

export function start({ protyle, blocks }: Context, ids: string[], menuBlocks: HTMLElement[]) {
  const editor: HTMLElement = protyle.wysiwyg.element;
  const gutter: HTMLElement = protyle.gutter.element;
  const first = blocks[0]!;
  const selection = Array.from(editor.querySelectorAll<HTMLElement>("." + selected));
  const single = menuBlocks.length === 1 && !selection.length;
  if (!gutter.isConnected || window.siyuan.dragElement ||
    (!single && (selection.length !== menuBlocks.length || selection.some((item, i) => item !== menuBlocks[i])))) {
    throw new Error("Selection changed");
  }

  // The menu can outlive the hovered icon. In that case supply just the
  // handle to SiYuan's real gutter listener. Never construct the payload.
  const transfer = new DataTransfer();
  const selector = `button[data-node-id="${ids[0]}"][data-type="${first.dataset.type}"]:not([data-embed-id]):not([data-row-id])`;
  let handle = gutter.querySelector<HTMLElement>(selector + ' > [draggable="true"]');
  let temporary: HTMLButtonElement | undefined;
  if (!handle) {
    temporary = document.createElement("button");
    temporary.dataset.nodeId = ids[0]!;
    temporary.dataset.type = first.dataset.type!;
    if (first.dataset.subtype) temporary.dataset.subtype = first.dataset.subtype;
    handle = document.createElement("span");
    handle.draggable = true;
    temporary.append(handle);
    gutter.append(temporary);
  }
  // SiYuan serializes the editor's selection on dragstart. Project only
  // during this synchronous gesture, without changing the user's selection.
  const restore = project(selection, blocks);
  try {
    const started = dispatch(handle, "dragstart", transfer);
    const types = Array.from(transfer.types);
    const key = types.find(type => type.startsWith(gutterType));
    const path = workspace();
    const fields = key?.slice(gutterType.length).split("\u200b");
    if (!started || !Object.is(window.siyuan.dragElement, editor) ||
      !key || types.length !== 2 || transfer.getData(blockType) !== blockType ||
      fields?.length !== 4 || fields[0] !== first.dataset.type!.toLowerCase() ||
      fields[2] !== ids.join(",") || fields[3] !== path) throw new Error("Unexpected gutter selection");

    const value = transfer.getData(key);
    const data = JSON.parse(value);
    if (data.version !== 1 || data.rootID !== protyle.block.rootID || data.notebookID !== protyle.notebookId ||
      data.html !== editor.innerHTML) throw new Error("Unexpected gutter snapshot");
    return { key, value, path, ids };
  } finally {
    try {
      finish(handle, transfer);
    } finally {
      temporary?.remove();
      restore();
    }
  }
}

export function drop(payload: ReturnType<typeof start>, source: HTMLElement | undefined, ctx: Context,
  side: "before" | "after", submit: () => boolean) {
  const editor: HTMLElement = ctx.protyle.wysiwyg.element;
  const target = ctx.blocks[0]!;
  const indicator = '[class*="dragover__"]';
  if (window.siyuan.dragElement || workspace() !== payload.path || editor.querySelector(indicator)) return;
  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const item = target.dataset.type === "NodeListItem";
  const point = {
    clientX: rect.left + (item ? 8 : rect.width / 2),
    clientY: side === "before" ? rect.top + 2 : rect.bottom - 2,
  };
  const edge = side === "before" ? "dragover__top" : "dragover__bottom";
  const transfer = new DataTransfer();
  transfer.setData(blockType, blockType);
  transfer.setData(payload.key, payload.value);
  if (source) window.siyuan.dragElement = source;
  try {
    // The list dragover handler treats the menu's highlighted target as
    // a dragged source. Show the real local sources only during hit testing.
    let restore: (() => void) | undefined;
    if (item) {
      const ids = new Set(payload.ids);
      const local = source === editor ? Array.from(editor.querySelectorAll<HTMLElement>("[data-node-id]"))
        .filter(node => ids.has(node.dataset.nodeId!)) : [];
      if (source === editor && local.length !== ids.size) return;
      restore = project(Array.from(editor.querySelectorAll("." + selected)), local);
    }
    try {
      dispatch(target, "dragenter", transfer, point);
      // The first over may only populate the editor's cached target.
      dispatch(target, "dragover", transfer, point);
      dispatch(target, "dragover", transfer, point);
    } finally {
      restore?.();
    }
    const indicated = editor.querySelectorAll(indicator);
    const edges = Array.from(target.classList).filter(name => name.startsWith("dragover__"));
    if (indicated.length !== 1 || indicated[0] !== target || edges.length !== 1 ||
      edges[0] !== (item ? edge + "--sibling" : edge)) return;
    if (!submit()) return;
    dispatch(target, "drop", transfer, point);
  } finally {
    finish(editor, transfer);
  }
}
