// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IMenu, Plugin } from "siyuan";
import { connectNightImages } from "./night-image-dimming";

const read = vi.fn();
const report = vi.fn();

const directory = "night-image-dimming/v1";
const a = "406f9b6da527cf5cb25cbc5c9cbd4a330fa450d07d63ff06ce04c6f45bd472f4.dim";
const b = "95e182d19a996f5d7d7b130d2b2f8171ddd5e3889570c15d991f763210942728.dim";
const absent = { code: 404, msg: "path does not exist", data: null };
const ok = { code: 0, msg: "", data: null };
const listing = (...names: string[]) => ({
  code: 0, msg: "", data: names.map(name => ({ name, isDir: false, isSymlink: false })),
});
const invert = "invert(100%)";
const dim = "brightness(70%)";
const flush = () => vi.advanceTimersByTimeAsync(0);
const mode = (value: string) => { document.documentElement.dataset.themeMode = value; };

const session = { config: { readonly: false }, isPublish: false };
const plugin = {
  name: "test-plugin",
  data: { [`${directory}/${a}`]: "cached" },
  saveData: vi.fn(),
  removeData: vi.fn(),
  eventBus: { on: vi.fn(), off: vi.fn() },
};
let unload: (() => void) | undefined;
function start() {
  unload = connectNightImages(plugin as unknown as Plugin, { fetchSyncPost: read, showMessage: report });
  expect(plugin.eventBus.on).toHaveBeenCalledWith("open-menu-image", expect.any(Function));
}

function photo(selector = "#a") {
  return document.querySelector<HTMLImageElement>(selector)!;
}

function open(selector = "#a") {
  const button = document.createElement("button");
  let item: IMenu | undefined;
  const menu = { addItem: (entry: IMenu) => {
    expect(item).toBeUndefined();
    item = entry;
    entry.bind?.(button);
    document.body.append(button);
  } };
  const handler = plugin.eventBus.on.mock.lastCall![1];
  handler({ detail: { menu, element: photo(selector).parentElement } });
  return {
    button,
    label: item?.label,
    click() {
      item?.click?.(button, new MouseEvent("click"));
      button.remove();
    },
  };
}

function filter(selector = "#a") {
  const sheet = document.head.querySelector<HTMLStyleElement>("style[media=screen]")!.sheet!;
  const matching = [...sheet.cssRules].filter((rule): rule is CSSStyleRule =>
    rule instanceof CSSStyleRule && photo(selector).matches(rule.selectorText));
  expect(matching.length).toBeLessThanOrEqual(1);
  return matching[0]?.style.filter;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  session.config.readonly = false;
  session.isPublish = false;
  window.siyuan = session as typeof window.siyuan;
  read.mockResolvedValue(absent);
  plugin.saveData.mockResolvedValue(ok);
  plugin.removeData.mockResolvedValue(ok);
  mode("dark");
  document.body.innerHTML = `
    <div class="protyle-wysiwyg">
      <span class="img"><img id="a" src="assets/a.jpg"></span>
      <span class="img"><img id="b" src="assets/b.jpg"></span>
      <span class="img"><img id="remote" src="https://example.org/assets/a.jpg"></span>
    </div>
    <div class="protyle-wysiwyg" data-readonly="true">
      <span class="img"><img id="thumb" src="/assets/a.jpg?style=thumb"></span>
    </div>
    <div class="protyle-preview"><div class="b3-typography">
      <img id="preview" src="${location.origin}/assets/a.jpg#fragment">
      <img class="emoji" src="assets/a.jpg">
      <span class="protyle-icon"><img id="icon" src="assets/a.jpg"></span>
    </div></div>
    <div class="protyle-background"><img id="cover" src="assets/a.jpg"></div>
    <div class="viewer-container">
      <div class="viewer-canvas"><img id="full" src="assets/a.jpg"></div>
      <ul class="viewer-list"><li><img id="slide" src="assets/a.jpg"></li></ul>
    </div>`;
});

afterEach(() => {
  unload?.();
  unload = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
});

