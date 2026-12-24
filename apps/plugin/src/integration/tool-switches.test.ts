// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { connectTools } from "./tool-switches";
import { connectAutomaticAvif } from "./automatic-avif";
import { connectCodedTags } from "./coded-tag-display";
import { connectLinkHoverCard } from "./link-hover-card";
import { connectNightImages } from "./night-image-dimming";
import { connectHoverOutline } from "./hover-outline";

vi.mock("./hover-outline", () => ({ connectHoverOutline: vi.fn(() => vi.fn()) }));
vi.mock("./automatic-avif", () => ({ connectAutomaticAvif: vi.fn(() => vi.fn()) }));
vi.mock("./night-image-dimming", () => ({ connectNightImages: vi.fn(() => vi.fn()) }));
vi.mock("./coded-tag-display", () => ({ connectCodedTags: vi.fn(() => vi.fn()) }));
vi.mock("./link-hover-card", () => ({ connectLinkHoverCard: vi.fn(() => vi.fn()) }));

const defaults = {
  "automatic-avif": true, "night-image-dimming": true, "coded-tag-display": true,
  "link-hover-card": true, "shorthand-settings": true, "marked-block-move": true, "hover-outline": true,
};
const missing = { code: 404, msg: "missing", data: null };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}

function fixture(mobile = false, connect = connectTools) {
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
  let confirm = () => {};
  const tools = connect(plugin as unknown as SiYuan.Plugin, {
    getFrontend: () => mobile ? "mobile" : "desktop", getBackend: () => mobile ? "android" : "linux",
    Setting, fetchSyncPost, showMessage,
    confirm: (_title: string, _message: string, yes: () => void) => { confirm = yes; },
  } as unknown as typeof SiYuan);
  const open = async () => { plugin.setting!.open(); await tick(); };
  const input = (id: keyof typeof defaults) => document.querySelector<HTMLInputElement>('[name="' + id + '"]')!;
  return { tools, plugin, state, read, saveData, open, input, showMessage, writes, config, confirm: () => confirm() };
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
  const inputs = document.querySelectorAll<HTMLInputElement>("header .b3-switch");
  expect(inputs).toHaveLength(7);
  expect([...inputs].every(i => i.checked && i.labels?.length)).toBe(true);
  expect(f.saveData).not.toHaveBeenCalled();
  const adapters = [connectAutomaticAvif, connectNightImages, connectCodedTags, connectLinkHoverCard, connectHoverOutline];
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

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(".tt-settings " + selector)!;
const key = (name: string) => find<HTMLInputElement>('[data-key="' + name + '"]');
const go = (name: string) => find('nav [data-page="' + name + '"]').click();

it("uses English for settings, search and save feedback without translating stored values", async () => {
  vi.resetModules();
  vi.stubGlobal("siyuan", { config: { lang: "en_US" } });
  const f = fixture(false, (await import("./tool-switches")).connectTools);
  await f.open();
  expect(document.querySelector(".tt-settings")!.innerHTML).not.toMatch(/\p{Script=Han}/u);
  expect(f.input("night-image-dimming").getAttribute("aria-label")).toBe("Enable Night image filter");
  expect(key("ttl").getAttribute("aria-valuetext")).toBe("10 min");
  const search = find<HTMLInputElement>('input[type="search"]');
  search.value = "Exception";
  search.dispatchEvent(new Event("input"));
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(find("nav [aria-current]").dataset.page).toBe("night");
  find('[data-key=mode] [data-value=dim]').click();
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, options: { night: { mode: "dim" } } });
  expect(find(".tt-after figcaption").textContent).toContain("Brightness 70%");
  expect(find("footer [role=status]").textContent).toBe("Saved on this device.");
  f.tools.close();
});

it("searches, previews without writing, and applies one fresh edit over synced options and unknown fields", async () => {
  const f = fixture();
  f.state.choices = defaults;
  await f.open();
  const search = find<HTMLInputElement>('input[type="search"]');
  search.value = "反色";
  search.dispatchEvent(new Event("input"));
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(find("nav [aria-current]").dataset.page).toBe("night");
  expect(find(".tt-after svg").style.filter).toBe("invert(1)");
  find('[data-key=sample] [data-value=dim]').click();
  expect(find(".tt-after svg").style.filter).toBe("brightness(70%)");
  const level = key("level");
  level.value = "65";
  level.dispatchEvent(new Event("input"));
  expect(find(".tt-after svg").style.filter).toBe("brightness(65%)");
  expect(f.saveData).not.toHaveBeenCalled();
  const other = { future: 2, ...defaults, "coded-tag-display": false };
  const options = { avif: { q: 85 }, night: { future: "ok", zoom: false }, future: [3] };
  f.state.choices = { ...other, options };
  level.dispatchEvent(new Event("change"));
  await tick();
  expect(f.state.choices).toEqual({ ...other, options: { ...options, night: { ...options.night, level: 65 } } });
  expect(key("zoom").checked).toBe(false);
  expect(key("q").value).toBe("85");
  expect(find("nav [aria-current]").dataset.page).toBe("night");
  expect(find('nav [data-page=tags] small').textContent).toBe("已关闭");
  expect(find(".tt-pane h2 small").textContent).toContain("6 / 7");
  expect(connectNightImages).toHaveBeenCalledOnce();
  expect(vi.mocked(connectNightImages).mock.calls[0]![2]!()).toEqual({ mode: "invert", level: 65, zoom: false });
  expect(vi.mocked(connectAutomaticAvif).mock.calls[0]![2]!().q).toBe(85);
  f.tools.close();
});

