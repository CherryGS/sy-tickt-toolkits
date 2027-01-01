// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { connectTools } from "./tool-switches";
import { connectCodedTags } from "./coded-tag-display";
import { connectLinkHoverCard } from "./link-hover-card";
import { connectHoverOutline } from "./hover-outline";

vi.mock("./hover-outline", () => ({ connectHoverOutline: vi.fn(() => vi.fn()) }));
vi.mock("./coded-tag-display", () => ({ connectCodedTags: vi.fn(() => vi.fn()) }));
vi.mock("./link-hover-card", () => ({ connectLinkHoverCard: vi.fn(() => vi.fn()) }));

const defaults = {
  "coded-tag-display": true,
  "link-hover-card": true, "keep-tab": true, "marked-block-move": true, "hover-outline": true,
  "table-column-width": true, "page-bookmarks": true,
};
const missing = { code: 404, msg: "missing", data: null };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}

function fixture(mobile = false, connect = connectTools) {
  const state = { choices: missing as unknown };
  const config = { readonly: false, fileTree: { openFilesUseCurrentTab: true } };
  vi.stubGlobal("siyuan", { config, isPublish: false });
  const read = vi.fn(async () => state.choices);
  const saveData = vi.fn(async (_file: string, choices: unknown) => {
    state.choices = choices;
    return { code: 0 };
  });
  const fetchSyncPost = vi.fn(async (url: string, body: { path?: string }) => {
    if (url === "/api/file/getFile" && body.path === "/data/storage/petal/test/tool-switches.json") return read();
    throw Error("unexpected request");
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
  const addCommand = vi.fn<(command: SiYuan.ICommand) => void>();
  const getActiveTab = vi.fn();
  const plugin = { name: "test", addCommand, setting: undefined as Setting | undefined, saveData,
    eventBus: { on: vi.fn(), off: vi.fn() } };
  const showMessage = vi.fn();
  let confirm = () => {};
  const tools = connect(plugin as unknown as SiYuan.Plugin, {
    getFrontend: () => mobile ? "mobile" : "desktop", getBackend: () => mobile ? "android" : "linux",
    Setting, fetchSyncPost, showMessage, getActiveTab,
    confirm: (_title: string, _message: string, yes: () => void) => { confirm = yes; },
  } as unknown as typeof SiYuan);
  const open = async () => { plugin.setting!.open(); await tick(); };
  const input = (id: keyof typeof defaults) => document.querySelector<HTMLInputElement>('[name="' + id + '"]')!;
  return { tools, plugin, state, read, saveData, open, input, showMessage, addCommand, getActiveTab, fetchSyncPost, config, confirm: () => confirm() };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("waits for preferences and layout, then connects only changed adapters through off/on and teardown", async () => {
  const f = fixture();
  expect(connectLinkHoverCard).not.toHaveBeenCalled();
  await f.tools.refresh();
  expect(connectCodedTags).not.toHaveBeenCalled();
  await f.tools.layoutReady();
  await f.tools.refresh();
  await f.open();
  const inputs = document.querySelectorAll<HTMLInputElement>("header .b3-switch");
  expect([...inputs].map(i => i.name)).toEqual(Object.keys(defaults));
  expect([...inputs].every(i => i.checked && i.labels?.length)).toBe(true);
  expect(f.saveData).not.toHaveBeenCalled();
  const adapters = [connectCodedTags, connectLinkHoverCard, connectHoverOutline];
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

it("saves one fresh choice and serializes delivery behind it", async () => {
  const f = fixture();
  await f.tools.refresh();
  await f.open();
  f.state.choices = { ...defaults, "link-hover-card": false };
  const save = deferred<{ code: number }>();
  f.saveData.mockReturnValueOnce(save.promise);
  f.input("keep-tab").click();
  f.input("hover-outline").click();
  await tick();
  const delivery = f.tools.refresh();
  await tick();
  expect(f.saveData).toHaveBeenCalledOnce();
  expect(f.saveData).toHaveBeenCalledWith("tool-switches.json", { ...defaults, "link-hover-card": false, "keep-tab": false });
  expect(f.read).toHaveBeenCalledTimes(3);
  expect(f.input("hover-outline").disabled).toBe(true);
  f.state.choices = { ...defaults, "link-hover-card": false, "keep-tab": false };
  save.resolve({ code: 0 });
  await delivery;
  expect(f.input("link-hover-card").checked).toBe(false);
  f.input("keep-tab").click();
  await tick();
  expect(f.input("keep-tab").checked).toBe(true);
  expect(f.saveData).toHaveBeenCalledTimes(2);
  f.tools.close();
});

it("merges live bookmark and table actions in fixed order and drops empty groups on shutdown", async () => {
  const f = fixture();
  await f.tools.refresh();
  document.body.innerHTML = `<div data-type="wnd"><div class="protyle-wysiwyg">
    <div data-type="NodeTable" data-node-id="20261221000000-abcdefg">
      <div><table contenteditable="true"><colgroup><col></colgroup>
        <tbody><tr><td>Text</td></tr></tbody></table></div>
    </div>
  </div></div>`;
  const body = document.querySelector<HTMLElement>(".protyle-wysiwyg")!;
  const block = body.firstElementChild!;
  const transaction = vi.fn();
  const protyle = {
    element: body.parentElement, wysiwyg: { element: body }, options: {}, block: { rootID: "20261221000000-0000001" },
    model: { parent: { headElement: Object.assign(document.createElement("li"), { className: "item--focus" }) } },
    getInstance: () => ({ protyle, transaction }),
  };
  expect(f.plugin.eventBus.on).toHaveBeenCalledOnce();
  const [event, open] = f.plugin.eventBus.on.mock.calls[0]!;
  expect(event).toBe("click-blockicon");
  function group(blockElements = [block]) {
    const addItem = vi.fn();
    open({ detail: { protyle, blockElements, menu: { addItem } } });
    if (!addItem.mock.calls.length) return [];
    expect(addItem).toHaveBeenCalledOnce();
    const entry = addItem.mock.calls[0]![0];
    expect(entry).toMatchObject({ label: "TickT Toolkits", type: "submenu", icon: "iconLayoutGrid" });
    return entry.submenu.map((item: { label: string }) => item.label);
  }
  expect(group()).toEqual(["添加页内书签", "添加命名书签…", "舒展列宽"]);
  expect(group([block, block])).toEqual([]);
  expect(transaction).not.toHaveBeenCalled();
  f.state.choices = { ...defaults, "page-bookmarks": false };
  await f.tools.refresh();
  expect(group()).toEqual(["舒展列宽"]);
  block.setAttribute("custom-tickt-bookmark", "1");
  f.state.choices = defaults;
  await f.tools.refresh();
  await f.tools.refresh();
  expect(group()).toEqual(["重命名页内书签…", "移除页内书签", "舒展列宽"]);
  expect(f.plugin.eventBus.on).toHaveBeenCalledOnce();
  f.tools.close();
  expect(f.plugin.eventBus.off).toHaveBeenCalledWith(event, open);
  expect(group()).toEqual([]);
});

it("defaults column sizing on for older settings and shares the block menu listener", async () => {
  const f = fixture();
  const old: Partial<typeof defaults> = { ...defaults };
  delete old["table-column-width"];
  f.state.choices = old;
  await f.open();
  await f.tools.refresh();
  go("columns");
  expect(find(".tt-reset").hidden).toBe(true);
  expect(f.plugin.eventBus.on).toHaveBeenCalledOnce();
  expect(f.input("table-column-width").checked).toBe(true);
  f.input("table-column-width").click();
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, "table-column-width": false });
  expect(f.plugin.eventBus.off).not.toHaveBeenCalled();
  f.tools.close();
  expect(f.plugin.eventBus.off).toHaveBeenCalledWith("click-blockicon", f.plugin.eventBus.on.mock.calls[0]![1]);
});

it("defaults keep-tab on for existing users and gates one native command across sync and unload", async () => {
  const f = fixture();
  const old: Partial<typeof defaults> = { ...defaults };
  delete old["keep-tab"];
  f.state.choices = { ...old, "shorthand-settings": false };
  const header = document.createElement("li");
  header.className = "item item--focus item--unupdate";
  const model = { editor: { protyle: {} } };
  Object.assign(model.editor.protyle, { model });
  f.getActiveTab.mockReturnValue({ headElement: header, model });
  const command = f.addCommand.mock.calls[0]![0];
  const context = { source: "shortcut", focus: "editor" } as const;
  expect(command.hotkey).toBe("⌘S");
  expect(command.when!(context)).toBe(false);
  await f.open();
  document.body.append(header);
  expect(f.saveData).not.toHaveBeenCalled();
  expect(f.input("keep-tab").checked).toBe(true);
  expect(document.querySelector('[name="shorthand-settings"]')).toBeNull();
  expect(command.when!(context)).toBe(true);
  f.input("keep-tab").click();
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, "keep-tab": false, "shorthand-settings": false });
  expect(command.when!(context)).toBe(false);
  command.callback!();
  expect(header.classList.contains("item--unupdate")).toBe(true);
  f.state.choices = defaults;
  await f.tools.refresh();
  expect(f.addCommand).toHaveBeenCalledTimes(2);
  expect(command.when!(context)).toBe(true);
  command.callback!();
  expect(header.className).toBe("item item--focus");
  expect(command.when!(context)).toBe(false);
  f.tools.close();
  header.classList.add("item--unupdate");
  expect(command.when!(context)).toBe(false);
});

it("keeps unreadable settings inactive until retry, preserves a known state and never writes on a failed read", async () => {
  const f = fixture();
  f.state.choices = { ...defaults, "link-hover-card": "yes" };
  await f.tools.refresh();
  await f.tools.layoutReady();
  await f.open();
  expect(connectHoverOutline).not.toHaveBeenCalled();
  expect(f.input("link-hover-card").disabled).toBe(true);
  expect(document.body.textContent).toContain("重新打开");
  f.state.choices = { ...defaults, "link-hover-card": false };
  await f.open();
  expect(connectHoverOutline).toHaveBeenCalledOnce();
  f.read.mockRejectedValueOnce(Error());
  f.input("link-hover-card").click();
  await tick();
  expect(f.saveData).not.toHaveBeenCalled();
  expect(connectLinkHoverCard).not.toHaveBeenCalled();
  expect(f.input("link-hover-card").checked).toBe(false);
  expect(f.input("link-hover-card").disabled).toBe(true);
  await f.tools.refresh();
  expect(f.input("link-hover-card").disabled).toBe(false);
  f.saveData.mockResolvedValueOnce({ code: -1 });
  f.input("link-hover-card").click();
  await tick();
  expect(document.body.textContent).toContain("未能确认保存");
  expect(connectLinkHoverCard).not.toHaveBeenCalled();
  f.input("link-hover-card").click();
  await tick();
  expect(connectLinkHoverCard).toHaveBeenCalledOnce();
  f.tools.close();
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
  expect(connectLinkHoverCard).not.toHaveBeenCalled();
  expect(connectCodedTags).not.toHaveBeenCalled();
});

it("loads only switches on mobile, even with a retired destination switch", async () => {
  const f = fixture(true);
  f.state.choices = { ...defaults, "shorthand-settings": true };
  await f.tools.refresh();
  await f.tools.layoutReady();
  await f.tools.refresh();
  expect(f.plugin.setting).toBeUndefined();
  expect(f.addCommand).not.toHaveBeenCalled();
  expect(f.fetchSyncPost).toHaveBeenCalledTimes(2);
  expect(f.read).toHaveBeenCalledTimes(2);
  expect(f.showMessage).not.toHaveBeenCalled();
  f.tools.close();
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
  expect(f.input("hover-outline").getAttribute("aria-label")).toBe("Enable Hover outline");
  expect(key("ttl").getAttribute("aria-valuetext")).toBe("10 min");
  const search = find<HTMLInputElement>('input[type="search"]');
  search.value = "Repository";
  search.dispatchEvent(new Event("input"));
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(find("nav [aria-current]").dataset.page).toBe("links");
  key("trigger").value = "ctrl";
  key("trigger").dispatchEvent(new Event("change"));
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, options: { links: { trigger: "ctrl" } } });
  expect(find("footer [role=status]").textContent).toBe("Saved on this device.");
  f.tools.close();
});

