// @vitest-environment jsdom
import type * as SiYuan from "siyuan";
import { afterEach, expect, it, vi } from "vitest";
import { headings, readingBlock, targetFor } from "./host";
import { connectHoverOutline } from "./index";

const root = "20261212101010-aaaaaaa";
const id = "20261212101011-bbbbbbb";
const child = "20261212101012-ccccccc";
const para = "20261212101013-ddddddd";
const outline = [{ id, subType: "h1", name: "<b>A</b> &amp; B", blocks: [
  { id: child, subType: "h3", rootID: root, content: '<img src=x alt="图"> 标题', children: null },
] }];
const parse = (data: unknown) => headings(data as SiYuan.SearchPath[], root);

function fixture() {
  document.body.innerHTML = `<div data-type="wnd">
    <div class="protyle"><div class="protyle-scroll">
      <div class="protyle-scroll__bar"><input></div>
    </div><section><article>
      <div data-type="NodeHeading" data-node-id="${id}">A</div>
      <div data-type="NodeParagraph" data-node-id="${para}">B</div>
    </article></section></div>
  </div>`;
  const wnd = document.body.firstElementChild!;
  const element = wnd.firstElementChild!;
  const rail = document.querySelector<HTMLElement>(".protyle-scroll")!;
  const body = document.querySelector("article")!;
  const viewport = document.querySelector("section")!;
  const rect = (top: number, height = 20) => ({ height, top, bottom: top + height }) as DOMRect;
  for (const node of [body, viewport, rail]) {
    Object.defineProperties(node, { clientWidth: { value: 500 }, clientHeight: { value: 200 } });
  }
  viewport.getBoundingClientRect = () => rect(100, 200);
  const a = body.firstElementChild!;
  const b = body.lastElementChild!;
  a.getBoundingClientRect = () => rect(90);
  b.getBoundingClientRect = () => rect(120);
  const headElement = document.createElement("div");
  headElement.className = "item--focus";
  const switchTab = vi.fn(() => { wnd.classList.add("layout__wnd--active"); });
  const tab = { headElement, parent: { switchTab } };
  const editor = {
    element, scroll: { element: rail.firstElementChild }, block: { rootID: root, scroll: true },
    wysiwyg: { element: body }, contentElement: viewport, model: { parent: tab }, notebookId: "book",
  } as unknown as SiYuan.IProtyle;
  const openTab = vi.fn(async () => tab);
  const fetchSyncPost = vi.fn(async (url: string) => {
    if (url.endsWith("getDocOutline")) return { code: 0, data: outline };
    if (url.endsWith("getBlockBreadcrumb")) return { code: 0, data: [{ id }, { id: child }] };
    return { code: 0, data: { isFolded: true } };
  });
  const sy = {
    openTab, fetchSyncPost, getAllEditor: () => [{ protyle: editor }], getFrontend: () => "desktop",
  } as unknown as typeof SiYuan;
  const target = targetFor(editor, rail, sy)!;
  const signal = new AbortController().signal;
  return { a, b, body, viewport, rail, rect, editor, signal, switchTab, fetchSyncPost, openTab, target, sy };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

it("reads both native hierarchy shapes as plain titles and rejects inconsistent ids", () => {
  expect(parse(outline).tree).toEqual([{ id, title: "A & B", level: 1, children: [
    { id: child, title: "图 标题", level: 3, children: [] },
  ] }]);
  expect(parse(null).tree).toEqual([]);
  for (const invalid of [[...outline, ...outline], [{ ...outline[0], id: "x" }],
    [{ ...outline[0], subType: "h4" }], [{ ...outline[0], rootID: para }]]) {
    expect(() => parse(invalid)).toThrow();
  }
});

it("prefers a visible caret to the first visible block, including after scrolling", async () => {
  const { a, b, body, viewport, rect, target, signal, fetchSyncPost } = fixture();
  const range = document.createRange();
  range.setStart(b.firstChild!, 0);
  range.collapse(true);
  document.getSelection()!.addRange(range);
  range.getBoundingClientRect = () => rect(120);
  expect(readingBlock(body, viewport)).toBe(b);
  await target.read(signal);
  expect(await target.locate(signal)).toBe(id);
  expect(fetchSyncPost).toHaveBeenCalledOnce();
  range.getBoundingClientRect = () => rect(302);
  expect(readingBlock(body, viewport)).toBe(a);
  a.remove();
  expect(await target.locate(signal)).toBe(child);
  expect(await target.locate(signal)).toBe(child);
  expect(fetchSyncPost).toHaveBeenCalledTimes(2);
});

it("accepts a fully loaded short document but rejects a detached rail", () => {
  const { editor, rail, sy } = fixture();
  editor.block.showAll = true;
  expect(targetFor(editor, rail, sy)).toBeTruthy();
  rail.remove();
  expect(targetFor(editor, rail, sy)).toBeUndefined();
});

it("activates only for deliberate navigation and uses the native folded heading action", async () => {
  const { target, signal, switchTab, openTab } = fixture();
  await target.read(signal);
  expect(switchTab).not.toHaveBeenCalled();
  await target.jump(child, signal);
  expect(switchTab).toHaveBeenCalledOnce();
  expect(openTab).toHaveBeenCalledWith(expect.objectContaining({
    doc: { id: child, action: ["cb-get-focus", "cb-get-all", "cb-get-html", "cb-get-outline"] },
  }));
});

it("checks membership again and rejects stale ownership or cancellation before navigation", async () => {
  const { target, editor, openTab, switchTab, fetchSyncPost, signal } = fixture();
  await target.read(signal);
  await expect(target.jump(para, signal)).rejects.toThrow();
  fetchSyncPost.mockResolvedValueOnce({ code: 0, data: [] });
  await expect(target.jump(id, signal)).rejects.toThrow();
  const controller = new AbortController();
  const cancelled = target.jump(id, controller.signal);
  controller.abort();
  await expect(cancelled).rejects.toThrow();
  const jump = target.jump(child, signal);
  editor.block.rootID = para;
  await expect(jump).rejects.toThrow();
  expect(openTab).not.toHaveBeenCalled();
  expect(switchTab).not.toHaveBeenCalled();
});

function connected() {
  vi.useFakeTimers();
  vi.stubGlobal("siyuan", {});
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const host = fixture();
  const { sy, rail } = host;
  const plugin = { eventBus: { on: vi.fn(), off: vi.fn() } };
  const close = connectHoverOutline(plugin as unknown as SiYuan.Plugin, sy, () => ({
    delay: 0, leave: 0, width: 320, depth: 6, remember: true, locate: true, closeOnJump: false,
  }));
  const panel = () => document.querySelector(".tt-outline");
  const send = async (type: string, buttons: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, buttons });
    expect(rail.querySelector("input")!.dispatchEvent(event)).toBe(true);
    await vi.advanceTimersByTimeAsync(5);
  };
  return { ...host, panel, plugin, close, send };
}

