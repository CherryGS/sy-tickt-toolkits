// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { actions, type MoveOptions } from "./actions";
import { capture, place, revise, type Mark } from "./engine";
import type { Receipt, Store } from "./eligibility";

vi.mock("./engine", () => ({ capture: vi.fn(), place: vi.fn(), revise: vi.fn() }));
afterEach(() => {
  document.body.replaceChildren();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function setup(create = actions) {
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
  const options: MoveOptions = { mark: true, color: "#e69a26", alpha: 14, confirm: "none", toast: true };
  const confirm = vi.fn(async (_message: string, _signal: AbortSignal) => true);
  let active: AbortController | undefined = new AbortController();
  const current = vi.fn(() => true);
  const tool = create({ store, key: () => "current", current, activation: () => active?.signal, notify, showSource,
    post: vi.fn(), refresh: vi.fn(), settings, check, options: () => options, confirm });
  function enable(on: boolean) {
    active?.abort();
    active = on ? new AbortController() : undefined;
    if (!on) tool.clear();
  }
  const menu = (count = 1, offset = 0) => tool.menu({ protyle, blocks: blocks.slice(offset, offset + count) });
  vi.mocked(capture).mockImplementation(async ctx => ({
    ids: ctx.blocks.map(b => b.dataset.nodeId!), folded: true, nested: false, item: false, notebook: ctx.protyle.notebookId, root: ctx.protyle.block.rootID,
  } as Mark));
  async function click(index = 0, count = 1, offset = 0) {
    menu(count, offset)[index]!.click!();
    await vi.waitFor(() => expect(tool.busy()).toBeUndefined());
  }
  const target = (index = 0) => click(index, 1, 2);
  return { tool, menu, click, target, store, notify, settings, check, blocks, showSource, enable, current, options, confirm, protyle };
}

it("keeps selection counts, folded placement and uncertain move guidance in English", async () => {
  vi.stubGlobal("siyuan", { config: { lang: "en" } });
  vi.resetModules();
  const f = setup((await import("./actions")).actions);
  expect(f.menu()[0]?.label).toBe("Mark for moving");
  await f.click(0, 2);
  expect(f.notify.mock.lastCall?.[0]).toContain("Marked 2 selected blocks. Folded content will move too.");
  f.options.confirm = "cross";
  f.protyle.block.rootID = "20261224000000-0000009";
  f.blocks[2]!.dataset.type = "NodeHeading";
  f.blocks[2]!.setAttribute("fold", "1");
  expect(f.menu(1, 2)[1]?.label).toBe("Move after folded section (2)");
  vi.mocked(place).mockImplementationOnce(async (_mark, _ctx, _side, _post, submit) => {
    submit();
    return "uncertain";
  });
  await f.target(1);
  expect(f.confirm.mock.lastCall?.[0]).toBe("Move 2 selected blocks after the folded section in another document?");
  expect(f.notify.mock.lastCall).toEqual([expect.stringContaining("Check both the source and destination"), true]);
  await f.click();
  expect(f.notify.mock.lastCall?.[0]).toContain("Marked 1 selected block.");
});

it("confirms only requested placements and keeps a canceled mark, retiring the old menu", async () => {
  const f = setup();
  f.options.confirm = "cross";
  await f.click(0, 2);
  vi.mocked(place).mockResolvedValue("target");
  await f.target();
  expect(f.confirm).not.toHaveBeenCalled();
  f.protyle.block.rootID = "20261224000000-0000009";
  f.confirm.mockResolvedValueOnce(false);
  const menu = f.menu();
  menu[1]!.click!();
  expect(f.tool.busy()).toBe("move");
  await vi.waitFor(() => expect(f.tool.busy()).toBeUndefined());
  expect(f.confirm.mock.calls[0]?.[0]).toContain("2 个选中块移到另一文档的目标块后");
  menu[1]!.click!();
  expect(f.confirm).toHaveBeenCalledOnce();
  expect(place).toHaveBeenCalledOnce();
  expect(f.menu()[0]!.label).toBe("移动到此块前（2）");
  await f.click();
  expect(place).toHaveBeenCalledTimes(2);
});

it.each(["target", "pass", "activation"] as const)("rejects changed %s after confirmation", async change => {
  const f = setup();
  f.options.confirm = "always";
  await f.click();
  f.confirm.mockImplementationOnce(async () => {
    if (change === "target") f.blocks[2]!.remove();
    if (change === "pass") f.store.write({ key: "current", attempt: "other", status: "pending" });
    if (change === "activation") {
      f.enable(false);
      f.enable(true);
    }
    return true;
  });
  await f.target();
  expect(f.confirm).toHaveBeenCalledOnce();
  expect(place).not.toHaveBeenCalled();
  expect(f.showSource.mock.calls.at(-1)?.[0]).toHaveLength(change === "target" ? 1 : 0);
});

it.each([
  [true, "moved", "已将"],
  [false, "moved", ""],
  [false, "uncertain", "移动结果未确认"],
] as const)("uses the toast preference (%s) at dispatch for %s", async (toast, outcome, expected) => {
  const f = setup();
  f.options.toast = !toast;
  await f.click();
  f.notify.mockClear();
  vi.mocked(place).mockImplementationOnce(async (_mark, _ctx, _side, _post, submit) => {
    f.options.toast = toast;
    expect(submit()).toBe(true);
    f.options.toast = !toast;
    f.enable(false);
    return outcome;
  });
  await f.target();
  expect(f.notify.mock.calls[0]?.[0] ?? "").toContain(expected);
  expect(f.notify).toHaveBeenCalledTimes(expected ? 1 : 0);
});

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
  expect(old.map(x => x.label)).toEqual(["从移动源移除", "取消标记（3）", "改为标记此块"]);
  expect(f.menu(2).map(x => x.label)).toEqual(["从移动源移除", "取消标记（3）", "改为标记所选块"]);
  await f.click(2);
  expect(f.showSource).toHaveBeenLastCalledWith([f.blocks[0]!.dataset.nodeId]);
  old[0]?.click?.();
  expect(place).not.toHaveBeenCalled();
  expect(f.menu(1, 2)[0]?.label).toBe("移动到此块前（1）");
  await f.click(1);
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.menu()[0]?.label).toBe("标记为移动源");
});

