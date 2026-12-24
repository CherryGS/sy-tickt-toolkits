import type { IEventBusMap, Plugin } from "siyuan";
import { Hover, type HoverOptions, type Link, type Request } from "../tools/link-hover-card";

type Post = typeof import("siyuan").fetchSyncPost;

function forward(post: Post): Request {
  return async (url, responseEncoding, signal) => {
    const result = await post("/api/network/forwardProxy", {
      url, method: "GET", timeout: 6500, redirect: false, responseEncoding,
    }, undefined, false, signal);
    if (result.code !== 0) throw new Error("Network forwarding failed");
    const data = result.data;
    if (data?.url !== url || data.bodyEncoding !== responseEncoding ||
        !Number.isInteger(data.status) || typeof data.body !== "string" ||
        typeof data.contentType !== "string" || !data.headers || typeof data.headers !== "object") {
      throw new Error("Invalid forwarded response");
    }
    const headers = new Headers();
    for (const [key, values] of Object.entries(data.headers)) {
      if (/^(?:retry-after|x-ratelimit-remaining|x-ratelimit-reset)$/i.test(key) &&
          Array.isArray(values) && typeof values[0] === "string") headers.set(key, values[0]);
    }
    return { status: data.status, headers, contentType: data.contentType, body: data.body };
  };
}

const editor = '.protyle-wysiwyg [data-type~="a"][data-href]';
const preview = ".protyle-preview .b3-typography a[href]";
const excluded = '.av, [data-type="NodeAttributeView"], .img, button, [hidden], .fn__none';

function noteLink(target: Element) {
  const element = target.closest(editor + ", " + preview);
  if (!element || element.closest(excluded) || element.querySelector("img, .img")) return;
  return element;
}

function describe(element: Element, event: MouseEvent, dismiss: () => void): Link {
  const rendered = element.matches(preview);
  const address = element.getAttribute(rendered ? "href" : "data-href")!;
  const title = element.getAttribute(rendered ? "title" : "data-title") ?? "";
  const rect = Array.from(element.getClientRects()).find(r =>
    r.top <= event.clientY && r.bottom >= event.clientY) ?? element.getBoundingClientRect();
  return {
    element, address, title, rect, pointerX: event.clientX,
    suppressHint() {
      if (rendered && title) element.removeAttribute("title");
      const observer = new MutationObserver(changes => {
        if (!element.isConnected || noteLink(element) !== element ||
            changes.some(change => element.contains(change.target) || change.attributeName === "data-node-id" ||
              Array.from(change.removedNodes).some(node => node.contains(element)))) dismiss();
      });
      observer.observe(element, {
        childList: true, characterData: true, subtree: true,
        attributeFilter: ["href", "title", "data-type", "data-href", "data-title", "class"],
      });
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        observer.observe(parent, { childList: true, attributeFilter: ["class", "hidden", "data-node-id"] });
      }
      return () => {
        observer.disconnect();
        if (rendered && title && !element.hasAttribute("title")) element.setAttribute("title", title);
      };
    },
  };
}

export function connectLinkHoverCard(plugin: Plugin, post: Post, getOptions?: () => HoverOptions) {
  const hover = new Hover(forward(post), getOptions?.());
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  function tooltip({ detail }: CustomEvent<IEventBusMap["before-show-tooltip"]>) {
    if (hover.active(detail.target) && detail.message.startsWith('<span style="word-break: break-all">')) {
      detail.message = "";
    }
  }
  plugin.eventBus.on("before-show-tooltip", tooltip);
  document.addEventListener("mouseover", event => {
    if (!(event.target instanceof Element) || event.buttons) return;
    const link = noteLink(event.target);
    if (link && event.relatedTarget instanceof Node && link.contains(event.relatedTarget)) return;
    hover.enter(event.target, link && describe(link, event, hover.dismiss), event);
  }, options);
  document.addEventListener("mouseout", event => {
    if (hover.inside(event.target) && !hover.inside(event.relatedTarget)) hover.leave();
  }, options);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") hover.dismiss();
  }, options);
  document.addEventListener("keyup", event => hover.release(event.key), options);
  for (const action of ["mousedown", "click", "contextmenu", "beforeinput", "scroll"]) {
    document.addEventListener(action, event => {
      if (!hover.inCard(event.target)) hover.dismiss();
    }, options);
  }
  window.addEventListener("blur", hover.dismiss, { signal: listeners.signal });
  window.addEventListener("resize", hover.dismiss, options);
  function close() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    plugin.eventBus.off("before-show-tooltip", tooltip);
    hover.close();
  }
  window.addEventListener("pagehide", close, options);
  return Object.assign(close, {
    refresh() {
      if (!listeners.signal.aborted) hover.refresh(getOptions?.());
    },
  });
}
