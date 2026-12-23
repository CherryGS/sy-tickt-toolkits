// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { capture, place, type Post } from "./engine";

const ids = Array.from({ length: 14 }, (_, i) => "20261221000000-" + String(i).padStart(7, "0"));
const notebook = ids[0]!;
const root = ids[1]!;
const other = ids[2]!;
const block = (n: number, type: string, body: string, attrs = "") =>
  `<div data-node-id="${ids[n]}" data-type="${type}" ${attrs}>${body}</div>`;
const paragraph = (n: number, text = String(n)) => block(n, "NodeParagraph", `<div contenteditable="true">${text}</div>`);
const heading = (n: number) => block(n, "NodeHeading", "Heading", 'fold="1" data-subtype="h2"');
const item = (n: number, body: string) => block(n, "NodeListItem", body, 'data-subtype="u"');
const list = (n: number, body: string) => block(n, "NodeList", body, 'data-subtype="u"');
const a = paragraph(3), b = paragraph(4), c = paragraph(5), d = paragraph(6), e = paragraph(7);

class Transfer {
  values = new Map<string, string>();
  get types() { return Array.from(this.values.keys()); }
  setData(key: string, value: string) { this.values.set(key.toLowerCase(), value); }
  getData(key: string) { return this.values.get(key.toLowerCase()) || ""; }
}
class Drag extends MouseEvent {
  dataTransfer: Transfer;
  constructor(type: string, init: MouseEventInit & { dataTransfer: Transfer }) {
    super(type, init);
    this.dataTransfer = init.dataTransfer;
  }
}