it("keeps marks only through target refusal or rejected replacement", async () => {
  const f = setup();
  await f.click();
  vi.mocked(capture).mockRejectedValueOnce(Error());
  await f.target(4);
  vi.mocked(place).mockResolvedValueOnce("target").mockResolvedValueOnce("source");
  await f.target();
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("保留标记");
  expect(f.showSource).toHaveBeenCalledTimes(1);
  await f.target();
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
  await f.target(1);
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

it("retires settings shortcuts, marks, old menus and in-flight captures without losing a pass", async () => {
  const f = setup();
  const old = f.menu();
  await f.click();
  const marked = f.menu();
  f.enable(false);
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.menu()).toEqual([]);
  await f.tool.check();
  expect(f.check).not.toHaveBeenCalled();
  f.enable(true);
  old[0]!.click!();
  marked[0]!.click!();
  expect(capture).toHaveBeenCalledOnce();
  expect(place).not.toHaveBeenCalled();
  const pending = f.click();
  f.enable(false);
  f.enable(true);
  await pending;
  expect(f.menu().map(item => item.label)).toEqual(["标记为移动源"]);
  f.store.write({ key: "other", attempt: "second", status: "passed" });
  const shortcut = f.menu()[0]!;
  f.enable(false);
  f.enable(true);
  shortcut.click!();
  expect(f.settings).not.toHaveBeenCalled();
});

it.each([
  ["moved", true, "已将 1 个选中块移到目标块前"],
  ["uncertain", true, "检查原位置和目标位置"],
  ["moved", false, ""],
] as const)("reports a submitted %s after disable only to the original session (%s)", async (result, live, text) => {
  const f = setup();
  await f.click();
  f.notify.mockClear();
  vi.mocked(place).mockImplementationOnce(async (_mark, _ctx, _side, _post, submit) => {
    expect(submit()).toBe(true);
    f.enable(false);
    f.current.mockReturnValue(live);
    if (result === "uncertain") throw Error();
    return result;
  });
  await f.target();
  if (live) expect(f.notify.mock.calls[0]?.[0]).toContain(text);
  else expect(f.notify).not.toHaveBeenCalled();
});

it("offers one contextual edit, refreshes counts, and discards an old menu", async () => {
  const f = setup();
  f.options.confirm = "always";
  await f.click();
  const old = f.menu(1, 2);
  expect(old.map(x => x.label)).toEqual(["移动到此块前（1）", "移动到此块后（1）", "追加到移动源", "取消标记", "改为标记此块"]);
  expect(f.menu(2).map(x => x.label)).toEqual(["追加到移动源", "取消标记（1）", "改为标记所选块"]);
  const ids = f.blocks.slice(0, 2).map(node => node.dataset.nodeId!);
  vi.mocked(revise).mockImplementationOnce(async mark => ({ ...mark, ids }));
  await f.click(0, 2);
  expect(f.showSource).toHaveBeenLastCalledWith(ids);
  expect(f.menu(1, 2)[0]?.label).toBe("移动到此块前（2）");
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("2 个选中块，折叠内容");
  old[0]!.click!();
  expect(place).not.toHaveBeenCalled();
  expect(f.menu(2)[0]!.label).toBe("从移动源移除");
  vi.mocked(revise).mockResolvedValueOnce("empty");
  await f.click(0, 2);
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.confirm).not.toHaveBeenCalled();
});

