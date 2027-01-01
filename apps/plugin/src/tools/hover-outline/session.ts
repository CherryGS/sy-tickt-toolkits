import { t } from "../../locale";
import { draggable } from "./drag";
import { createPanel, type Heading, type OutlineOptions } from "./panel";

export interface OutlineTarget {
  editor: HTMLElement;
  readonly bookmarks?: "ready" | "error" | undefined;
  root: string;
  live(): boolean;
  read(signal: AbortSignal): Promise<Heading[]>;
  locate(signal: AbortSignal): Promise<string>;
  jump(id: string, signal: AbortSignal): Promise<void>;
  place(element: HTMLElement, width: number, gap: number): void;
  watch(signal: AbortSignal, follow: () => void, reload: () => void): void;
}

type Panel = ReturnType<typeof createPanel>;
type Visit = {
  target: OutlineTarget;
  life: AbortController;
  panel?: Panel;
  drag?: ReturnType<typeof draggable>;
  pinned: boolean;
  inside: boolean;
  reveal: boolean;
  loading?: AbortController;
  locating?: AbortController;
  jumping?: AbortController;
};

export function outlineSession(options: () => OutlineOptions, warn: (text: string) => void) {
  const memory = new Map<string, Map<string, boolean>>();
  let active: Visit | undefined;
  let timer: number | undefined;
  let reloadTimer: number | undefined;
  let frame: number | undefined;
  let closed = false;

  function dismiss() {
    const old = active;
    active = undefined;
    clearTimeout(timer);
    clearTimeout(reloadTimer);
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    old?.life.abort();
    old?.panel?.element.remove();
  }

  function valid(v: Visit) {
    if (v !== active) return false;
    if (v.target.live()) return true;
    dismiss();
    return false;
  }

  function locate(v: Visit) {
    if (!v.panel || !valid(v)) return;
    v.locating?.abort();
    if (!v.panel.hasHeadings) return;
    v.locating = new AbortController();
    const signal = AbortSignal.any([v.life.signal, v.locating.signal]);
    void v.target.locate(signal).catch(() => "").then(id => {
      if (signal.aborted || !valid(v)) return;
      v.panel?.current(id, v.reveal);
      v.reveal = false;
    });
  }

  function place(v: Visit, panel: Panel) {
    if (!v.drag?.place()) v.target.place(panel.element, options().width, options().leave ? 8 : 0);
  }

  function follow(v: Visit) {
    if (frame !== undefined || !valid(v)) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!valid(v) || !v.panel) return;
      place(v, v.panel);
      locate(v);
    });
  }

  async function jump(v: Visit, id: string) {
    if (!valid(v)) return;
    v.jumping?.abort();
    v.jumping = new AbortController();
    v.reveal = false;
    v.locating?.abort();
    const signal = AbortSignal.any([v.life.signal, v.jumping.signal]);
    try {
      await v.target.jump(id, signal);
      if (signal.aborted || !valid(v)) return;
      if (options().closeOnJump && !v.pinned) dismiss();
      else v.panel?.current(id, false);
    } catch {
      if (signal.aborted || !valid(v)) return;
      warn(t("未能在当前文档定位目标，请重新选择。", "Target not found in this document. Choose another item."));
      void load(v);
    }
  }

  function mount(v: Visit) {
    const { remember, depth } = options();
    const folds = memory.get(v.target.root) ?? new Map<string, boolean>();
    if (remember) memory.set(v.target.root, folds);
    const panel = createPanel({
      depth, folds, jump: id => { void jump(v, id); },
      retry: () => { void load(v); },
      close: () => { if (active === v) dismiss(); },
      pin(pinned) {
        if (!valid(v)) return;
        v.pinned = pinned;
        if (pinned) clearTimeout(timer);
        else closeIfOutside(v);
      },
    });
    document.body.append(panel.element);
    v.panel = panel;
    v.drag = draggable(panel.element, () => closeIfOutside(v));
    // A slow initial lookup may be superseded by resize or a newer selection.
    // Stop trying to center as soon as the reader starts using the list.
    const browsing = () => { v.reveal = false; };
    for (const event of ["wheel", "pointerdown", "keydown"]) {
      panel.element.addEventListener(event, browsing, { once: true, passive: true });
    }
    v.target.watch(v.life.signal, () => follow(v), () => {
      if (!valid(v)) return;
      clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => void load(v), 400);
    });
    return panel;
  }

  async function load(v: Visit) {
    if (!valid(v)) return;
    v.loading?.abort();
    v.loading = new AbortController();
    const signal = AbortSignal.any([v.life.signal, v.loading.signal]);
    try {
      const headings = await v.target.read(signal);
      if (signal.aborted || !valid(v)) return;
      const panel = v.panel ?? mount(v);
      if (!headings.length) v.jumping?.abort();
      panel.update(headings, v.target.bookmarks);
      place(v, panel);
      locate(v);
    } catch {
      if (signal.aborted || !valid(v)) return;
      if (v.panel && v.pinned) {
        v.jumping?.abort();
        v.locating?.abort();
        v.panel.update(null);
        return;
      }
      dismiss();
      warn(t("大纲读取失败，请重新悬停重试。", "Could not load the outline. Hover again to retry."));
    }
  }

  function enter(target: OutlineTarget) {
    if (closed) return;
    if (active && valid(active)) {
      if (active?.target.editor === target.editor && active.target.root === target.root) return stay();
      if (active?.pinned || active?.drag?.dragging) return;
    }
    dismiss();
    const v: Visit = {
      target, life: new AbortController(), pinned: false, inside: true,
      reveal: options().locate,
    };
    active = v;
    timer = window.setTimeout(() => void load(v), options().delay);
  }
  function stay() {
    if (!active || active.inside) return;
    active.inside = true;
    clearTimeout(timer);
  }
  function leave() {
    if (!active || !active.inside) return;
    active.inside = false;
    closeIfOutside(active);
  }
  function closeIfOutside(v: Visit) {
    if (active !== v || v.inside || v.pinned || v.drag?.dragging) return;
    if (!v.panel || !options().leave) return dismiss();
    timer = window.setTimeout(dismiss, options().leave);
  }
  return {
    enter, stay, leave, dismiss,
    get owner() { return active?.target.editor; },
    get pinned() { return !!active?.pinned; },
    get element() { return active?.panel?.element; },
    interacting() { if (!active?.pinned) dismiss(); },
    forget(root: string) { memory.delete(root); },
    refresh() {
      if (!options().remember) memory.clear();
      if (active) dismiss();
    },
    close() {
      closed = true;
      dismiss();
      memory.clear();
    },
  };
}
