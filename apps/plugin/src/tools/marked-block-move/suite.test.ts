import { afterEach, expect, it, vi } from "vitest";
import { saved, type Block, type Note } from "./suite-evidence";
import { runSuite } from "./suite";
import { capture, place, type Mark } from "./engine";

vi.mock("./engine", () => ({ capture: vi.fn(), place: vi.fn() }));

const id = (n: number) => "20261221010101-" + String(n).padStart(7, "0");
const block = (n: number, type: string, content: string, children: Block[] = []) =>
  ({ id: id(n), type, content, children });

function evidence() {
  const anchor = block(1, "p", "Anchor");
  const child = block(2, "p", "Nested");
  const item = block(3, "i", "Nested", [child]);
  const list = block(4, "l", "Nested", [item]);
  const note: Note = { path: "/Target", id: id(5), blocks: [anchor, { ...list, id: "" }] };
  const ref = { root: id(6), block: id(7), target: child.id };
  const rows = [anchor, child, item, list].map(b => ({ id: b.id, root_id: note.id }));
  const links = [{ block_id: ref.block, def_block_id: ref.target }];
  const referring = { id: ref.block, markdown: `((${child.id} 'ref'))` };
  const tree: Record<string, unknown[]> = {
    [note.id]: [anchor, list], [list.id]: [item], [item.id]: [child], [ref.root]: [referring],
  };
  async function post(path: string, data: Record<string, unknown>) {
    if (path === "/api/block/getChildBlocks") return tree[String(data.id)];
    if (path === "/api/query/sql") return String(data.stmt).includes("from refs") ? links : rows;
    throw new Error(path);
  }
  return { check: () => saved(post, [note], ref), tree, note, rows, links, referring, item, child };
}

afterEach(() => vi.useRealTimers());

it("accepts a new containing list only around the original ordered subtree in the expected root", async () => {
  const f = evidence();
  expect(await f.check()).toBe(true);
  f.tree[f.note.id]!.reverse();
  expect(await f.check()).toBe(false);
  f.tree[f.note.id]!.reverse();
  f.tree[f.item.id] = [{ ...f.child, content: "Rewritten" }];
  expect(await f.check()).toBe(false);
  f.tree[f.item.id] = [{ ...f.child, id: id(8) }];
  expect(await f.check()).toBe(false);
  f.tree[f.item.id] = [f.child];
  f.rows[1]!.root_id = id(9);
  expect(await f.check()).toBe(false);
  f.rows[1] = f.rows[0]!;
  expect(await f.check()).toBe(false);
});

it("requires the saved database ID on the original block even if rendered content changes", async () => {
  const f = evidence();
  const database = { ...block(8, "av", ""), avID: id(9) };
  f.note.blocks.push(database);
  f.rows.push({ id: database.id, root_id: f.note.id });
  const row = { ...database, content: "Updated rows", markdown: `<div data-av-id="${database.avID}"></div>` };
  f.tree[f.note.id]!.push(row);
  expect(await f.check()).toBe(true);
  row.markdown = `<div data-av-id="${id(10)}"></div>`;
  expect(await f.check()).toBe(false);
  row.markdown = "";
  expect(await f.check()).toBe(false);
});

it("requires original list IDs and the exact order of sibling items", async () => {
  const f = evidence();
  const list = f.note.blocks[1]!;
  list.id = id(4);
  const paragraph = block(8, "p", "Second");
  const second = block(9, "i", "Second", [paragraph]);
  list.children = [f.item, second];
  f.tree[list.id] = [f.item, second];
  f.tree[second.id] = [paragraph];
  f.rows.push(...[second, paragraph].map(b => ({ id: b.id, root_id: f.note.id })));
  expect(await f.check()).toBe(true);
  f.tree[list.id]!.reverse();
  expect(await f.check()).toBe(false);
  f.tree[list.id]!.reverse();
  list.id = id(10);
  expect(await f.check()).toBe(false);
});

it("requires matching indexed and persisted references including the referring block ID", async () => {
  const f = evidence();
  f.referring.markdown = "";
  expect(await f.check()).toBe(false);
  const other = evidence();
  other.links[0]!.def_block_id = id(9);
  expect(await other.check()).toBe(false);
  other.links[0]!.def_block_id = other.child.id;
  other.links[0]!.block_id = id(8);
  expect(await other.check()).toBe(false);
  other.links.length = 0;
  expect(await other.check()).toBe(false);
});

function single(indexed: boolean) {
  const blocks = ["First", "Move", "Gap", "Anchor", "End"].map((text, i) => block(i + 3, "p", text));
  return async (path: string, body: Record<string, unknown>) => {
    switch (path) {
      case "/api/notebook/createNotebook": return { notebook: { id: id(0) } };
      case "/api/filetree/getIDsByHPath": return [];
      case "/api/filetree/createDocWithMd": return body.path === "/Single" ? id(1) : id(2);
      case "/api/block/getChildBlocks": return body.id === id(1)
        ? blocks
        : [{ ...block(8, "p", "Reference"), markdown: `((${id(4)} 'Reference'))` }];
      case "/api/query/sql": return String(body.stmt).includes("from refs")
        ? indexed ? [{ block_id: id(8), def_block_id: id(4) }] : []
        : blocks.map(b => ({ id: b.id, root_id: id(1) }));
      default: throw new Error(path);
    }
  };
}

it("waits for the mounted notebook's index without ever retrying document creation", async () => {
  vi.useFakeTimers();
  const post = vi.fn()
    .mockResolvedValueOnce({ notebook: { id: id(0) } })
    .mockRejectedValueOnce(new Error("document metadata is not ready"))
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("write failed"));
  const result = expect(runSuite({}, {}, post)).rejects.toThrow("write failed");
  await vi.runAllTimersAsync();
  await result;
  expect(post.mock.calls.map(call => call[0])).toEqual([
    "/api/notebook/createNotebook", "/api/filetree/getIDsByHPath",
    "/api/filetree/getIDsByHPath", "/api/filetree/createDocWithMd",
  ]);
});

it("does not reach the editor when initial reference indexing times out", async () => {
  vi.useFakeTimers();
  const sy = { openTab: vi.fn() };
  const result = expect(runSuite(sy, {}, single(false))).rejects.toThrow("baseline");
  await vi.runAllTimersAsync();
  await result;
  expect(sy.openTab).not.toHaveBeenCalled();
});

it("fails if the engine asks to submit twice even when the result claims success", async () => {
  const node = { isConnected: true, offsetWidth: 100, classList: { remove() {} }, scrollIntoView() {} };
  const element = { isConnected: true, querySelector: () => node };
  const protyle = { block: { rootID: id(1) }, wysiwyg: { element } };
  const sy = { openTab: async () => {}, getAllEditor: () => [{ protyle }] };
  vi.mocked(capture).mockResolvedValue({ ids: [id(4)], folded: false, nested: false } as Mark);
  vi.mocked(place).mockResolvedValueOnce("target").mockResolvedValueOnce("target")
    .mockImplementationOnce(async (_mark, _ctx, _side, _post, submit) => {
      expect(submit()).toBe(true);
      expect(submit()).toBe(false);
      return "moved";
    });
  await expect(runSuite(sy, {}, single(true))).rejects.toThrow("unexpected submission count 2");
});
