import type * as SiYuan from "siyuan";
import { outlineSession, type OutlineOptions } from "../../tools/hover-outline";
import { targetFor } from "./host";

const controls = ".protyle-scroll__bar, .protyle-scroll__up, .protyle-scroll__down";
const trigger = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>(controls) : null;
type ViewEvent = CustomEvent<{ protyle: SiYuan.IProtyle }>;

export function connectHoverOutline(plugin: SiYuan.Plugin, sy: typeof SiYuan, settings: () => OutlineOptions,
  bookmarks = () => false) {
  const noop = () => {};
  if (!["desktop", "desktop-window", "browser-desktop"].includes(sy.getFrontend()) || window.siyuan.isPublish) {
    return Object.assign(noop, { refresh: noop });
  }
  const session = outlineSession(settings, text => sy.showMessage(text, 3500, "error"));
  const handlers = new AbortController();
  const events = { signal: handlers.signal, capture: true };
  const editors = () => sy.getAllEditor().map(instance => instance.protyle);
  const inPanel = (node: EventTarget | null) => node instanceof Node && session.element?.contains(node);
  const belongs = (node: EventTarget | null) => inPanel(node) ||
    (session.owner && trigger(node)?.closest(".protyle") === session.owner);

  document.addEventListener("mouseover", event => {
    if (event.buttons) return;
    if (inPanel(event.target)) return session.stay();
    const part = trigger(event.target);
    if (!part || part === trigger(event.relatedTarget)) return;
    const rail = part.closest<HTMLElement>(".protyle-scroll");
    const parent = part.closest(".protyle");
    if (!rail || !parent) return;
    const editor = editors().find(ed => ed.element === parent);
    const target = editor && targetFor(editor, rail, sy, bookmarks());
    if (target) session.enter(target);
  }, events);
  document.addEventListener("mouseout", event => {
    if (belongs(event.target) && !belongs(event.relatedTarget)) session.leave();
  }, events);
  document.addEventListener("mousedown", event => {
    if (!inPanel(event.target)) session.interacting();
  }, events);
  // Capturing blur would dismiss the panel between mousedown and click
  // when focus moves from the editor into the search field or a title.
  window.addEventListener("blur", session.interacting, { signal: handlers.signal });
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !session.owner || event.isComposing) return;
    if (session.pinned && !inPanel(document.activeElement)) return;
    if (session.element) {
      event.preventDefault();
      event.stopPropagation();
    }
    session.dismiss();
  }, events);

  function destroyed({ detail: { protyle } }: ViewEvent) {
    if (session.owner === protyle.element) session.dismiss();
    const id = protyle.block.rootID;
    if (id && !editors().some(ed => ed !== protyle && ed.block.rootID === id)) session.forget(id);
  }
  function switched({ detail: { protyle } }: ViewEvent) {
    if (session.owner && session.owner !== protyle.element) session.dismiss();
  }
  function mode({ detail: { protyle } }: ViewEvent) {
    if (session.owner === protyle.element) session.dismiss();
  }
  plugin.eventBus.on("destroy-protyle", destroyed);
  plugin.eventBus.on("switch-protyle", switched);
  plugin.eventBus.on("switch-protyle-mode", mode);
  plugin.eventBus.on("lock-screen", session.dismiss);
  function close() {
    if (handlers.signal.aborted) return;
    handlers.abort();
    session.close();
    plugin.eventBus.off("destroy-protyle", destroyed);
    plugin.eventBus.off("switch-protyle", switched);
    plugin.eventBus.off("switch-protyle-mode", mode);
    plugin.eventBus.off("lock-screen", session.dismiss);
  }
  window.addEventListener("pagehide", close, events);
  return Object.assign(close, { refresh: session.refresh });
}