it("uses screen-only filters without writing to reading views, selection wrappers or controls", async () => {
  read.mockResolvedValue(listing(a));
  const before = document.body.innerHTML;
  start();
  expect(filter()).toBe(invert);
  expect(open().label).toBeUndefined();
  await flush();
  expect(read).toHaveBeenCalledWith("/api/file/readDir",
    { path: `/data/storage/petal/test-plugin/${directory}` }, undefined, false, expect.any(AbortSignal));
  expect(document.body.innerHTML).toBe(before);
  for (const selector of ["#a", "#thumb", "#preview", "#full", "#slide"]) expect(filter(selector)).toBe(dim);
  for (const selector of ["#remote", ".emoji", "#icon", "#cover", ".img"]) expect(filter(selector)).toBeUndefined();
  expect(filter("#b")).toBe(invert);
  expect(open("#remote").label).toBeUndefined();
  expect(open("#thumb").label).toBe("恢复反色");
  expect(plugin.removeData).not.toHaveBeenCalled();
  photo("#a").parentElement!.classList.add("img--select");
  expect(filter()).toBe(dim);
  photo("#full").style.transform = "scale(2)";
  expect(filter("#full")).toBe(dim);
  photo("#full").src = "assets/b.jpg";
  await flush();
  expect(filter("#full")).toBe(invert);
  photo("#full").src = "https://example.org/assets/a.jpg";
  await flush();
  expect(filter("#full")).toBeUndefined();
  photo("#cover").click();
  photo("#full").src = "assets/a.jpg";
  await flush();
  expect(filter("#full")).toBeUndefined();
  photo("#a").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  photo("#full").src = "assets/a.jpg";
  await flush();
  expect(filter("#full")).toBe(dim);
  photo(".viewer-container").remove();
  expect(filter()).toBe(dim);
});

it("tracks lazy images, reparenting and source changes while discarding stale menu actions", async () => {
  read.mockResolvedValue(listing(a));
  start();
  await flush();
  const image = document.createElement("img");
  image.id = "lazy";
  image.loading = "lazy";
  const wrapper = document.createElement("span");
  wrapper.className = "img";
  wrapper.append(image);
  photo(".protyle-wysiwyg").append(wrapper);
  await flush();
  expect(filter("#lazy")).toBeUndefined();
  image.src = "assets/a.jpg?style=thumb#lazy";
  await flush();
  expect(filter("#lazy")).toBe(dim);
  const menu = open("#lazy");
  image.src = "assets/renamed.jpg";
  await flush();
  expect(menu.button.isConnected).toBe(false);
  menu.click();
  expect(plugin.removeData).not.toHaveBeenCalled();
  expect(filter("#lazy")).toBe(invert);
  document.body.append(wrapper);
  await flush();
  expect(filter("#lazy")).toBeUndefined();
  photo(".protyle-wysiwyg").append(wrapper);
  image.src = "assets/a.jpg?box=a&box=b";
  await flush();
  expect(filter("#lazy")).toBeUndefined();
  expect(open("#lazy").label).toBeUndefined();
});

it("only honors regular marker files", async () => {
  read.mockResolvedValue({ ...ok, data: [
    { name: a, isDir: true, isSymlink: false },
    { name: b, isDir: false, isSymlink: true },
  ] });
  start();
  await flush();
  expect(filter()).toBe(invert);
  expect(filter("#b")).toBe(invert);
  expect(report).not.toHaveBeenCalled();
});

it("ignores the session cache and withholds actions for prohibited writes, pending writes and light mode", async () => {
  start();
  await flush();
  expect(filter()).toBe(invert);
  session.config.readonly = true;
  expect(open().label).toBeUndefined();
  session.config.readonly = false;
  session.isPublish = true;
  expect(open().label).toBeUndefined();
  session.isPublish = false;
  const stale = open();
  expect(stale.label).toBe("降低亮度");
  mode("light");
  await flush();
  expect(stale.button.isConnected).toBe(false);
  expect(open().label).toBeUndefined();
  expect(filter()).toBeUndefined();
  mode("dark");
  await flush();
  stale.click();
  expect(plugin.saveData).not.toHaveBeenCalled();
  let confirm!: () => void;
  plugin.saveData.mockImplementationOnce(() => new Promise(resolve => { confirm = () => resolve(ok); }));
  const item = open();
  item.click();
  item.click();
  expect(plugin.saveData).toHaveBeenCalledExactlyOnceWith(`${directory}/${a}`, "1");
  expect(open().label).toBeUndefined();
  expect(filter()).toBe(invert);
  open("#b").click();
  await flush();
  expect(plugin.saveData).toHaveBeenLastCalledWith(`${directory}/${b}`, "1");
  expect(filter("#b")).toBe(dim);
  expect(filter("#a")).toBe(invert);
  photo("#a").src = "assets/new.jpg";
  mode("light");
  confirm();
  await flush();
  expect(filter("#thumb")).toBeUndefined();
  mode("dark");
  await flush();
  expect(filter("#a")).toBe(invert);
  expect(filter("#thumb")).toBe(dim);
  expect(filter("#preview")).toBe(dim);
  expect(read).toHaveBeenCalledTimes(1);
  const clear = open("#thumb");
  expect(clear.label).toBe("恢复反色");
  clear.click();
  await flush();
  expect(plugin.removeData).toHaveBeenCalledExactlyOnceWith(`${directory}/${a}`);
  expect(filter("#preview")).toBe(invert);
  expect(filter("#b")).toBe(dim);
});

