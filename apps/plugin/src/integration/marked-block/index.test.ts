// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { blockMenu } from "../block-menu";
import { connectBlockMove } from "./index";
import { runDesktop } from "./runtime";
import { capture, place, type Mark, type MoveOptions } from "../../tools/marked-block-move";

vi.mock("../../tools/marked-block-move/engine", () => ({ capture: vi.fn(), revise: vi.fn(), place: vi.fn() }));
const sy = {
  Constants: { SIYUAN_VERSION: "3.9.0" },
  getFrontend: vi.fn(() => "desktop"),
  getBackend: vi.fn(() => "windows"),
  showMessage: vi.fn(),
  confirm: vi.fn<typeof SiYuan.confirm>(),
};
vi.mock("./device", () => ({
  deviceStore() {
    let record: unknown;
    return {
      read: () => record, write: (value: unknown) => { record = value; },
      exclusive: (action: () => Promise<void>) => action(),
    };
  },
}));
vi.mock("./runtime", () => ({ runDesktop: vi.fn() }));

function setup(create = connectBlockMove) {
  const items: { createActionElement(): HTMLElement }[] = [];
  const plugin = {
    name: "test", setting: { addItem: (item: typeof items[number]) => items.push(item) },
    openSetting: vi.fn(), eventBus: { on: vi.fn(), off: vi.fn() },
  };
  const system = { workspaceDir: "C:/Test", kernelVersion: "3.9.0" };
  const config = { readonly: false, system };
  vi.stubGlobal("siyuan", { config, isPublish: false });
  async function open() {
    const row = items[0]!.createActionElement();
    document.body.replaceChildren(row);
    await Promise.resolve();
    return row;
  }
  return { items, config, plugin, open, connect: (options?: () => MoveOptions, settings?: () => void) =>
    create(plugin as unknown as SiYuan.Plugin, sy as unknown as typeof SiYuan, blockMenu(plugin as unknown as SiYuan.Plugin), options, settings) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.mocked(sy.getFrontend).mockReturnValue("desktop");
  vi.mocked(sy.getBackend).mockReturnValue("windows");
});

it("never attaches on browsers, other platforms or read-only sessions", () => {
  const f = setup();
  vi.mocked(sy.getFrontend).mockReturnValue("browser-desktop");
  expect(f.connect()).toBeUndefined();
  vi.mocked(sy.getFrontend).mockReturnValue("desktop");
  vi.mocked(sy.getBackend).mockReturnValue("linux");
  expect(f.connect()).toBeUndefined();
  vi.mocked(sy.getBackend).mockReturnValue("windows");
  f.config.readonly = true;
  expect(f.connect()).toBeUndefined();
  expect(f.items).toHaveLength(0);
  expect(f.plugin.eventBus.on).not.toHaveBeenCalled();
  expect(runDesktop).not.toHaveBeenCalled();
});

it.runIf(process.platform === "win32")("shows English verification progress and preserves the original diagnostic", async () => {
  vi.stubGlobal("siyuan", { config: { lang: "en" } });
  vi.resetModules();
  const f = setup((await import("./index")).connectBlockMove);
  vi.stubGlobal("process", { ...process, versions: { ...process.versions, electron: "44" } });
  const moves = f.connect()!;
  moves.enable(true);
  const row = await f.open();
  const button = row.querySelector("button")!;
  const progress = row.querySelector("progress")!;
  expect(button.textContent).toBe("Verify block moves");
  expect(progress.getAttribute("aria-label")).toBe("Block move verification progress");
  vi.mocked(runDesktop).mockImplementationOnce(async (...args) => {
    args[6]("Folded");
    throw Error("原始错误 <E1>");
  });
  button.click();
  expect(progress.getAttribute("aria-valuetext")).toBe("Verifying 8/15 · Moving a folded heading and its contents");
  await vi.waitFor(() => expect(row.textContent).toContain("Verification failed. Block moves are disabled. 原始错误 <E1>"));
  expect(sy.showMessage.mock.lastCall?.[0]).toBe("Block move verification failed. 原始错误 &lt;E1&gt;");
  moves.close();
});

