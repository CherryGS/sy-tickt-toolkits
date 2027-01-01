// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createPanel, type Heading } from "./index";

const data: Heading[] = [
  { id: "a", title: "笔记", level: 1, children: [
    { id: "b", title: "介绍", level: 2, children: [
      { id: "c", title: "<img src=x> Demo", level: 3, children: [] },
    ] },
    { id: "d", title: "参考", level: 2, children: [] },
  ] },
  { id: "e", title: "附录", level: 1, children: [] },
];

function open(depth = 6, folds = new Map<string, boolean>()) {
  const jump = vi.fn();
  const pin = vi.fn();
  const panel = createPanel({ depth, folds, jump, pin, retry: vi.fn(), close: vi.fn() });
  const root = panel.element;
  document.body.append(root);
  panel.update(data);
  const list = root.querySelector("ul")!;
  const input = root.querySelector("input[type=search]") as HTMLInputElement;
  const select = root.querySelector("select")!;
  function search(term: string) {
    input.value = term;
    input.dispatchEvent(new Event("input"));
  }
  function expand(level: string) {
    select.value = level;
    select.dispatchEvent(new Event("change"));
  }
  const button = (id: string) => list.querySelector<HTMLButtonElement>(`button[data-id="${id}"]`)!;
  const fold = (id: string) => button(id).previousElementSibling as HTMLButtonElement;
  const ids = () => [...list.querySelectorAll<HTMLButtonElement>("button[data-id]")].map(b => b.dataset.id);
  const active = () => list.querySelector<HTMLButtonElement>("[aria-current]")?.dataset.id;
  return { ...panel, jump, pin, folds, list, input, search, select, expand, button, fold, ids, active };
}

afterEach(() => document.body.replaceChildren());

it("keeps the editor focused, prints plain text and delegates only explicit actions", () => {
  const editor = document.createElement("textarea");
  document.body.append(editor);
  editor.focus();
  const panel = open();
  panel.current("b", true);
  expect(document.activeElement).toBe(editor);
  expect(panel.list.querySelector("img")).toBeNull();
  expect(panel.button("c").textContent).toBe("<img src=x> Demo");
  panel.button("c").click();
  panel.button("e").click();
  expect(panel.jump.mock.calls).toEqual([["c"], ["e"]]);
  const pin = panel.element.querySelector<HTMLButtonElement>("button[aria-pressed]")!;
  expect(pin.getAttribute("aria-label")).toBe("固定大纲");
  pin.click();
  panel.update(data);
  expect(pin.getAttribute("aria-pressed")).toBe("true");
  expect(pin.getAttribute("aria-label")).toBe("取消固定大纲");
  pin.click();
  expect(panel.pin.mock.calls).toEqual([[true], [false]]);
});

it("remembers manual folds by identity across openings and prunes only vanished IDs", () => {
  const panel = open(1);
  expect(panel.ids()).toEqual(["a", "e"]);
  panel.fold("a").focus();
  panel.fold("a").click();
  expect(document.activeElement).toBe(panel.fold("a"));
  expect(panel.ids()).toEqual(["a", "b", "d", "e"]);
  panel.fold("b").click();
  panel.fold("a").click();
  panel.element.remove();
  const next = open(1, panel.folds);
  next.fold("a").click();
  expect(next.ids()).toEqual(["a", "b", "c", "d", "e"]);
  next.update([{ ...data[0]!, title: "重命名", children: [] }]);
  expect([...next.folds]).toEqual([["a", false]]);
});

it("supports every heading level and expands all after manual changes", () => {
  const panel = open();
  const tree: Heading[] = [];
  let children = tree;
  const ids = ["1", "2", "3", "4", "5", "6"];
  for (const id of ids) {
    const heading = { id, title: id, level: Number(id), children: [] };
    children.push(heading);
    children = heading.children;
  }
  panel.update(tree);
  for (const id of ids) {
    panel.expand(id);
    expect(panel.ids()).toEqual(ids.slice(0, Number(id)));
  }
  panel.fold("2").click();
  panel.expand("all");
  expect(panel.ids()).toEqual(ids);
  expect(panel.select.getAttribute("aria-label")).toBe("展开层级");
});

it("reveals matching titles with their context and restores browsing folds and scroll", () => {
  const panel = open();
  panel.fold("a").click();
  panel.list.scrollTop = 25;
  panel.input.focus();
  panel.search("  DEMO  ");
  expect(panel.ids()).toEqual(["a", "b", "c"]);
  panel.expand("1");
  expect(panel.ids()).toEqual(["a"]);
  panel.fold("a").click();
  panel.list.scrollTop = 10;
  panel.update(data);
  expect(document.activeElement).toBe(panel.input);
  expect(panel.input.value).toBe("  DEMO  ");
  expect(panel.ids()).toEqual(["a", "b"]);
  expect(panel.list.scrollTop).toBe(10);
  expect([...panel.folds]).toEqual([["a", true]]);
  panel.search("缺失");
  expect(panel.ids()).toEqual([]);
  expect(panel.element.querySelector<HTMLElement>("[role=status]")?.hidden).toBe(false);
  panel.search("");
  expect(panel.ids()).toEqual(["a", "e"]);
  expect(panel.list.scrollTop).toBe(25);
});

