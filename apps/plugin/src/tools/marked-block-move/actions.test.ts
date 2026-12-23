// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { actions } from "./actions";
import { capture, place, type Mark } from "./engine";
import type { Receipt, Store } from "./eligibility";

vi.mock("./engine", () => ({ capture: vi.fn(), place: vi.fn() }));
afterEach(() => {
  document.body.replaceChildren();
  vi.resetAllMocks();
});

function setup() {
  let record: Receipt = { key: "current", attempt: "first", status: "passed" };
  const store: Store = {
    read: () => record,
    write: value => { record = value; },
    exclusive: work => work(),
  };
  const id = (n: number) => "20261224000000-000000" + n;
  const element = document.createElement("div");
  const blocks = [1, 2, 3].map(n => {
    const node = document.createElement("div");
    node.dataset.nodeId = id(n);
    node.dataset.type = "NodeParagraph";
    element.append(node);
    return node;
  });
  document.body.append(element);
  const protyle = { wysiwyg: { element }, notebookId: id(4), block: { rootID: id(5) } };
  const notify = vi.fn();
  const settings = vi.fn();
  const check = vi.fn(async (_key: string) => {});
  const showSource = vi.fn();
  const tool = actions({ store, key: () => "current", current: () => true, notify, showSource,
    post: vi.fn(), refresh: vi.fn(), settings, check });
  const menu = (count = 1) => tool.menu({ protyle, blocks: blocks.slice(0, count) });
  vi.mocked(capture).mockImplementation(async ctx => ({
    ids: ctx.blocks.map(b => b.dataset.nodeId!), folded: true, nested: false,
  } as Mark));
  async function click(index = 0, count = 1) {
    menu(count)[index]!.click!();
    await vi.waitFor(() => expect(tool.busy()).toBeUndefined());
  }
  return { tool, menu, click, store, notify, settings, check, blocks, showSource };
}

it("opens settings without starting a check and rejects overlapping checks", async () => {
  const f = setup();
  f.store.write({ key: "old", status: "passed", attempt: "first" });
  expect(f.menu().map(x => x.label)).toEqual(["块移动需验证…"]);
  await f.click();
  expect(f.settings).toHaveBeenCalledOnce();
  expect(f.check).not.toHaveBeenCalled();
  const first = f.tool.check();
  expect(f.menu()[0]?.label).toContain("验证中");
  await Promise.all([first, f.tool.check()]);
  expect(f.check).toHaveBeenCalledOnce();
  expect(f.menu()[0]?.label).toBe("标记为移动源");
});

it("distinguishes selected count from accompanying blocks and prevents stale or ambiguous actions", async () => {
  const f = setup();
  await f.click(0, 3);
  expect(f.showSource).toHaveBeenLastCalledWith(f.blocks.map(b => b.dataset.nodeId));
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("3 个选中块，折叠内容");
  const old = f.menu();
  expect(old.map(x => x.label)).toEqual(["移动到此块前（3）", "移动到此块后（3）", "取消标记", "改为标记此块"]);
  expect(f.menu(2).map(x => x.label)).toEqual(["取消标记（3）", "改为标记所选块"]);
  await f.click(3);
  expect(f.showSource).toHaveBeenLastCalledWith([f.blocks[0]!.dataset.nodeId]);
  old[0]?.click?.();
  expect(place).not.toHaveBeenCalled();
  expect(f.menu()[0]?.label).toBe("移动到此块前（1）");
  await f.click(2);
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.menu()[0]?.label).toBe("标记为移动源");
});

it("keeps marks only through target refusal or rejected replacement", async () => {
  const f = setup();
  await f.click();
  vi.mocked(capture).mockRejectedValueOnce(Error());
  await f.click(3);
  vi.mocked(place).mockResolvedValueOnce("target").mockResolvedValueOnce("source");
  await f.click();
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("保留标记");
  expect(f.showSource).toHaveBeenCalledTimes(1);
  await f.click();
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("重新标记");
  expect(f.menu()).toHaveLength(1);
});

it("consumes uncertain submissions once and blocks a late action after another window checks", async () => {
  const f = setup();
  await f.click();
  vi.mocked(place).mockImplementationOnce(async (_m, _ctx, _side, _post, submit) => {
    expect(submit()).toBe(true);
    expect(f.showSource).toHaveBeenLastCalledWith([]);
    expect(submit()).toBe(false);
    throw Error();
  });
  await f.click(1);
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("检查原位置和目标位置");
  expect(f.menu()[0]?.label).toBe("标记为移动源");
  await f.click();
  const stale = f.menu()[0]!;
  f.store.write({ key: "current", status: "pending", attempt: "second" });
  stale.click!();
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(place).toHaveBeenCalledOnce();
  expect(f.menu()[0]?.label).toBe("块移动需验证…");
});