it("searches, previews without writing, and preserves synced and retired fields on edit", async () => {
  const f = fixture();
  const previous = {
    ...defaults, "automatic-avif": false, "night-image-dimming": true,
    options: { avif: { q: 85 }, night: { zoom: false } },
  };
  f.state.choices = previous;
  await f.open();
  expect(document.querySelectorAll(".tt-grid button")).toHaveLength(7);
  expect(find(".tt-pane h2 small").textContent).toContain("7 / 7");
  const search = find<HTMLInputElement>('input[type="search"]');
  search.value = "透明度";
  search.dispatchEvent(new Event("input"));
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(find("nav [aria-current]").dataset.page).toBe("move");
  const alpha = key("alpha");
  const preview = find(".tt-example div").style;
  const original = preview.boxShadow;
  alpha.value = "25";
  alpha.dispatchEvent(new Event("input"));
  expect(preview.boxShadow).not.toBe(original);
  expect(f.saveData).not.toHaveBeenCalled();
  const other = { future: 2, ...previous, "coded-tag-display": false };
  const options = { ...previous.options, links: { ttl: 5 }, move: { future: "ok", toast: false }, future: [3] };
  f.state.choices = { ...other, options };
  alpha.dispatchEvent(new Event("change"));
  await tick();
  expect(f.state.choices).toEqual({ ...other, options: { ...options, move: { ...options.move, alpha: 25 } } });
  expect(key("toast").checked).toBe(false);
  expect(key("ttl").value).toBe("5");
  expect(find("nav [aria-current]").dataset.page).toBe("move");
  expect(find('nav [data-page=tags] small').textContent).toBe("已关闭");
  expect(find(".tt-pane h2 small").textContent).toContain("6 / 7");
  expect(connectLinkHoverCard).toHaveBeenCalledOnce();
  expect(vi.mocked(connectLinkHoverCard).mock.calls[0]![2]!().ttl).toBe(5);
  f.tools.close();
});

