import { drop, start } from "./drag";
import { checkLoaded, destination, evidence, identify, live, nonOverlapping, readDocument, sourceEditor, type Selection } from "./evidence";

export type Post = (path: string, body: Record<string, unknown>) => Promise<any>;
export type Context = { protyle: any, blocks: HTMLElement[] };
export type Mark = {
  ids: string[];
  folded: boolean;
  nested: boolean;
  item: boolean;
  root: string;
  notebook: string;
  signature: string;
  payload: ReturnType<typeof start>;
  editor: WeakRef<Context["protyle"]>;
};

async function bounded<T>(read: Promise<T>, ms = 5000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Block read timed out")), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function capture(ctx: Context, post: Post): Promise<Mark> {
  const selection = identify(ctx);
  const saved = await bounded(evidence(selection, post));
  return snapshot(ctx, selection, saved);
}

function snapshot(ctx: Context, selection: Selection, saved: Awaited<ReturnType<typeof evidence>>,
  menuBlocks = ctx.blocks): Mark {
  live(ctx, selection, saved);
  const payload = start(ctx, selection.ids, menuBlocks);
  live(ctx, selection, saved);
  const { folded, nested, signature, item } = saved;
  return { ...selection, folded, nested, item, signature, payload, editor: new WeakRef(ctx.protyle) };
}

type Revision = Mark | "source" | "invalid" | "incomplete" | "empty";

export async function revise(mark: Mark, ctx: Context, kind: "add" | "remove", post: Post): Promise<Revision> {
  let failure: Revision = "source";
  try {
    const saved = await bounded(evidence(mark, post));
    if (saved.signature !== mark.signature) return "source";
    const checkOld = () => {
      const original = mark.editor.deref();
      if (original && original !== ctx.protyle) checkLoaded(original, mark, saved);
      return checkLoaded(ctx.protyle, mark, saved);
    };
    const complete = checkOld();
    failure = "invalid";
    const candidate = identify(ctx);
    if (candidate.root !== mark.root || candidate.notebook !== mark.notebook) return "invalid";
    if (!complete) return "incomplete";
    const ids = kind === "add" ? nonOverlapping(mark.ids, ctx) : new Set(mark.ids);
    for (const id of candidate.ids) {
      if (kind === "remove") {
        if (!ids.delete(id)) return "invalid";
      } else ids.add(id);
    }
    if (!ids.size) return "empty";
    if (kind === "add" && ids.size === mark.ids.length && mark.ids.every(id => ids.has(id))) return mark;

    // Resolve in document order. evidence() checks this exact order and
    // rejects overlapping folded sections against the original snapshot.
    const editor: HTMLElement = ctx.protyle.wysiwyg.element;
    const blocks = Array.from(editor.querySelectorAll<HTMLElement>("[data-node-id]"))
      .filter(node => ids.has(node.dataset.nodeId!));
    if (blocks.length !== ids.size) return "invalid";
    const combined = { protyle: ctx.protyle, blocks };
    const selection = identify(combined);
    const next = await bounded(evidence(selection, post, saved.tree));
    failure = "source";
    if (!checkOld()) return "incomplete";
    failure = "invalid";
    const current = identify(ctx);
    if (current.ids.join() !== candidate.ids.join() || current.root !== candidate.root ||
        current.notebook !== candidate.notebook) return "invalid";
    return snapshot(combined, selection, next, ctx.blocks);
  } catch {
    return failure;
  }
}

type Result = "moved" | "target" | "source" | "unavailable" | "uncertain";

export async function place(mark: Mark, ctx: Context, side: "before" | "after", post: Post,
  submit: () => boolean): Promise<Result> {
  let failure: Result = "source";
  try {
    const target = await (async () => {
      if (ctx.blocks.length !== 1) return;
      const selection = identify(ctx);
      const saved = await bounded(evidence(selection, post));
      return { selection, saved };
    })().catch(() => undefined);

    const source = await bounded(evidence(mark, post));
    if (source.signature !== mark.signature) return "source";
    const currentSource = () => {
      const editor = mark.editor.deref();
      const active = editor && sourceEditor(editor, mark, source);
      if (active || ctx.protyle?.block?.rootID !== mark.root) return active;
      // An editor opened again on the same document can already have unsaved
      // changes. Prefer it over the old snapshot if any source is loaded.
      const view = ctx.protyle.wysiwyg.element;
      if (mark.ids.some(key => view.querySelector(`[data-node-id="${key}"]`))) {
        return sourceEditor(ctx.protyle, mark, source);
      }
    };
    const active = currentSource();
    if (!target || (side !== "before" && side !== "after")) return "target";
    failure = "target";
    live(ctx, target.selection, target.saved);
    const matches = destination(source, target.saved, side);
    let submitted = false;
    drop(mark.payload, active, ctx, side, () => {
      failure = "source";
      if (currentSource() !== active) return false;
      failure = "target";
      live(ctx, target.selection, target.saved);
      failure = "uncertain";
      submitted = submit();
      if (!submitted) failure = "unavailable";
      return submitted;
    });
    if (!submitted) return failure;

    // Native drop is asynchronous. Only poll for evidence. Never repeat the drop.
    const deadline = Date.now() + 6000;
    for (let poll = 0; poll < 50 && Date.now() < deadline; poll++) {
      const tree = await bounded(readDocument(target.selection, post), deadline - Date.now());
      let placed = false;
      try {
        placed = matches(tree);
      } catch {
        // A transaction can be partially visible while the kernel saves it.
      }
      if (placed) {
        if (mark.root === target.selection.root) return "moved";
        const original = await bounded(readDocument({ ...mark, ids: [mark.root] }, post), deadline - Date.now());
        const moved = new Set(source.all);
        if (!Array.from(original.querySelectorAll<HTMLElement>("[data-node-id]")).some(node => moved.has(node.dataset.nodeId!))) {
          return "moved";
        }
      }
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    return "uncertain";
  } catch {
    return failure;
  }
}