it("preserves keyboard focus and list position when a long outline changes", () => {
  const panel = open();
  const headings = Array.from({ length: 300 }, (_, i) => ({
    id: String(i), title: "标题 " + i, level: 1, children: [],
  }));
  panel.update(headings);
  panel.button("210").focus();
  panel.list.scrollTop = 6100;
  panel.current("190", false);
  panel.update(headings.slice(1).map(item => item.id === "210" ? { ...item, title: "新标题" } : item));
  expect(panel.active()).toBe("190");
  expect(document.activeElement).toBe(panel.button("210"));
  expect(panel.button("210").textContent).toBe("新标题");
  expect(panel.list.scrollTop).toBe(6100);
});

it("keeps SiYuan's focused row aligned with the current title across folds and searches", () => {
  const panel = open();
  const selected = () => [...panel.list.querySelectorAll(".b3-list-item--focus")];
  expect(panel.list.matches(".b3-list.b3-list--background")).toBe(true);
  panel.current("c", true);
  expect(selected()).toEqual([panel.button("c").closest(".b3-list-item")]);
  panel.fold("b").click();
  expect(selected()).toEqual([panel.button("b").parentElement]);
  panel.current("e", false);
  expect(selected()).toEqual([panel.button("e").parentElement]);
  panel.search("正文");
  expect(selected()).toHaveLength(0);
  panel.search("");
  expect(selected()).toEqual([panel.button("e").parentElement]);
  panel.current("", false);
  expect(selected()).toHaveLength(0);
});

it("centers only on reveal, follows visible ancestors and clears an unknown section", () => {
  const panel = open(1);
  Object.defineProperty(panel.list, "clientHeight", { value: 100 });
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(30);
  try {
    panel.current("c", true);
    expect(panel.active()).toBe("c");
    expect(panel.list.scrollTop).toBe(265);
  } finally {
    vi.restoreAllMocks();
  }
  panel.list.scrollTop = 42;
  panel.fold("b").click();
  expect(panel.active()).toBe("b");
  panel.current("e", false);
  expect(panel.active()).toBe("e");
  panel.current("c", false);
  expect(panel.active()).toBe("b");
  panel.update(data);
  expect(panel.active()).toBe("b");
  expect(panel.list.scrollTop).toBe(42);
  panel.current("gone", false);
  expect(panel.active()).toBeUndefined();
  panel.current("a", false);
  panel.current("", false);
  expect(panel.active()).toBeUndefined();
});
it("uses English controls and leaves document headings unchanged", async () => {
  vi.resetModules();
  vi.stubGlobal("siyuan", { config: { lang: "en" } });
  try {
    const { createPanel } = await import("./panel");
    const panel = createPanel({ depth: 6, folds: new Map(), jump: vi.fn(), pin: vi.fn(), retry: vi.fn(), close: vi.fn() });
    panel.update(data);
    expect(panel.element.querySelector("input")!.placeholder).toBe("Search headings");
    expect(panel.element.querySelector("[aria-pressed]")!.getAttribute("title")).toBe("Pin outline");
    expect(panel.element.querySelector("header button:last-child")!.getAttribute("title")).toBe("Close outline");
    expect(panel.element.querySelector("ul")!.textContent).toContain("笔记");
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

it("searches aliases, keeps heading identity, restores folds and isolates bookmark failures", () => {
  const panel = open();
  const tree: Heading[] = [{ id: "a", title: "说明", level: 1,
    bookmark: { title: "例子", named: true, tooltip: "例子\n说明" },
    children: [{ id: "b", title: "<img>", level: 0, children: [],
      bookmark: { title: "<img>", named: false, tooltip: "<img> full" } }] }];
  panel.update(tree, "ready");
  const toggle = panel.element.querySelector<HTMLButtonElement>("[data-bookmarks]")!;
  expect(panel.button("a").textContent).toBe("例子 · 说明");
  expect(panel.button("b").title).toBe("<img> full");
  expect(panel.list.querySelector("img")).toBeNull();
  panel.fold("a").click();
  panel.search("<img>");
  expect(panel.ids()).toEqual(["a", "b"]);
  panel.search("例子");
  expect(panel.ids()).toEqual(["a"]);
  panel.search("");
  toggle.click();
  expect(panel.ids()).toEqual(["a", "b"]);
  expect(panel.button("a").textContent).toBe("例子");
  panel.search("<img>");
  expect(panel.ids()).toEqual(["b"]);
  panel.search("");
  toggle.click();
  expect(panel.ids()).toEqual(["a"]);
  panel.update(data, "error");
  expect(toggle.hidden).toBe(true);
  expect(panel.input.placeholder).toBe("搜索标题");
  expect(panel.button("a").textContent).toBe("笔记");
  expect(panel.element.querySelector("p")?.textContent).toContain("书签读取失败");
});