it("confirms a scoped reset, preserves activation and ignores stale confirmations", async () => {
  const f = fixture();
  const options = { links: { git: false }, tags: { code: false, extra: 4 } };
  f.state.choices = { ...defaults, options };
  await f.open();
  find('.tt-grid [data-page=tags]').click();
  find(".tt-reset").click();
  expect(f.saveData).not.toHaveBeenCalled();
  go("links");
  f.confirm();
  expect(f.saveData).not.toHaveBeenCalled();
  go("tags");
  find(".tt-reset").click();
  f.confirm();
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, options: {
    links: options.links, tags: { code: true, step: true, extra: 4 },
  } });
  expect(key("code").checked).toBe(true);
  go("keep");
  expect(find(".tt-reset").hidden).toBe(true);
  expect(find("[data-panel=keep]").textContent).toContain("Ctrl+S");
  expect(find(".tt-keep-hint").hidden).toBe(true);
  f.config.fileTree.openFilesUseCurrentTab = false;
  await f.tools.refresh();
  expect(find(".tt-keep-hint").hidden).toBe(false);
  expect(f.saveData).toHaveBeenCalledOnce();
  go("outline");
  find(".tt-reset").click();
  f.tools.close();
  f.confirm();
  expect(f.saveData).toHaveBeenCalledOnce();
});