it.each([
  { code: 404, msg: "route not found", data: null },
  { code: 403, msg: "forbidden", data: null },
  { code: 0, msg: "", data: null },
  { code: 0, msg: "", data: [{ name: a }] },
])("does not treat a failed or invalid listing as absence %#", async response => {
  read.mockResolvedValueOnce(response).mockResolvedValueOnce(listing(a));
  start();
  await flush();
  expect(report).toHaveBeenCalledOnce();
  expect(filter()).toBe(invert);
  expect(open().label).toBeUndefined();
  await flush();
  expect(filter()).toBe(dim);
  expect(open().label).toBe("恢复反色");
});

it("rechecks an uncertain save after failed reads without automatically repeating the write", async () => {
  read.mockResolvedValueOnce(listing(a)).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(listing());
  plugin.removeData.mockResolvedValueOnce({ code: 500 });
  start();
  await flush();
  open().click();
  await flush();
  expect(report).toHaveBeenCalledOnce();
  expect(filter()).toBe(dim);
  mode("light");
  await flush();
  mode("dark");
  await flush();
  expect(read).toHaveBeenCalledTimes(1);
  expect(open().label).toBeUndefined();
  await flush();
  expect(report).toHaveBeenCalledTimes(2);
  expect(filter()).toBe(dim);
  expect(open().label).toBeUndefined();
  await flush();
  expect(filter()).toBe(invert);
  expect(open().label).toBe("降低亮度");
  expect(plugin.removeData).toHaveBeenCalledOnce();
});

it("bounds hangs and ignores late responses after a fresh read", async () => {
  read.mockReturnValueOnce(new Promise(() => {}));
  let confirm!: () => void;
  plugin.saveData.mockReturnValueOnce(new Promise(resolve => { confirm = () => resolve(ok); }));
  start();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(read.mock.calls[0]![4].aborted).toBe(true);
  expect(open().label).toBeUndefined();
  await flush();
  open().click();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(report).toHaveBeenCalledTimes(2);
  expect(open().label).toBeUndefined();
  await flush();
  confirm();
  await flush();
  expect(filter()).toBe(invert);
  expect(open().label).toBe("降低亮度");
  expect(plugin.saveData).toHaveBeenCalledOnce();
});

it("withdraws the menu and releases pending work, observers and effects on unload", async () => {
  let fail!: () => void;
  plugin.saveData.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  start();
  await flush();
  open().click();
  const menu = open("#b");
  unload!();
  unload = undefined;
  expect(plugin.eventBus.off).toHaveBeenCalledExactlyOnceWith(...plugin.eventBus.on.mock.calls[0]!);
  expect(menu.button.isConnected).toBe(false);
  menu.click();
  fail();
  photo("#thumb").src = "assets/b.jpg";
  await flush();
  expect(document.head.querySelector("style[media=screen]")).toBeNull();
  expect(report).not.toHaveBeenCalled();
  expect(plugin.saveData).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("cancels an outstanding read without reporting a storage error on unload", async () => {
  read.mockReturnValueOnce(new Promise(() => {}));
  start();
  unload!();
  unload = undefined;
  await flush();
  expect(read.mock.calls[0]![4].aborted).toBe(true);
  expect(report).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
