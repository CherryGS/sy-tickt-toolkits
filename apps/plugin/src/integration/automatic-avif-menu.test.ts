// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IMenu, Plugin } from "siyuan";
import { connectAutomaticAvif } from "./automatic-avif";

const source = "assets/a%20b.png";
const target = "assets/c.avif";
const name = "a b.avif";
const original = new Uint8Array(100);
const candidate = new Uint8Array(99);
const successful = {
  errFiles: null, failedFiles: [], succFiles: [{ index: 0, name, path: target }], succMap: { [name]: target },
};
const selected = {
  oldPath: "assets/a b.png", reference: source, replacement: target, relinkable: true,
  type: "link", notebook: "book", rootID: "root", blockID: "block",
};
const references = [selected, ...["av-asset", "av-asset", "annotation-file", "ocr"].map(type => ({ ...selected, type }))];
function mapping(dryRun: boolean, refs = references) {
  const updated = dryRun ? 0 : 2;
  return {
    code: 0, data: {
      dryRun, updated, references: refs, skippedNotebooks: ["secret"], unavailableAttributeViews: [{}],
      items: [{ oldPath: source, newPath: target, ok: true, updated, references: refs }],
    },
  };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const post = vi.fn();
const show = vi.fn();
const hide = vi.fn();
const read = vi.fn();
const terminate = vi.fn();
const send = vi.fn();
const eventBus = { on: vi.fn(), off: vi.fn() };
let finish: (result: File | string) => void;
let close: () => void;
let protyle: { notebookId: string; block: { rootID: string }; disabled: boolean; wysiwyg: { element: HTMLElement } };
let image: HTMLImageElement;
let options: ReturnType<NonNullable<Parameters<typeof connectAutomaticAvif>[2]>>;

function open(src = source) {
  image.dataset.src = src;
  let item: IMenu | undefined;
  const menu = { addItem(entry: IMenu) { item = entry; } };
  const listener = eventBus.on.mock.calls.find(([type]) => type === "open-menu-image")![1];
  listener({ detail: { element: image.parentElement, menu, protyle } });
  return item;
}

async function start(label = "转换为 AVIF") {
  const action = open();
  expect(action?.label).toBe(label);
  action!.click!(document.createElement("button"), new MouseEvent("click"));
  await flush();
}

async function complete(value: File | string = new File([candidate], name, { type: "image/avif" })) {
  finish(value);
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.stubGlobal("Worker", class {
    terminate = terminate;
    onmessage!: (event: { data: File | string }) => void;
    postMessage = send;
    constructor() { finish = data => this.onmessage({ data }); }
  });
  vi.stubGlobal("fetch", read.mockImplementation(async (url: string) => ({
    status: 200, arrayBuffer: async () => url === "/" + source ? original.buffer : candidate.buffer,
  })));
  show.mockReturnValue("owned");
  post.mockImplementation(async (url, request) => url === "/api/asset/upload"
    ? { code: 0, data: successful } : mapping(request.dryRun));
  window.siyuan = {
    config: { readonly: false }, notebooks: [{ id: "book", closed: false, encrypted: false }],
  } as typeof window.siyuan;
  document.body.innerHTML = '<div class="protyle-wysiwyg"><div data-node-id="block"><span><img></span></div></div>';
  protyle = {
    notebookId: "book", block: { rootID: "root" }, disabled: false,
    wysiwyg: { element: document.querySelector("div")! },
  };
  image = document.querySelector("img")!;
  options = { paste: true, manual: true, q: 50, save: 10, min: 0, notice: "detailed" };
  close = connectAutomaticAvif({ name: "tools", eventBus } as unknown as Plugin,
    { fetchSyncPost: post, showMessage: show, hideMessage: hide }, () => options);
});
afterEach(() => {
  close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows English progress, exceptions and recovery steps for uncertain reference updates", async () => {
  close();
  eventBus.on.mockClear();
  window.siyuan.config!.lang = "en";
  vi.resetModules();
  const english = await import("./automatic-avif");
  close = english.connectAutomaticAvif({ name: "tools", eventBus } as unknown as Plugin,
    { fetchSyncPost: post, showMessage: show, hideMessage: hide }, () => options);
  await start("Convert to AVIF");
  await vi.advanceTimersByTimeAsync(1000);
  expect(show).toHaveBeenCalledExactlyOnceWith("Converting to AVIF…", -1);
  await complete();
  expect(show).toHaveBeenLastCalledWith(
    "Updated 3 references to use AVIF (100 B → 99 B, down 1%). Kept the original. Skipped 1 notebook. 1 database was unavailable.",
    3000, "info", "owned");

  options.notice = "errors";
  post.mockResolvedValueOnce({ code: 0, data: successful }).mockResolvedValueOnce(mapping(true))
    .mockResolvedValueOnce({ ...mapping(false), code: -1 });
  await start("Convert to AVIF");
  await complete();
  expect(show).toHaveBeenLastCalledWith(
    expect.stringMatching(/Some references may have changed.*Check them before retrying.*unused AVIF file may remain/),
    5000, "error", undefined);
});