it("refreshes only changed tools, avoids duplicate delivery and restores controls on failed save", async () => {
  const outline = vi.fn();
  const links = vi.fn();
  vi.mocked(connectHoverOutline).mockReturnValueOnce(Object.assign(vi.fn(), { refresh: outline }));
  vi.mocked(connectLinkHoverCard).mockReturnValueOnce(Object.assign(vi.fn(), { refresh: links }));
  const f = fixture();
  await f.open();
  go("links");
  f.state.choices = { ...defaults, options: { links: { ttl: 0, git: false, trigger: "alt" } } };
  await f.tools.refresh();
  await f.tools.refresh();
  expect(links).toHaveBeenCalledOnce();
  expect(outline).not.toHaveBeenCalled();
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
  go("tags");
  for (const options of [null, [], { move: { color: "red" } }, { links: { trigger: "other" } },
    { tags: { code: 0 } }, { links: { delay: 117 } }, { outline: { depth: "3" } }, { move: { alpha: 90 } }]) {
    f.state.choices = { ...defaults, options };
    await f.tools.refresh();
    expect(key("code").disabled).toBe(true);
    expect(key("code").checked).toBe(true);
    key("code").click();
  }
  expect(f.saveData).not.toHaveBeenCalled();
  f.tools.close();
});

it("reads pre-outline files without writing, then saves only explicit outline changes and honors disable", async () => {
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

it("defaults page bookmarks on and retires the marker and menu without disconnecting the outline", async () => {
  const f = fixture();
  const old: Partial<typeof defaults> = { ...defaults };
  delete old["page-bookmarks"];
  f.state.choices = old;
  await f.open();
  go("bookmarks");
  expect(f.input("page-bookmarks").checked).toBe(true);
  expect(find(".tt-reset").hidden).toBe(true);
  const marker = () => !!document.head.querySelector("style[data-tickt-bookmarks]");
  expect(marker()).toBe(true);
  f.input("page-bookmarks").click();
  await tick();
  expect(f.state.choices).toEqual({ ...defaults, "page-bookmarks": false });
  expect(marker()).toBe(false);
  expect(f.plugin.eventBus.off).not.toHaveBeenCalled();
  expect(connectHoverOutline).toHaveBeenCalledOnce();
  expect(vi.mocked(connectHoverOutline).mock.results[0]!.value).not.toHaveBeenCalled();
  f.tools.close();
});