it("keeps an empty pinned outline live as the first heading appears, disappears and returns", async () => {
  const { a, b, editor, fetchSyncPost, panel, send, close } = connected();
  editor.block.showAll = true;
  a.setAttribute("data-type", "NodeParagraph");
  fetchSyncPost.mockImplementation(async url => ({
    code: 0, data: url.endsWith("getDocOutline") && a.isConnected && a.matches('[data-type="NodeHeading"]') ? outline : [],
  }));
  await send("mouseover", 0);
  const nav = panel()!;
  const pin = nav.querySelector("button")!;
  pin.click();
  const header = nav.querySelector("header")!;
  header.setPointerCapture = vi.fn();
  const pointer = { isPrimary: true, pointerId: 1 };
  header.dispatchEvent(new PointerEvent("pointerdown", pointer));
  header.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 80, clientY: 70 }));
  header.dispatchEvent(new PointerEvent("pointerup", pointer));
  b.textContent = "Writing";
  await vi.advanceTimersByTimeAsync(500);
  expect(fetchSyncPost).toHaveBeenCalledOnce();
  const status = nav.querySelector<HTMLElement>("[role=status]")!;
  expect(status.textContent).toContain("暂无标题");
  const search = nav.querySelector("input")!;
  search.value = "missing";
  search.dispatchEvent(new Event("input"));
  a.setAttribute("data-type", "NodeHeading");
  await vi.advanceTimersByTimeAsync(500);
  expect(status.textContent).toBe("没有匹配的标题");
  search.value = "A";
  search.dispatchEvent(new Event("input"));
  expect(nav.querySelector("[data-id]")?.textContent).toBe("A & B");
  a.remove();
  await vi.advanceTimersByTimeAsync(500);
  expect(nav.querySelector("[data-id]")).toBeNull();
  expect(status.textContent).toContain("暂无标题");
  b.before(a);
  await vi.advanceTimersByTimeAsync(500);
  expect(nav.querySelector("[data-id]")?.textContent).toBe("A & B");
  expect(status.hidden).toBe(true);
  expect(panel()).toBe(nav);
  expect((nav as HTMLElement).style.left).toBe("80px");
  expect((nav as HTMLElement).style.top).toBe("70px");
  expect(pin.getAttribute("aria-pressed")).toBe("true");
  expect(search.value).toBe("A");
  close();
});