it.runIf(process.platform === "win32")("opens the move page, repaints a live mark and retires native confirmations", async () => {
  const f = setup();
  vi.stubGlobal("process", { ...process, versions: { ...process.versions, electron: "44" } });
  const options: MoveOptions = { mark: true, color: "#e69a26", alpha: 14, confirm: "always", toast: true };
  const settings = vi.fn();
  const moves = f.connect(() => options, settings)!;
  moves.enable(true);
  const row = await f.open();
  const element = document.createElement("div");
  const block = document.createElement("div");
  block.dataset.type = "NodeParagraph";
  block.dataset.nodeId = "20261224000000-0000001";
  const target = document.createElement("div");
  target.dataset.type = "NodeParagraph";
  target.dataset.nodeId = "20261224000000-0000004";
  element.append(block, target);
  document.body.append(element);
  const protyle = { wysiwyg: { element }, notebookId: "20261224000000-0000002", block: { rootID: "20261224000000-0000003" } };
  type MenuItem = { label: string; icon?: string; type?: string; click?(): void; submenu?: MenuItem[] };
  function menu(candidate = block) {
    const items: MenuItem[] = [];
    const menu = { addItem: (item: typeof items[number]) => items.push(item) };
    f.plugin.eventBus.on.mock.calls[0]![1]({ detail: { menu, protyle, blockElements: [candidate] } });
    expect(items).toMatchObject([{ label: "TickT Toolkits", icon: "iconLayoutGrid", type: "submenu" }]);
    return items[0]!.submenu!;
  }
  function commands(candidate = block) {
    const items = menu(candidate);
    expect(items).toMatchObject([{ label: "块移动", icon: "iconMove", type: "submenu" }]);
    return items[0]!.submenu!;
  }
  const shortcut = menu();
  expect(shortcut).toMatchObject([{ label: "块移动需验证…", icon: "iconMove" }]);
  expect(shortcut[0]?.submenu).toBeUndefined();
  shortcut[0]!.click!();
  expect(settings).toHaveBeenCalledOnce();
  expect(runDesktop).not.toHaveBeenCalled();
  vi.mocked(runDesktop).mockResolvedValueOnce(undefined);
  row.querySelector("button")!.click();
  await vi.waitFor(() => expect(row.textContent).toContain("验证通过"));
  vi.mocked(capture).mockResolvedValueOnce({
    ids: [block.dataset.nodeId], root: protyle.block.rootID, notebook: protyle.notebookId, item: false,
  } as Mark);
  expect(commands().map(item => item.label)).toEqual(["标记为移动源"]);
  commands()[0]!.click!();
  await vi.waitFor(() => expect(document.head.textContent).toContain("#e69a26"));
  expect(document.head.textContent).toContain('[data-type="NodeListItem"]');
  options.mark = false;
  moves.refresh();
  expect(document.head.textContent).not.toContain(block.dataset.nodeId);
  expect(commands().map(item => item.label)).toContain("从移动源移除");
  expect(commands(target).map(item => item.label)).toContain("追加到移动源");
  expect(commands().some(item => item.label.startsWith("移动到"))).toBe(false);
  const placement = (label: string) => commands(target).find(item => item.label.startsWith(label));
  expect(placement("移动到此块前")).toBeDefined();
  Object.assign(options, { mark: true, color: "#cafeba", alpha: 50 });
  moves.refresh();
  expect(document.head.textContent).toContain("#cafeba80");
  placement("移动到此块前")!.click!();
  expect(sy.confirm).toHaveBeenCalledOnce();
  sy.confirm.mock.calls[0]![3]!({} as SiYuan.Dialog);
  await vi.waitFor(() => expect(placement("移动到此块前")).toBeDefined());
  placement("移动到此块后")!.click!();
  moves.close();
  sy.confirm.mock.calls[1]![2]!();
  moves.refresh();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(document.head.textContent).not.toContain(block.dataset.nodeId);
  expect(place).not.toHaveBeenCalled();
});

