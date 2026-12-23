// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { connectTools } from "./tool-switches";
import { connectAutomaticAvif } from "./automatic-avif";
import { connectCodedTags } from "./coded-tag-display";
import { connectLinkHoverCard } from "./link-hover-card";
import { connectNightImages } from "./night-image-dimming";

vi.mock("./automatic-avif", () => ({ connectAutomaticAvif: vi.fn(() => vi.fn()) }));
vi.mock("./night-image-dimming", () => ({ connectNightImages: vi.fn(() => vi.fn()) }));
vi.mock("./coded-tag-display", () => ({ connectCodedTags: vi.fn(() => vi.fn()) }));
vi.mock("./link-hover-card", () => ({ connectLinkHoverCard: vi.fn(() => vi.fn()) }));

const defaults = {
  "automatic-avif": true, "night-image-dimming": true, "coded-tag-display": true,
  "link-hover-card": true, "shorthand-settings": true, "marked-block-move": true,
};
const missing = { code: 404, msg: "missing", data: null };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}

function fixture(mobile = false) {
  const notebook = "20261221091011-abcdefg";
  const state = {
    choices: missing as unknown,
    destination: { notebook, path: "/notes", revision: "a".repeat(32) },
    receipt: null as unknown,
  };
  const config = { readonly: false, fileTree: { shorthandSavePath: "" } };
  vi.stubGlobal("siyuan", { config, isPublish: false });
  const read = vi.fn(async () => state.choices);
  const saveData = vi.fn(async (_file: string, choices: unknown) => {
    state.choices = choices;
    return { code: 0 };
  });
  const writes: unknown[] = [];
  const fetchSyncPost = vi.fn(async (url: string, body: { path?: string; val?: unknown }) => {
    switch (url) {
      case "/api/file/getFile":
        if (body.path === "/data/storage/petal/test/tool-switches.json") return read();
        if (body.path === "/data/storage/petal/test/shorthand.json") return state.destination;
        throw Error("unexpected path");
      case "/api/notebook/lsNotebooks":
        return { code: 0, data: { notebooks: [{ id: notebook, name: "Test", closed: false, encrypted: false }] } };
      case "/api/storage/getLocalStorageVal": return { code: 0, data: state.receipt };
      case "/api/storage/setLocalStorageVal": state.receipt = body.val; return { code: 0 };
      case "/api/setting/setFiletree": writes.push(body); return { code: 0, data: body };
      default: throw Error(url);
    }
  });
  class Setting {
    items: { createActionElement(): HTMLElement }[] = [];
    addItem(item: typeof this.items[number]) { this.items.push(item); }
    open() {
      document.body.replaceChildren(...this.items.map(item => {
        const row = document.createElement("div");
        row.className = "config-item";
        row.append(item.createActionElement());
        return row;
      }));
    }
  }
  const plugin = { name: "test", setting: undefined as Setting | undefined, saveData };
  const showMessage = vi.fn();
  const tools = connectTools(plugin as unknown as SiYuan.Plugin, {
    getFrontend: () => mobile ? "mobile" : "desktop", getBackend: () => mobile ? "android" : "linux",
    Setting, fetchSyncPost, showMessage,
  } as unknown as typeof SiYuan);
  const open = async () => { plugin.setting!.open(); await tick(); };
  const input = (id: keyof typeof defaults) => document.querySelector<HTMLInputElement>('[name="' + id + '"]')!;
  return { tools, plugin, state, read, saveData, open, input, showMessage, writes, config };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("waits for preferences and layout, then connects only changed adapters through off/on and teardown", async () => {
  const f = fixture();
  expect(connectAutomaticAvif).not.toHaveBeenCalled();
  await f.tools.refresh();
  expect(connectCodedTags).not.toHaveBeenCalled();
  await f.tools.layoutReady();
  await f.tools.refresh();
  await f.open();
  const inputs = document.querySelectorAll<HTMLInputElement>(".b3-switch");
  expect(inputs).toHaveLength(6);
  expect([...inputs].every(i => i.checked && i.labels?.length)).toBe(true);
  expect(f.saveData).not.toHaveBeenCalled();
  const adapters = [connectAutomaticAvif, connectNightImages, connectCodedTags, connectLinkHoverCard];
  f.state.choices = Object.fromEntries(Object.keys(defaults).map(id => [id, false]));
  await f.tools.refresh();
  expect([...inputs].every(i => !i.checked && !i.disabled)).toBe(true);
  await f.tools.refresh();
  for (const adapter of adapters) {
    expect(adapter).toHaveBeenCalledOnce();
    expect(vi.mocked(adapter).mock.results[0]!.value).toHaveBeenCalledOnce();
  }
  f.state.choices = defaults;
  await f.tools.refresh();
  f.tools.close();
  for (const adapter of adapters) expect(vi.mocked(adapter).mock.results[1]!.value).toHaveBeenCalledOnce();
});

it("retains the desktop draft while saving one fresh choice and serializing delivery behind it", async () => {
  const f = fixture();
  await f.tools.refresh();
  await f.open();
  const path = document.querySelector<HTMLInputElement>("form input")!;
  path.value = "/draft";
  path.dispatchEvent(new Event("input", { bubbles: true }));
  f.state.choices = { ...defaults, "automatic-avif": false };
  const save = deferred<{ code: number }>();
  f.saveData.mockReturnValueOnce(save.promise);
  f.input("shorthand-settings").click();
  f.input("night-image-dimming").click();
  await tick();
  const delivery = f.tools.refresh();
  await tick();
  expect(f.saveData).toHaveBeenCalledOnce();
  expect(f.saveData).toHaveBeenCalledWith("tool-switches.json", { ...defaults, "automatic-avif": false, "shorthand-settings": false });
  expect(f.read).toHaveBeenCalledTimes(3);
  expect(f.input("night-image-dimming").disabled).toBe(true);
  f.state.choices = { ...defaults, "automatic-avif": false, "shorthand-settings": false };
  save.resolve({ code: 0 });
  await delivery;
  expect(path.closest(".config-item")?.classList.contains("fn__none")).toBe(true);
  expect(f.input("automatic-avif").checked).toBe(false);
  f.input("shorthand-settings").click();
  await tick();
  expect(document.querySelector("form input")).toBe(path);
  expect(path.value).toBe("/draft");
  expect(path.closest(".config-item")?.classList.contains("fn__none")).toBe(false);
  expect(f.saveData).toHaveBeenCalledTimes(2);
});

it("keeps unreadable settings inactive until retry, preserves a known state and never writes on a failed read", async () => {
  const f = fixture();
  f.state.choices = { ...defaults, "automatic-avif": "yes" };
  await f.tools.refresh();
  await f.tools.layoutReady();
  await f.open();
  expect(connectNightImages).not.toHaveBeenCalled();
  expect(f.input("automatic-avif").disabled).toBe(true);
  expect(document.body.textContent).toContain("重新打开");
  f.state.choices = { ...defaults, "automatic-avif": false };
  await f.open();
  expect(connectNightImages).toHaveBeenCalledOnce();
  f.read.mockRejectedValueOnce(Error());
  f.input("automatic-avif").click();
  await tick();
  expect(f.saveData).not.toHaveBeenCalled();
  expect(connectAutomaticAvif).not.toHaveBeenCalled();
  expect(f.input("automatic-avif").checked).toBe(false);
  expect(f.input("automatic-avif").disabled).toBe(true);
  await f.tools.refresh();
  expect(f.input("automatic-avif").disabled).toBe(false);
  f.saveData.mockResolvedValueOnce({ code: -1 });
  f.input("automatic-avif").click();
  await tick();
  expect(document.body.textContent).toContain("未能确认保存");
  expect(connectAutomaticAvif).not.toHaveBeenCalled();
  f.input("automatic-avif").click();
  await tick();
  expect(connectAutomaticAvif).toHaveBeenCalledOnce();
});

it("ignores late reads and queued deliveries after teardown", async () => {
  const f = fixture();
  const read = deferred<unknown>();
  f.read.mockReturnValueOnce(read.promise);
  const pending = Promise.all([f.tools.refresh(), f.tools.layoutReady(), f.tools.refresh()]);
  await tick();
  f.tools.close();
  read.resolve(defaults);
  await pending;
  expect(f.read).toHaveBeenCalledOnce();
  expect(connectAutomaticAvif).not.toHaveBeenCalled();
  expect(connectCodedTags).not.toHaveBeenCalled();
});

it("honors mobile receipts across disable and reactivation and waits for readable switches before applying", async () => {
  const f = fixture(true);
  expect(f.plugin.setting).toBeUndefined();
  f.state.choices = { ...defaults, "shorthand-settings": false };
  await f.tools.refresh();
  await f.tools.layoutReady();
  expect(f.writes).toHaveLength(0);
  f.state.choices = defaults;
  await f.tools.refresh();
  expect(f.writes).toHaveLength(1);
  f.config.fileTree.shorthandSavePath = "/manual";
  f.state.choices = { ...defaults, "shorthand-settings": false };
  await f.tools.refresh();
  f.state.choices = defaults;
  await f.tools.refresh();
  expect(f.config.fileTree.shorthandSavePath).toBe("/manual");
  f.state.destination.revision = "b".repeat(32);
  f.read.mockRejectedValueOnce(Error());
  await f.tools.refresh();
  expect(f.writes).toHaveLength(1);
  await f.tools.refresh();
  await f.tools.refresh();
  expect(f.writes).toHaveLength(2);
});