it("passes Escape through during pending hover, composition and editing outside a pinned panel", async () => {
  const { panel, close, send, body, rail, fetchSyncPost } = connected();
  body.tabIndex = 0;
  body.focus();
  const escape = (isComposing = false) => {
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing });
    const received = vi.fn();
    document.addEventListener("keydown", received);
    document.activeElement!.dispatchEvent(event);
    document.removeEventListener("keydown", received);
    return { prevented: event.defaultPrevented, received: received.mock.calls.length };
  };
  const passed = { prevented: false, received: 1 };
  const consumed = { prevented: true, received: 0 };
  rail.querySelector("input")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  expect(escape()).toEqual(passed);
  await vi.advanceTimersByTimeAsync(5);
  expect(fetchSyncPost).not.toHaveBeenCalled();
  await send("mouseover", 0);
  const nav = panel()!;
  nav.querySelector("button")!.click();
  body.focus();
  expect(escape()).toEqual(passed);
  expect(panel()).toBe(nav);
  nav.querySelector("input")!.focus();
  expect(escape(true)).toEqual(passed);
  expect(panel()).toBe(nav);
  expect(escape()).toEqual(consumed);
  expect(panel()).toBeNull();
  await send("mouseover", 0);
  body.focus();
  expect(escape()).toEqual(consumed);
  expect(panel()).toBeNull();
  close();
});

it("shows the close button only while pinned and dismisses on click", async () => {
  const { panel, close, send } = connected();
  await send("mouseover", 0);
  const pin = panel()!.querySelector("button")!;
  const dismiss = panel()!.querySelector<HTMLButtonElement>('button[aria-label="关闭大纲"]')!;
  expect(dismiss.hidden).toBe(true);
  pin.click();
  expect(dismiss.hidden).toBe(false);
  pin.click();
  expect(dismiss.hidden).toBe(true);
  pin.click();
  dismiss.click();
  expect(panel()).toBeNull();
  close();
});

it("keeps native mouse actions, cancels on Escape or switching and removes listeners", async () => {
  const { panel, plugin, close, send, rail, fetchSyncPost } = connected();
  await send("mouseover", 1);
  expect(fetchSyncPost).not.toHaveBeenCalled();
  await send("mouseover", 0);
  expect(panel()).toBeTruthy();
  rail.querySelector("input")!.focus();
  panel()!.querySelector("input")!.focus();
  panel()!.querySelector("button")!.focus();
  expect(panel()).toBeTruthy();
  window.dispatchEvent(new Event("blur"));
  expect(panel()).toBeNull();
  await send("mouseover", 0);
  await send("mousedown", 1);
  expect(panel()).toBeNull();
  await send("mouseover", 0);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(panel()).toBeNull();
  await send("mouseover", 0);
  panel()!.querySelector("button")!.click();
  plugin.eventBus.on.mock.calls.find(([event]) => event === "switch-protyle")![1]({
    detail: { protyle: { element: document.createElement("div") } },
  });
  expect(panel()).toBeNull();
  close();
  await send("mouseover", 0);
  expect(panel()).toBeNull();
  expect(plugin.eventBus.off.mock.calls).toEqual(plugin.eventBus.on.mock.calls);
});

it("navigates a bookmark without headings, rechecking its mark and original document", async () => {
  const { editor, rail, sy, signal, openTab } = fixture();
  const state = { rootID: root, mark: "1", broken: false };
  const post = async (url: string) => {
    if (url.endsWith("/getDocOutline")) return { code: 0, data: state.broken ? outline : [] };
    if (url.endsWith("/sql")) return { code: state.broken ? -1 : 0, data: [{ id: para }] };
    if (url.endsWith("/batchGetBlockAttrs")) return { code: 0, data: { [para]: { "custom-tickt-bookmark": "1" } } };
    if (url.endsWith("/getChildBlocks")) return { code: 0, data: [{ id: para, content: "A paragraph" }] };
    if (url.endsWith("/getBlockInfo")) return { code: 0, data: { rootID: state.rootID } };
    if (url.endsWith("/getBlockAttrs")) return { code: 0, data: { "custom-tickt-bookmark": state.mark } };
    if (url.endsWith("/checkBlockFold")) return { code: 0, data: { isFolded: false } };
    throw Error(url);
  };
  const target = targetFor(editor, rail, { openTab: sy.openTab, fetchSyncPost: post as typeof sy.fetchSyncPost }, true)!;
  const tree = await target.read(signal);
  expect(tree.map(h => h.title)).toEqual(["A paragraph"]);
  expect(target.bookmarks).toBe("ready");
  await target.jump(para, signal);
  expect(openTab).toHaveBeenCalledWith(expect.objectContaining({
    doc: { id: para, action: ["cb-get-focus", "cb-get-outline", "cb-get-setid", "cb-get-context", "cb-get-html"] },
  }));
  state.mark = "";
  await expect(target.jump(para, signal)).rejects.toThrow();
  state.mark = "1";
  state.rootID = child;
  await expect(target.jump(para, signal)).rejects.toThrow();
  expect(openTab).toHaveBeenCalledOnce();
  state.broken = true;
  expect(await target.read(signal)).toEqual(parse(outline).tree);
  expect(target.bookmarks).toBe("error");
  await expect(target.jump(para, signal)).rejects.toThrow();
  await target.jump(id, signal);
  expect(openTab).toHaveBeenCalledTimes(2);
});
