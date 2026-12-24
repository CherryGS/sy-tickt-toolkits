import type { Post } from "./engine";

export type Block = { id: string, type: string, content: string, children: Block[], avID?: string };
export type Note = { id: string, path: string, blocks: Block[] };
export type Reference = { root: string, block: string, target: string };

export function validID(value: unknown): string {
  if (typeof value !== "string" || !/^\d{14}-[a-z0-9]{7}$/.test(value)) throw new Error("Invalid fixture ID");
  return value;
}

export async function children(post: Post, id: string, depth = 0): Promise<Block[]> {
  // All fixtures are small. Follow only physical list children. Heading sections
  // already appear in the document's ordered children, including when folded.
  if (depth > 4) throw new Error("Unexpected list depth");
  const rows = await post("/api/block/getChildBlocks", { id });
  return Promise.all(rows.map(async (row: any) => ({
    id: validID(row.id), type: row.type, content: row.content,
    avID: row.type === "av" ? row.markdown?.match(/\sdata-av-id="([^"]+)"/)?.[1] : undefined,
    children: ["l", "i"].includes(row.type) ? await children(post, row.id, depth + 1) : [],
  })));
}

function match(actual: Block[], expected: Block[], root: string, roots: Map<string, string>): boolean {
  return actual.length === expected.length && actual.every((block, i) => {
    const want = expected[i]!;
    // SiYuan chooses the new list wrapper ID when moving an item beside a paragraph.
    if (roots.has(block.id) || block.type !== want.type ||
        (block.id !== want.id && !(want.type === "l" && want.id === ""))) return false;
    if (["p", "h"].includes(want.type) && block.content !== want.content) return false;
    if (want.type === "av" && (!want.avID || block.avID !== want.avID)) return false;
    roots.set(block.id, root);
    return match(block.children, want.children, root, roots);
  });
}

export async function saved(post: Post, notes: Note[], ref: Reference): Promise<boolean> {
  const roots = new Map<string, string>();
  for (const note of notes) {
    if (!match(await children(post, note.id), note.blocks, note.id, roots)) return false;
  }
  if (!roots.has(ref.target)) return false;

  // The reference index may lag an already saved document. Require both
  // the original referring block and its binding to the original target.
  const referring = await post("/api/block/getChildBlocks", { id: ref.root });
  if (referring?.length !== 1 || referring[0].id !== ref.block ||
    !referring[0].markdown?.includes(ref.target)) return false;
  const links = await post("/api/query/sql", {
    stmt: `select block_id, def_block_id from refs where root_id = '${ref.root}'`,
  });
  if (links?.length !== 1 || links[0].block_id !== ref.block || links[0].def_block_id !== ref.target) return false;
  const ids = notes.map(note => `'${note.id}'`).join(",");
  const rows = await post("/api/query/sql", {
    stmt: `select id, root_id from blocks where root_id in (${ids}) and type != 'd'`,
  });
  return rows?.length === roots.size &&
    rows.every((row: any) => roots.get(row.id) === row.root_id && roots.delete(row.id));
}