it("confirms a scoped reset, preserves activation and ignores stale confirmations", async () => {
  const f = fixture();
  const options = { links: { git: false }, night: { mode: "dim", level: 10, extra: 4 } };
  f.state.choices = { ...defaults, options };
  await f.open();
  find('.tt-grid [data-page=night]').click();
  find(".tt-reset").click();
  expect(f.saveData).not.toHaveBeenCalled();
  go("links");
  f.confirm();
  expect(f.saveData).not.toHaveBeenCalled();
  go("night");
  find(".tt-reset").click();
  f.confirm();
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, options: {
    links: options.links, night: { mode: "invert", level: 70, zoom: true, extra: 4 },
  } });
  expect(key("level").value).toBe("70");
  go("memo");
  const draft = find<HTMLInputElement>("form input");
  draft.value = "/draft";
  draft.dispatchEvent(new Event("input"));
  go("general");
  go("memo");
  expect(draft.value).toBe("/draft");
  find(".tt-reset").click();
  f.confirm();
  expect(draft.value).toBe("/notes");
  expect(f.saveData).toHaveBeenCalledOnce();
  go("avif");
  find(".tt-reset").click();
  f.tools.close();
  f.confirm();
  expect(f.saveData).toHaveBeenCalledOnce();
});

it("refreshes only changed tools, avoids duplicate delivery and restores controls on failed save", async () => {
  const night = vi.fn();
  const links = vi.fn();
  vi.mocked(connectNightImages).mockReturnValueOnce(Object.assign(vi.fn(), { refresh: night }));
  vi.mocked(connectLinkHoverCard).mockReturnValueOnce(Object.assign(vi.fn(), { refresh: links }));
  const f = fixture();
  await f.open();
  go("links");
  f.state.choices = { ...defaults, options: { links: { ttl: 0, git: false, trigger: "alt" } } };
  await f.tools.refresh();
  await f.tools.refresh();
  expect(links).toHaveBeenCalledOnce();
  expect(night).not.toHaveBeenCalled();
  expect(key("git").checked).toBe(false);
  expect(key("ttl").value).toBe("0");
  expect(key("trigger").value).toBe("alt");
  f.saveData.mockResolvedValueOnce({ code: 1 });
  key("git").click();
  await tick();
  expect(key("git").checked).toBe(false);
  expect(links).toHaveBeenCalledOnce();
  key("git").click();
  await tick();
  expect(links).toHaveBeenCalledTimes(2);
  expect(key("git").checked).toBe(true);
  f.tools.close();
});

it("does not overwrite malformed options, even after a previous valid read", async () => {
  const f = fixture();
  await f.open();
  go("night");
  for (const options of [null, [], { move: { color: "red" } }, { links: { trigger: "other" } },
    { night: { zoom: 0 } }, { night: { level: 17 } }, { avif: { min: "50" } }, { avif: { save: 90 } }]) {
    f.state.choices = { ...defaults, options };
    await f.tools.refresh();
    expect(key("zoom").disabled).toBe(true);
    expect(key("zoom").checked).toBe(true);
    key("zoom").click();
  }
  expect(f.saveData).not.toHaveBeenCalled();
  f.tools.close();
});

it("reads six-switch files without writing, then saves only explicit outline changes and honors disable", async () => {
  const f = fixture();
  const legacy: Partial<typeof defaults> = { ...defaults, "coded-tag-display": false };
  delete legacy["hover-outline"];
  f.state.choices = { ...legacy, options: { links: { delay: 400 } } };
  await f.open();
  expect(f.input("hover-outline").checked).toBe(true);
  expect(f.saveData).not.toHaveBeenCalled();
  go("outline");
  const select = find<HTMLSelectElement>('[data-panel=outline] [data-key=depth]');
  select.value = "3";
  select.dispatchEvent(new Event("change"));
  await tick();
  expect(f.state.choices).toEqual({ ...legacy, "hover-outline": true, options: { links: { delay: 400 }, outline: { depth: 3 } } });
  expect(vi.mocked(connectHoverOutline).mock.calls[0]![2]()).toMatchObject({ delay: 300, leave: 500, width: 320, depth: 3 });
  f.input("hover-outline").click();
  await tick();
  expect(vi.mocked(connectHoverOutline).mock.results[0]!.value).toHaveBeenCalledOnce();
  expect(f.input("hover-outline").checked).toBe(false);
  expect(select.disabled).toBe(true);
  f.tools.close();
});