it("retains a valid mark on refusal, clears a stale one and ignores late revisions", async () => {
  const f = setup();
  await f.click();
  for (const reason of ["invalid", "incomplete"] as const) {
    vi.mocked(revise).mockResolvedValueOnce(reason);
    await f.target(2);
    expect(f.notify.mock.calls.at(-1)?.[0]).toContain("已保留原标记");
    expect(f.showSource).toHaveBeenCalledTimes(1);
  }
  vi.mocked(revise).mockResolvedValueOnce("source");
  await f.target(2);
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.notify.mock.calls.at(-1)?.[0]).toContain("重新标记");
  await f.click();
  vi.mocked(revise).mockImplementationOnce(async mark => { f.enable(false); f.enable(true); return mark; });
  await f.target(2);
  expect(f.showSource).toHaveBeenLastCalledWith([]);
  expect(f.menu()[0]?.label).toBe("标记为移动源");
});

it("does not append across documents or mix a paragraph with a list item", async () => {
  const f = setup();
  await f.click();
  f.protyle.block.rootID = "20261224000000-0000009";
  expect(f.menu(2).map(x => x.label)).toEqual(["取消标记（1）", "改为标记所选块"]);
  vi.mocked(capture).mockResolvedValueOnce({
    root: f.protyle.block.rootID, notebook: f.protyle.notebookId, ids: [f.blocks[0]!.dataset.nodeId], item: true,
  } as Mark);
  await f.click(3);
  expect(f.menu()[0]?.label).toBe("从移动源移除");
  expect(f.menu(1, 2).map(x => x.label)).not.toContain("追加到移动源");
});

it("offers item revisions and omits list-flattening placements without hiding cancellation", async () => {
  const f = setup();
  const list = document.createElement("div");
  list.dataset.type = "NodeList";
  list.dataset.nodeId = "20261224000000-0000006";
  f.protyle.wysiwyg.element.append(list);
  const parent = f.blocks[0]!, child = f.blocks[1]!, other = f.blocks[2]!;
  list.append(parent, other);
  const sublist = list.cloneNode() as HTMLElement;
  sublist.dataset.nodeId = "20261224000000-0000007";
  parent.append(sublist);
  sublist.append(child);
  for (const node of f.blocks) node.dataset.type = "NodeListItem";
  const mark = { root: f.protyle.block.rootID, notebook: f.protyle.notebookId, ids: [parent.dataset.nodeId!], item: true };
  vi.mocked(capture).mockResolvedValueOnce(mark as Mark);
  await f.click();
  expect(f.menu(1, 2).map(x => x.label)).toContain("追加到移动源");
  vi.mocked(revise).mockResolvedValueOnce({ ...mark, ids: [child.dataset.nodeId!] } as Mark);
  const add = f.menu(1, 1).findIndex(x => x.label === "追加到移动源");
  await f.click(add, 1, 1);
  expect(f.showSource).toHaveBeenLastCalledWith([child.dataset.nodeId]);
  expect(f.notify.mock.lastCall?.[0]).toContain("已替换重叠的列表标记");
  vi.mocked(capture).mockResolvedValueOnce({ ...mark, ids: [list.dataset.nodeId!], item: false, nested: true } as Mark);
  f.blocks[0] = list;
  await f.click(f.menu().findIndex(x => x.label === "改为标记此块"));
  expect(f.menu(1, 1).map(x => x.label)).toEqual(["追加到移动源", "取消标记", "改为标记此块"]);
});