beforeEach(() => {
  vi.stubGlobal("siyuan", { config: { system: { workspaceDir: "C:/Test" } } });
  vi.stubGlobal("DragEvent", Drag);
  vi.stubGlobal("DataTransfer", Transfer);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function fixture(source = a + b + c + d, target = e) {
  const docs: Record<string, string> = { [root]: source, [other]: target };
  const sections: Record<string, string[]> = {};
  const post: Post = async (path, { id }) => {
    if (path.endsWith("getBlockInfo")) return {
      rootID: Object.keys(docs).find(key => id === key || docs[key]!.includes(String(id))), box: notebook,
    };
    if (path.endsWith("getBlockDOM")) return { id, dom: docs[String(id)] };
    if (path.endsWith("getHeadingChildrenIDs")) return sections[String(id)];
    throw new Error("Unexpected request " + path);
  };
  const state = {
    edge: "dragover__top", overs: 0, ends: 0,
    transfer: (data: { ids: string[], rootID: string, html: string }) => data,
    onDrop: vi.fn((_source: HTMLElement | undefined, _payload: string) => {}),
  };
  function editor(rootID: string) {
    const element = document.createElement("div");
    const gutter = document.createElement("div");
    document.body.append(element, gutter);
    element.innerHTML = docs[rootID]!;
    const protyle = {
      block: { rootID }, notebookId: notebook, wysiwyg: { element }, gutter: { element: gutter },
      lute: { BlockDOM2Md(html: string) { return html.replace(/ class="[^"]*"/g, ""); } },
    };
    gutter.addEventListener("dragstart", event => {
      const button = (event.target as HTMLElement).parentElement!;
      const selected = Array.from(element.querySelectorAll<HTMLElement>(".protyle-wysiwyg--select"));
      const data = state.transfer({ ids: selected.map(node => node.dataset.nodeId!), html: element.innerHTML, rootID });
      event.dataTransfer!.setData("application/siyuan-block", "application/siyuan-block");
      event.dataTransfer!.setData(`application/siyuan-gutter${button.dataset.type}\u200bnull\u200b${data.ids}\u200bC:/Test`,
        JSON.stringify({ ...data, version: 1, notebookID: notebook }));
      window.siyuan.dragElement = element;
    });
    gutter.addEventListener("dragend", () => state.ends++);
    element.addEventListener("dragover", event => {
      if (++state.overs % 2 === 0 && state.edge) (event.target as HTMLElement).classList.add(state.edge);
    });
    element.addEventListener("drop", event => {
      const key = event.dataTransfer!.types.find(value => value.includes("gutter"))!;
      state.onDrop(window.siyuan.dragElement, event.dataTransfer!.getData(key));
    });
    element.addEventListener("dragend", () => {
      state.ends++;
      for (const node of element.querySelectorAll('[class*="dragover__"]')) node.className = "";
    });
    function ctx(...indexes: number[]) {
      const blocks = indexes.map(index => {
        const node = element.querySelector<HTMLElement>(`[data-node-id="${ids[index]}"]`)!;
        node.getBoundingClientRect = () => new DOMRect(50, 100, 500, 40);
        if (indexes.length > 1) node.classList.add("protyle-wysiwyg--select");
        return node;
      });
      return { protyle, blocks };
    }
    return { element, ctx, gutter };
  }
  const src = editor(root), dst = editor(other);
  const submit = vi.fn(() => true);
  return { src, dst, post, state, docs, sections, submit };
}

it("uses the live source and waits for saved adjacency in explicit order", async () => {
  const { src, state, post, docs, submit } = fixture();
  const mark = await capture(src.ctx(3, 5), post);
  expect(mark.ids).toEqual([ids[3], ids[5]]);
  expect(state.ends).toBe(1);
  expect(src.gutter.childElementCount).toBe(0);
  expect(window.siyuan.dragElement).toBeUndefined();
  state.edge = "dragover__bottom";
  state.onDrop.mockImplementation(() => { setTimeout(() => { docs[root] = b + d + a + c; }, 5); });
  expect(await place(mark, src.ctx(6), "after", post, submit)).toBe("moved");
  expect(submit).toHaveBeenCalledTimes(1);
  expect(state.onDrop).toHaveBeenCalledExactlyOnceWith(src.element, expect.any(String));
  expect(state.ends).toBe(2);
  expect(window.siyuan.dragElement).toBeUndefined();
});

it("ignores editor-only incoming-reference counts without changing the live block", async () => {
  const { src, post } = fixture(list(8, item(3, b)) + d);
  const ctx = src.ctx(3);
  const itemBlock = ctx.blocks[0]!;
  const child = src.ctx(4).blocks[0]!;
  itemBlock.setAttribute("refcount", "2");
  child.setAttribute("refcount", "1");
  expect((await capture(ctx, post)).ids).toEqual([ids[3]]);
  expect(itemBlock.getAttribute("refcount")).toBe("2");
  expect(child.getAttribute("refcount")).toBe("1");
  child.setAttribute("custom-owner", "edited");
  await expect(capture(ctx, post)).rejects.toThrow();
});

it("uses the checked native transfer after closing the tab", async () => {
  const { src, dst, state, post, docs, submit } = fixture();
  const mark = await capture(src.ctx(3, 5), post);
  src.element.remove();
  state.onDrop.mockImplementation(() => { docs[root] = b + d; docs[other] = a + c + e; });
  expect(await place(mark, dst.ctx(7), "before", post, submit)).toBe("moved");
  expect(state.onDrop).toHaveBeenCalledExactlyOnceWith(undefined, expect.stringContaining(a.slice(0, 4)));
});

it.each(["partial", "reversed", "root", "html"])("refuses a %s transfer and ends the gesture", async kind => {
  const { src, state, post } = fixture();
  state.transfer = data => {
    if (kind === "partial") data.ids.pop();
    if (kind === "reversed") data.ids.reverse();
    if (kind === "root") data.rootID = other;
    if (kind === "html") data.html = "stale";
    return data;
  };
  await expect(capture(src.ctx(3, 5), post)).rejects.toThrow();
  expect(state.ends).toBe(1);
  expect(window.siyuan.dragElement).toBeUndefined();
});

it("refuses unsupported, ambiguous or stale selections before starting a gesture", async () => {
  const { src, state, post } = fixture(a + b + block(5, "NodeAttributeView", "row"));
  await expect(capture(src.ctx(5), post)).rejects.toThrow();
  await expect(capture(src.ctx(4, 3), post)).rejects.toThrow();
  await expect(capture(src.ctx(3, 3), post)).rejects.toThrow();
  src.element.innerHTML = paragraph(3, "edited") + b;
  await expect(capture(src.ctx(3), post)).rejects.toThrow();
  expect(state.ends).toBe(0);
});

it.each(["edit", "neighbor", "reorder", "live", "deleted"])("invalidates the entire mark on a source %s", async kind => {
  const { src, dst, post, docs, submit } = fixture();
  const mark = await capture(src.ctx(3, 5), post);
  if (kind === "edit") docs[root] = a + b + paragraph(5, "edited") + d;
  if (kind === "neighbor") docs[root] = a + paragraph(8) + b + c + d;
  if (kind === "reorder") docs[root] = c + b + a + d;
  if (kind === "live") src.ctx(5).blocks[0]!.textContent = "edited";
  if (kind === "deleted") docs[root] = a + b + d;
  expect(await place(mark, dst.ctx(7), "before", post, submit)).toBe("source");
  expect(submit).not.toHaveBeenCalled();
});

it("protects the hidden section and its descendants even when the heading alone is loaded", async () => {
  const { src, dst, post, docs, sections, submit } = fixture(heading(3) + b + c + heading(6));
  sections[ids[3]!] = [ids[4]!, ids[5]!];
  src.element.innerHTML = heading(3) + heading(6);
  const mark = await capture(src.ctx(3), post);
  expect(mark.folded).toBe(true);
  src.element.remove();
  dst.element.innerHTML = b;
  dst.ctx(4).protyle.block.rootID = root;
  expect(await place(mark, dst.ctx(4), "after", post, submit)).toBe("target");
  docs[root] = heading(3) + b + paragraph(5, "hidden edit") + heading(6);
  expect(await place(mark, dst.ctx(4), "after", post, submit)).toBe("source");
  expect(submit).not.toHaveBeenCalled();
});

it("ignores attribute order changes while still detecting actual section edits", async () => {
  const { src, post, docs, sections, submit } = fixture(heading(3) + b + heading(5));
  sections[ids[3]!] = [ids[4]!];
  sections[ids[5]!] = [];
  const mark = await capture(src.ctx(3), post);
  docs[root] = docs[root]!.replace('fold="1" data-subtype="h2"', 'data-subtype="h2" fold="1"');
  expect(await place(mark, src.ctx(3), "before", post, submit)).toBe("target");
  docs[root] = docs[root]!.replace('fold="1"', 'fold="0"');
  expect(await place(mark, src.ctx(3), "before", post, submit)).toBe("source");
  expect(submit).not.toHaveBeenCalled();
});

it("refuses incomplete section evidence even when the live heading is unchanged", async () => {
  const { src, post, sections } = fixture(heading(3) + b + c + heading(6));
  sections[ids[3]!] = [ids[4]!];
  src.element.innerHTML = heading(3) + heading(6);
  await expect(capture(src.ctx(3), post)).rejects.toThrow();
});

it("checks unsaved edits in a reopened source before using the old snapshot", async () => {
  const { src, dst, post, submit } = fixture();
  const mark = await capture(src.ctx(3), post);
  src.element.remove();
  dst.element.innerHTML = paragraph(3, "dirty") + b + c + d;
  const ctx = dst.ctx(6);
  ctx.protyle.block.rootID = root;
  expect(await place(mark, ctx, "before", post, submit)).toBe("source");
  expect(submit).not.toHaveBeenCalled();
});

it("checks after a folded target against its last member", async () => {
  const { src, dst, state, post, docs, sections, submit } = fixture(a + b, heading(7) + c + d);
  sections[ids[7]!] = [ids[5]!, ids[6]!];
  dst.element.innerHTML = heading(7);
  const mark = await capture(src.ctx(3), post);
  state.edge = "dragover__bottom";
  state.onDrop.mockImplementation(() => { docs[root] = b; docs[other] = heading(7) + c + d + a; });
  expect(await place(mark, dst.ctx(7), "after", post, submit)).toBe("moved");
});

it("checks nested identities while permitting the native list wrapper", async () => {
  const nested = item(3, b + list(8, item(9, c)));
  const { src, dst, state, post, docs, submit } = fixture(list(10, nested) + d);
  const mark = await capture(src.ctx(3), post);
  expect(mark.nested).toBe(true);
  expect(await place(mark, src.ctx(9), "before", post, submit)).toBe("target");
  state.onDrop.mockImplementation(() => { docs[root] = d; docs[other] = list(11, nested) + e; });
  expect(await place(mark, dst.ctx(7), "before", post, submit)).toBe("moved");
  expect(submit).toHaveBeenCalledTimes(1);
});

it("refuses to replace an adjacent list's only item with an equivalent list", async () => {
  const { src, post, submit } = fixture(list(8, item(3, b)) + d);
  const mark = await capture(src.ctx(3), post);
  expect(await place(mark, src.ctx(6), "before", post, submit)).toBe("target");
  expect(submit).not.toHaveBeenCalled();
});

it("does not accept flattened descendants even when every ID survives in order", async () => {
  vi.useFakeTimers();
  const nested = item(3, b + list(8, item(9, c)));
  const { src, dst, post, state, docs, submit } = fixture(list(10, nested) + d);
  const mark = await capture(src.ctx(3), post);
  state.onDrop.mockImplementation(() => {
    docs[root] = d;
    docs[other] = list(11, item(3, b + list(8, item(9, "")) + c)) + e;
  });
  const result = place(mark, dst.ctx(7), "before", post, submit);
  await vi.runAllTimersAsync();
  expect(await result).toBe("uncertain");
});

it("retains an unchanged mark for self, no-op, ambiguous and non-sibling destinations", async () => {
  const { src, dst, state, post, submit } = fixture();
  const mark = await capture(src.ctx(3), post);
  expect(await place(mark, src.ctx(3), "before", post, submit)).toBe("target");
  expect(await place(mark, src.ctx(4), "before", post, submit)).toBe("target");
  expect(await place(mark, src.ctx(5, 6), "after", post, submit)).toBe("target");
  for (state.edge of ["", "dragover__bottom", "dragover__top--child", "dragover__right"]) {
    expect(await place(mark, dst.ctx(7), "before", post, submit)).toBe("target");
  }
  expect(state.ends).toBe(5);
  expect(submit).not.toHaveBeenCalled();
});

it("honors a synchronous last-moment veto and clears native state", async () => {
  const { src, dst, state, post, submit } = fixture();
  const mark = await capture(src.ctx(3), post);
  submit.mockReturnValue(false);
  expect(await place(mark, dst.ctx(7), "before", post, submit)).toBe("unavailable");
  expect(submit).toHaveBeenCalledTimes(1);
  expect(state.onDrop).not.toHaveBeenCalled();
  expect(state.ends).toBe(2);
  expect(window.siyuan.dragElement).toBeUndefined();
});

it("bounds reads before submission", async () => {
  vi.useFakeTimers();
  const { src } = fixture();
  const result = expect(capture(src.ctx(3), () => new Promise(() => {}))).rejects.toThrow(/timed out/);
  await vi.runAllTimersAsync();
  await result;
});

it.each(["missing", "copied", "partial", "error"])("reports %s saved evidence as uncertain without replay", async kind => {
  vi.useFakeTimers();
  const { src, dst, docs, state, post, submit } = fixture();
  const mark = await capture(src.ctx(3, 5), post);
  state.onDrop.mockImplementation(() => {
    if (kind === "copied") docs[other] = a + c + e;
    if (kind === "partial") { docs[root] = b + d; docs[other] = a + e; }
  });
  const result = place(mark, dst.ctx(7), "before", async (path, body) => {
    if (kind === "error" && submit.mock.calls.length) throw new Error("Read failed");
    return post(path, body);
  }, submit);
  await vi.runAllTimersAsync();
  expect(await result).toBe("uncertain");
  expect(submit).toHaveBeenCalledTimes(1);
  expect(state.onDrop).toHaveBeenCalledTimes(1);
});
