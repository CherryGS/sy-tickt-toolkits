// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { connectBlockMove } from "./index";
import { runDesktop } from "./runtime";

const sy = {
  Constants: { SIYUAN_VERSION: "3.9.0" },
  getFrontend: vi.fn(() => "desktop"),
  getBackend: vi.fn(() => "windows"),
  showMessage: vi.fn(),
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

function setup() {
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
  return { items, config, plugin, open, connect: () =>
    connectBlockMove(plugin as unknown as SiYuan.Plugin, sy as unknown as typeof SiYuan) };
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
  expect(bar.max).toBe(9);
  expect(bar.value).toBe(3);
  expect(reopened.parentElement!.textContent).toContain("4/9 · 跨文档移动连续块");
  progress("Single");
  expect(bar.value).toBe(3);
  progress("finish");
  expect(bar.value).toBe(8);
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
  expect(bar.value).toBe(6);
  await vi.waitFor(() => expect(row.textContent).toContain("测试中断"));
  expect(bar.hidden).toBe(true);
  button.click();
  expect(row.textContent).toContain("1/9 · 准备临时工作空间");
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
