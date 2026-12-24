import { capture, place, revise, type Context, type Mark, type Post } from "./engine";
import { children, saved, validID, type Block, type Note } from "./suite-evidence";

const limit = 10_000;

function requireEvidence(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

async function bounded<T>(label: string, operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(label)), limit);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function wait(label: string, ready: () => unknown) {
  const deadline = performance.now() + limit;
  while (performance.now() < deadline) {
    if (await ready() && performance.now() < deadline) return;
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error(label);
}

function element(editor: any, block: Block): HTMLElement | null {
  return editor?.wysiwyg?.element?.querySelector(`[data-node-id="${block.id}"]`);
}

function context(protyle: any, selection: Block[]): Context {
  const blocks = selection.map(block => {
    const node = element(protyle, block);
    requireEvidence(node?.isConnected, "Missing fixture block");
    return node;
  });
  blocks[0]!.scrollIntoView({ block: "center", behavior: "instant" });
  return { protyle, blocks };
}

const selected = "protyle-wysiwyg--select";

async function revision(mark: Mark, ctx: Context, kind: "add" | "remove", post: Post) {
  const editor: HTMLElement = ctx.protyle.wysiwyg.element;
  const candidates = ctx.blocks.length > 1 ? ctx.blocks : [];
  candidates.forEach(node => node.classList.add(selected));
  try {
    const result = await revise(mark, ctx, kind, post);
    const restored = Array.from(editor.querySelectorAll("." + selected));
    requireEvidence(restored.length === candidates.length && restored.every((node, i) => node === candidates[i]),
      "Revision changed the native selection");
    return result;
  } finally {
    candidates.forEach(node => node.classList.remove(selected));
  }
}

async function undo(editor: any, notes: Note[]) {
  const operation = bounded("Native undo timed out", editor.undo.undo(editor));
  if (notes.length === 1) return operation;

  // Only accept SiYuan's cross-document undo for these two generated notes.
  const confirm = wait("Missing cross-document undo prompt", () => {
    const prompt = document.querySelector('[data-undo-confirmation="true"]');
    if (!prompt) return false;
    const names = prompt.querySelector("div")?.innerText.split("\n").map(line => line.trim());
    requireEvidence(names?.length === notes.length && notes.every(note => names.includes("• " + note.path)),
      "Unexpected documents in undo prompt");
    const button = prompt.closest('[role="dialog"]')?.querySelector<HTMLButtonElement>("#confirmDialogConfirmBtn");
    requireEvidence(button, "Missing undo button");
    button.click();
    return true;
  });
  await Promise.all([operation, confirm]);
}

type Trial = {
  before: Note[];
  after: Block[][];
  selection: Block[];
  revisions?: { kind: "add" | "remove", candidates: Block[], expected: Block[] }[];
  anchor: Block;
  side: "before" | "after";
  reference: Block;
  invalid?: Block[];
  close?: boolean;
  folded?: boolean;
  edit?: Block;
};

function matchesSelection(mark: Mark, blocks: Block[]) {
  const nested = blocks.some(b => b.type === "l" || (b.type === "i" && b.children.length > 1));
  return mark.nested === nested && mark.ids.length === blocks.length && blocks.every((b, i) => mark.ids[i] === b.id);
}

function without(blocks: Block[], moving: Block[]): Block[] {
  return blocks.filter(b => !moving.includes(b)).map(b => ({ ...b, children: without(b.children, moving) }));
}

export type TrialName = "Single" | "Open" | "Closed" | "Edited" | "Incremental" | "Folded" | "Nested"
  | "Database" | "List" | "Sublist" | "Branches" | "Levels";

// Only the isolated desktop entry calls this after validating the private workspace.
export async function runSuite(sy: any, app: any, request: Post, progress?: (name: TrialName) => void): Promise<void> {
  const post: Post = (path, body) => bounded(path, request(path, body));
  const notebook = validID((await post("/api/notebook/createNotebook", { name: "Move verification" })).notebook?.id);
  // Mounting even an empty notebook queues a metadata rebuild. Probe the
  // same path index used for creation, so no write needs to be retried.
  await wait("Notebook metadata unavailable", async () => {
    try {
      const ids = await post("/api/filetree/getIDsByHPath", { notebook, path: "/Single" });
      requireEvidence(Array.isArray(ids) && !ids.length, "Unexpected fixture path");
      return true;
    } catch (error) {
      if (error instanceof Error && error.message.includes("document metadata is not ready")) return false;
      throw error;
    }
  });

  async function create(name: string, lines: string[]): Promise<Note> {
    const path = "/" + name;
    const id = validID(await post("/api/filetree/createDocWithMd", { notebook, path, markdown: lines.join("\n\n") }));
    const blocks = await children(post, id);
    requireEvidence(blocks.length === lines.length && lines.every((line, i) => {
      const block = blocks[i]!;
      if (line.startsWith("- ")) return block.type === "l";
      if (line.startsWith("((")) return block.type === "p";
      const heading = line.startsWith("## ");
      return block.type === (heading ? "h" : "p") && block.content === line.replace(/^## /, "");
    }), "Unexpected initial content in " + path);
    return { id, path, blocks };
  }

  const find = (note: Note) => sy.getAllEditor().find((item: any) => item.protyle?.block?.rootID === note.id)?.protyle;

  async function open(note: Note, selection: Block[]) {
    await bounded("Opening " + note.path, sy.openTab({ app, doc: { id: note.id }, removeCurrentTab: false }));
    await wait("Loading " + note.path, () => {
      const editor = find(note);
      return selection.every(block => element(editor, block)?.offsetWidth);
    });
    return find(note);
  }

  async function trial(t: Trial) {
    const source = t.before[0]!;
    const destination = t.before.at(-1)!;
    const label = source.path + " ";
    const after = t.before.map((note, i) => ({ ...note, blocks: t.after[i]! }));
    if (t.folded) await post("/api/block/foldBlock", { id: t.selection[0]!.id });
    const link = await create(source.path.slice(1) + " reference", [`((${t.reference.id} 'Reference'))`]);
    const ref = { root: link.id, block: link.blocks[0]!.id, target: t.reference.id };
    const verify = (stage: string, notes: Note[]) => wait(label + stage, () => saved(post, notes, ref));
    await verify("baseline", t.before);

    const editor = await open(source, t.selection);
    const ctx = context(editor, t.selection);
    if (t.folded) requireEvidence(ctx.blocks[0]!.getAttribute("fold") === "1" && !element(editor, t.reference)?.offsetWidth,
      label + "section not hidden");
    if (ctx.blocks.length > 1) ctx.blocks.forEach(node => node.classList.add(selected));
    let mark = await capture(ctx, post);
    ctx.blocks.forEach(node => node.classList.remove(selected));
    requireEvidence(mark.folded === !!t.folded && matchesSelection(mark, t.selection), label + "capture");
    for (const { kind, candidates, expected } of t.revisions ?? []) {
      const result = await revision(mark, context(editor, candidates), kind, post);
      requireEvidence(typeof result !== "string" && matchesSelection(result, expected), label + kind + " selection");
      mark = result;
    }

    async function attempt(target: any, block: Block, expected: "target" | "source" | "moved") {
      let submitted = 0;
      const ctx = context(target, [block]);
      // Opening a list item's native gutter menu selects the destination.
      const highlighted = block.type === "i" ? ctx.blocks[0] : undefined;
      highlighted?.classList.add(selected);
      const result = await place(mark, ctx, t.side, post,
        () => ++submitted === 1 && expected === "moved");
      highlighted?.classList.remove(selected);
      requireEvidence(submitted === Number(expected === "moved"), label + "unexpected submission count " + submitted);
      requireEvidence(result === expected, label + "expected " + expected + ", got " + result);
    }
    for (const invalid of t.invalid ?? []) await attempt(editor, invalid, "target");
    await verify("mark changed documents", t.before);

    const target = source === destination ? editor : await open(destination, [t.anchor]);
    if (t.close) {
      const tab = editor.model.parent;
      const root = editor.wysiwyg.element;
      await bounded(label + "closing tab", Promise.resolve(tab.parent.removeTab(tab.id, false, false)));
      await wait(label + "source still open", () => !root.isConnected && !find(source));
    } else {
      requireEvidence(find(source) === editor && editor.wysiwyg.element.isConnected, label + "source closed");
    }
    if (t.edit) {
      await post("/api/block/updateBlock", { id: t.edit.id, dataType: "markdown", data: "Changed" });
      await verify("edit missing", after);
      await attempt(target, t.anchor, "source");
      const reopened = await open(source, source.blocks);
      const candidate = context(reopened, [source.blocks[0]!]);
      requireEvidence(await revision(mark, candidate, "add", post) === "source", label + "stale revision");
      await verify("stale source moved", after);
      return;
    }
    await attempt(target, t.anchor, "moved");
    await verify("move", after);
    await undo(target, t.before);
    await verify("undo", t.before);
    await bounded(label + "native redo", target.undo.redo(target));
    await verify("redo", after);
  }

  progress?.("Single");
  const same = await create("Single", ["First", "Move", "Gap", "Anchor", "End"]);
  const s = same.blocks;
  await trial({
    before: [same], selection: [s[1]!], reference: s[1]!, anchor: s[3]!, side: "before",
    invalid: [s[1]!, s[2]!], after: [[s[0]!, s[2]!, s[1]!, s[3]!, s[4]!]],
  });

  for (const name of ["Open", "Closed", "Edited"] as const) {
    progress?.(name);
    const source = await create(name, ["First", "One", "Two", "Three", "End"]);
    const target = await create(name + " destination", ["Start", "Anchor", "Last"]);
    const a = source.blocks;
    const b = target.blocks;
    const openTabs = name === "Open";
    const second = a[openTabs ? 2 : 3]!;
    await trial({
      before: [source, target], selection: [a[1]!, second], reference: second,
      anchor: b[1]!, side: openTabs ? "after" : "before", close: !openTabs,
      ...(name === "Edited" ? {
        edit: second, after: [a.map(block => block === second ? { ...block, content: "Changed" } : block), b],
      } : {
        after: [
          [a[0]!, a[openTabs ? 3 : 2]!, a[4]!],
          openTabs ? [b[0]!, b[1]!, a[1]!, second, b[2]!] : [b[0]!, a[1]!, second, b[1]!, b[2]!],
        ],
      }),
    });
  }

  progress?.("Incremental");
  const incremental = await create("Incremental", ["Start", "One", "Stay", "Three", "End"]);
  const destination = await create("Incremental destination", ["Start", "Anchor", "Last"]);
  const a = incremental.blocks;
  const b = destination.blocks;
  await trial({
    before: [incremental, destination], selection: [a[3]!], reference: a[1]!, anchor: b[1]!, side: "before",
    revisions: [
      { kind: "add", candidates: [a[1]!], expected: [a[1]!, a[3]!] },
      { kind: "add", candidates: [a[2]!, a[3]!], expected: [a[1]!, a[2]!, a[3]!] },
      { kind: "remove", candidates: [a[2]!], expected: [a[1]!, a[3]!] },
    ],
    after: [[a[0]!, a[2]!, a[4]!], [b[0]!, a[1]!, a[3]!, b[1]!, b[2]!]],
  });

  progress?.("Folded");
  const section = await create("Folded", ["Intro", "## Section", "Hidden", "## Middle", "Anchor", "## End", "Tail"]);
  const h = section.blocks;
  await trial({
    before: [section], selection: [h[1]!], folded: true, reference: h[2]!, anchor: h[4]!, side: "after",
    after: [[h[0]!, h[3]!, h[4]!, h[1]!, h[2]!, h[5]!, h[6]!]],
  });

  progress?.("Nested");
  const listNote = await create("Nested", ["Intro", "- Parent\n  - Child\n- Stay", "End"]);
  const target = await create("List destination", ["Start", "Anchor", "Last"]);
  const list = listNote.blocks[1]!;
  const [item, stay] = list.children;
  const child = item?.children[1]?.children[0]?.children[0];
  requireEvidence(item?.type === "i" && stay?.type === "i" && list.children.length === 2 &&
    item.children[0]?.content === "Parent" && child?.content === "Child", "Missing nested item");
  await trial({
    before: [listNote, target], selection: [item], close: true,
    reference: child, invalid: [child], anchor: target.blocks[1]!, side: "after",
    after: [
      [listNote.blocks[0]!, { ...list, children: [stay] }, listNote.blocks[2]!],
      [target.blocks[0]!, target.blocks[1]!, { ...list, id: "", children: [item] }, target.blocks[2]!],
    ],
  });

  progress?.("Database");
  const source = await create("Database", ["Start", "End"]);
  const receiver = await create("Database destination", ["Start", "Anchor", "Last"]);
  const id = validID(window.Lute.NewNodeID());
  const avID = validID(window.Lute.NewNodeID());
  // Initialize the backing data before SiYuan tries to index the carrier.
  // Otherwise a missing-view error in the kernel log invalidates the run.
  const view = await post("/api/av/renderAttributeView", {
    id: avID, createIfNotExist: true, initialLayout: "table", ignoreRows: true,
  });
  requireEvidence(view?.id === avID && view.viewID, "Database initialization failed");
  const database: Block = { id, avID, type: "av", content: "", children: [] };
  await post("/api/block/insertBlock", {
    dataType: "dom", previousID: source.blocks[0]!.id,
    data: `<div data-node-id="${id}" data-av-id="${avID}" data-type="NodeAttributeView" class="av" data-av-type="table"></div>`,
  });
  await trial({
    before: [{ ...source, blocks: [source.blocks[0]!, database, source.blocks[1]!] }, receiver],
    selection: [database], reference: database, anchor: receiver.blocks[1]!, side: "before",
    after: [source.blocks, [receiver.blocks[0]!, database, ...receiver.blocks.slice(1)]],
  });

  for (const name of ["List", "Sublist"] as const) {
    progress?.(name);
    const note = await create(name, ["Start", "- Parent\n  - One\n  - Two\n- Stay", "Gap", "- X\n- Y", "Anchor", "End"]);
    const [start, outer, gap, other, anchor, end] = note.blocks;
    const parent = outer!.children[0]!;
    const inner = parent.children[1];
    requireEvidence(inner?.type === "l" && inner.children.length === 2 && other!.children[0]?.type === "i",
      "Missing list containers");
    const moving = name === "List" ? outer! : inner;
    await trial({
      before: [note], selection: [moving], reference: inner.children[1]!,
      invalid: [other!.children[0]], anchor: anchor!, side: "after",
      after: [[start!, ...without([outer!], [moving]), gap!, other!, anchor!, moving, end!]],
    });
  }

  for (const name of ["Branches", "Levels"] as const) {
    progress?.(name);
    const note = await create(name, ["Start", "- A\n  - A1\n  - A2\n- B\n  - B1\n  - B2\n- C\n- D",
      "Gap", "- X\n- Y", "Anchor", "End"]);
    const [start, outer, gap, other, anchor, end] = note.blocks;
    const [first, second, top] = outer!.children;
    const branches = name === "Branches";
    const one = first?.children[1]?.children[0];
    const two = branches ? second?.children[1]?.children[0] : top;
    const [x, y] = other!.children;
    requireEvidence(first?.children[1]?.children.length === 2 && second?.children[1]?.children.length === 2 &&
      one?.children[0]?.content === "A1" && two?.children[0]?.content === (branches ? "B1" : "C") && x && y,
      "Missing fixture items");
    const placed = branches ? [{ ...other!, children: [x, one, two, y] }, anchor!] :
      [other!, anchor!, { ...outer!, id: "", children: [one, two] }];
    await trial({
      before: [note], selection: branches ? [one, two] : [two], reference: one, anchor: branches ? x : anchor!, side: "after",
      revisions: branches ? [] : [
        { kind: "add", candidates: [one], expected: [one, two] },
        { kind: "add", candidates: [first], expected: [first, two] },
        { kind: "add", candidates: [one], expected: [one, two] },
        { kind: "remove", candidates: [one], expected: [two] },
        { kind: "add", candidates: [one], expected: [one, two] },
      ],
      after: [[start!, ...without([outer!], [one, two]), gap!, ...placed, end!]],
    });
  }
}