it("only offers local still candidates in writable ordinary editors", () => {
  for (const src of ["https://host/assets/a.jpg", "//host/assets/a.jpg", "assets/%2e%2e/a.jpg",
    "assets/f%2f..%2fa.png", "assets/a%zz.png", "assets//a.png", "assets/a.png?x=1&%62ox=id",
    "assets/a.avif", "assets/a.gif", "assets/a.apng", "assets/a.svg"]) expect(open(src)).toBeUndefined();
  expect(open("/assets/a.JPEG")).toBeDefined();
  expect(open("assets/a.webp?t=1")).toBeDefined();
  protyle.disabled = true;
  expect(open()).toBeUndefined();
  protyle.disabled = false;
  window.siyuan.notebooks![0]!.encrypted = true;
  expect(open()).toBeUndefined();
  window.siyuan.notebooks![0]!.encrypted = false;
  window.siyuan.config!.readonly = true;
  expect(open()).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});

it("locks the source, confirms stored bytes and uses one dry run then the same global mapping", async () => {
  await start();
  await start();
  expect(read).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledExactlyOnceWith({ file: expect.objectContaining({ size: 100 }), name, manual: true, quality: 50 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(show).toHaveBeenCalledExactlyOnceWith("正在转换为 AVIF…", -1);
  await complete();
  const [url, form] = post.mock.calls[0]!;
  expect(url).toBe("/api/asset/upload");
  expect([...form.keys()]).toEqual(["file[]"]);
  expect(form.get("file[]")).toMatchObject({ name, size: 99 });
  expect(post).toHaveBeenCalledTimes(3);
  for (const [i, dryRun] of [true, false].entries()) {
    expect(post).toHaveBeenNthCalledWith(i + 2, "/api/asset/relinkAsset",
      { mappings: [{ oldPath: source, newPath: target }], dryRun }, undefined, false, expect.any(AbortSignal));
  }
  expect(read.mock.calls.map(([path]) => path)).toEqual(["/" + source, "/" + target, "/" + source]);
  expect(show).toHaveBeenLastCalledWith(
    expect.stringMatching(/减少 1%.*3 处引用.*保留原图.*跳过 1 个笔记本.*1 个数据库不可用/), 3000, "info", "owned");
  expect(terminate).toHaveBeenCalledOnce();
  await start();
  expect(send).toHaveBeenCalledTimes(2);
});

it("rechecks the menu switch and snapshots quality and notifications on click without paste cutoffs", async () => {
  const replaced = open()!;
  const stale = open()!;
  replaced.click!(document.createElement("button"), new MouseEvent("click"));
  options.manual = false;
  stale.click!(document.createElement("button"), new MouseEvent("click"));
  expect(open()).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
  options = { paste: false, manual: true, q: 82, save: 80, min: 500, notice: "errors" };
  stale.click!(document.createElement("button"), new MouseEvent("click"));
  expect(read).not.toHaveBeenCalled();
  const success = mapping(false);
  success.data.skippedNotebooks = [];
  success.data.unavailableAttributeViews = [];
  post.mockResolvedValueOnce({ code: 0, data: successful }).mockResolvedValueOnce(mapping(true)).mockResolvedValueOnce(success);
  const request = start();
  options.q = 1;
  options.notice = "compact";
  await request;
  expect(send).toHaveBeenCalledExactlyOnceWith({ file: expect.objectContaining({ size: 100 }), name, manual: true, quality: 82 });
  await vi.advanceTimersByTimeAsync(1500);
  await complete();
  expect(post).toHaveBeenCalledTimes(3);
  expect(show).not.toHaveBeenCalled();
  post.mockResolvedValueOnce({ code: 0, data: successful }).mockResolvedValueOnce(mapping(true)).mockResolvedValueOnce(success);
  await start();
  await complete();
  expect(show.mock.lastCall![0]).toBe("AVIF 图片：已替换 3 处引用，保留原图");
  options.notice = "errors";
  await start();
  await complete();
  expect(show.mock.lastCall![0]).toMatch(/跳过 1 个笔记本.*1 个数据库不可用/);
});

it("stops before upload on a stale selection, unsupported image, no gain or timeout", async () => {
  await start();
  image.dataset.src = "assets/changed.jpg";
  await complete();
  expect(show.mock.lastCall![0]).toContain("变化");
  await start();
  await complete("unsupported");
  expect(show.mock.lastCall![0]).toContain("不支持");
  await start();
  await complete("insufficient");
  expect(show.mock.lastCall![0]).toContain("体积未减小");
  await start();
  await vi.advanceTimersByTimeAsync(30000);
  await complete();
  expect(show).toHaveBeenLastCalledWith(expect.stringContaining("超时"), 5000, "error", "owned");
  expect(post).not.toHaveBeenCalled();
});

it("refuses ambiguous uploads and preflights missing the selected reference", async () => {
  post.mockResolvedValueOnce({ code: 0, data: { ...successful, succMap: { [name]: "assets/d.avif" } } });
  await start();
  await complete();
  expect(post).toHaveBeenCalledOnce();
  expect(show.mock.lastCall![0]).toContain("未使用的 AVIF");
  post.mockResolvedValueOnce({ code: 0, data: successful }).mockResolvedValueOnce(mapping(true, references.slice(1)));
  await start();
  await complete();
  expect(post).toHaveBeenCalledTimes(3);
  expect(show.mock.lastCall![0]).toContain("未替换引用");
});

it("includes a stalled source read in the thirty-second deadline", async () => {
  read.mockImplementationOnce((_url, { signal }) => new Promise((_, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason))));
  await start();
  await vi.advanceTimersByTimeAsync(30000);
  expect(show).toHaveBeenLastCalledWith(expect.stringContaining("超时"), 5000, "error", "owned");
  expect(send).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

it("avoids writing when preflight is blocked or either asset has changed", async () => {
  const blocked = mapping(true);
  blocked.data.items[0]!.ok = false;
  post.mockResolvedValueOnce({ code: 0, data: successful }).mockResolvedValueOnce(blocked);
  await start();
  await complete();
  for (const bytes of [candidate, original]) {
    await start();
    const altered = new Uint8Array(bytes.length).fill(1);
    if (bytes === original) read.mockResolvedValueOnce({ status: 200, arrayBuffer: () => candidate.buffer });
    read.mockResolvedValueOnce({ status: 200, arrayBuffer: () => altered.buffer });
    await complete();
  }
  expect(post).toHaveBeenCalledTimes(6);
  expect(post.mock.calls.some(([, data]) => data.dryRun === false)).toBe(false);
});

it("warns about partial writes after submission and never retries", async () => {
  post.mockResolvedValueOnce({ code: 0, data: successful }).mockResolvedValueOnce(mapping(true))
    .mockResolvedValueOnce({ ...mapping(false), code: -1 });
  await start();
  await complete();
  expect(post).toHaveBeenCalledTimes(3);
  expect(show).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/部分替换.*检查引用/), 5000, "error", undefined);
});

it("aborts work, releases only its own progress and ignores late callbacks on teardown", async () => {
  await start();
  await vi.advanceTimersByTimeAsync(1000);
  close();
  await complete();
  expect(hide).toHaveBeenCalledExactlyOnceWith("owned");
  expect(show).toHaveBeenCalledOnce();
  expect(terminate).toHaveBeenCalledOnce();
  expect(post).not.toHaveBeenCalled();
  expect(eventBus.off).toHaveBeenCalledWith("open-menu-image", expect.any(Function));
});