it.runIf(process.platform === "win32")("keeps a single check across settings reopen and drops stale completion on unload", async () => {
  const f = setup();
  vi.stubGlobal("process", { ...process, versions: { ...process.versions, electron: "44" } });
  const original = f.plugin.setting;
  const moves = f.connect()!;
  moves.enable(true);
  expect(f.plugin.setting).toBe(original);
  const first = (await f.open()).querySelector("button")!;
  expect(first.textContent).toBe("验证块移动");
  expect(runDesktop).not.toHaveBeenCalled();
  let finish!: () => void;
  vi.mocked(runDesktop).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  first.click();
  const progress = vi.mocked(runDesktop).mock.calls[0]![6];
  progress("Open");
  const reopened = (await f.open()).querySelector("button")!;
  const bar = reopened.parentElement!.querySelector("progress")!;
  expect(bar.hidden).toBe(false);
  expect(bar.max).toBe(15);
  expect(bar.value).toBe(3);
  expect(reopened.parentElement!.textContent).toContain("4/15 · 跨文档移动连续块");
  progress("Single");
  expect(bar.value).toBe(3);
  progress("Incremental");
  expect(reopened.parentElement!.textContent).toContain("7/15 · 追加、移除并跨文档移动选中块");
  progress("Database");
  expect(reopened.parentElement!.textContent).toContain("10/15 · 移动数据库块并核对绑定");
  progress("Levels");
  expect(reopened.parentElement!.textContent).toContain("14/15 · 跨层级移动列表项并生成新列表");
  progress("finish");
  expect(bar.value).toBe(14);
  expect(reopened.parentElement!.textContent).not.toContain("验证通过");
  expect(reopened.disabled).toBe(true);
  reopened.click();
  expect(runDesktop).toHaveBeenCalledOnce();
  moves.close();
  expect(f.plugin.eventBus.off).toHaveBeenCalledOnce();
  expect(vi.mocked(runDesktop).mock.calls[0]![5].aborted).toBe(true);
  finish();
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(sy.showMessage).not.toHaveBeenCalled();
});

it.runIf(process.platform === "win32")("hides progress on failure and starts a retry from the first stage", async () => {
  const f = setup();
  vi.stubGlobal("process", { ...process, versions: { ...process.versions, electron: "44" } });
  const moves = f.connect()!;
  moves.enable(true);
  const row = await f.open();
  const bar = row.querySelector("progress")!;
  const button = row.querySelector("button")!;
  expect(bar.hidden).toBe(true);
  vi.mocked(runDesktop).mockImplementationOnce(async (...args) => {
    args[6]("Folded");
    throw Error("测试中断");
  }).mockResolvedValueOnce(undefined);
  button.click();
  expect(bar.value).toBe(7);
  await vi.waitFor(() => expect(row.textContent).toContain("测试中断"));
  expect(bar.hidden).toBe(true);
  button.click();
  expect(row.textContent).toContain("1/15 · 准备临时工作空间");
  expect(bar.value).toBe(0);
  await vi.waitFor(() => expect(row.textContent).toContain("验证通过"));
  expect(bar.hidden).toBe(true);
  moves.close();
});

it.runIf(process.platform === "win32")("cancels a verification even across immediate reactivation", async () => {
  const f = setup();
  vi.stubGlobal("process", { ...process, versions: { ...process.versions, electron: "44" } });
  const moves = f.connect()!;
  const row = await f.open();
  expect(row.childElementCount).toBe(0);
  moves.enable(true);
  const button = row.querySelector("button")!;
  let finish!: () => void;
  vi.mocked(runDesktop).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  button.click();
  moves.enable(false);
  expect(vi.mocked(runDesktop).mock.calls[0]![5].aborted).toBe(true);
  expect(button.disabled).toBe(true);
  expect(f.plugin.eventBus.off).toHaveBeenCalledOnce();
  moves.enable(true);
  finish();
  await vi.waitFor(() => expect(row.textContent).toContain("验证失败"));
  expect(button.disabled).toBe(false);
  expect(runDesktop).toHaveBeenCalledOnce();
  moves.close();
});
