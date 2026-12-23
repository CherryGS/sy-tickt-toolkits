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
  return { items, config, plugin, connect: () =>
    connectBlockMove(plugin as unknown as SiYuan.Plugin, sy as unknown as typeof SiYuan) };
}

afterEach(() => {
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
  const disconnect = f.connect()!;
  expect(f.plugin.setting).toBe(original);
  const open = () => f.items[0]!.createActionElement().querySelector("button")!;
  const first = open();
  expect(first.textContent).toBe("验证块移动");
  expect(runDesktop).not.toHaveBeenCalled();
  let finish!: () => void;
  vi.mocked(runDesktop).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  first.click();
  const reopened = open();
  expect(reopened.disabled).toBe(true);
  reopened.click();
  expect(runDesktop).toHaveBeenCalledOnce();
  disconnect();
  expect(f.plugin.eventBus.off).toHaveBeenCalledOnce();
  expect(vi.mocked(runDesktop).mock.calls[0]![5].aborted).toBe(true);
  finish();
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(sy.showMessage).not.toHaveBeenCalled();
});
