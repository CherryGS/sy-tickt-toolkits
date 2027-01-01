import type * as SiYuan from "siyuan";
import { attribute, decode, label, original, plain } from "../../tools/page-bookmarks";

export const validId = /^\d{14}-[a-z0-9]{7}$/;
type Post = typeof SiYuan.fetchSyncPost;

export async function current(post: Post, root: string, id: string, signal: AbortSignal) {
  const [info, attrs] = await Promise.all([
    post("/api/block/getBlockInfo", { id }, undefined, false, signal),
    post("/api/attr/getBlockAttrs", { id }, undefined, false, signal),
  ]);
  signal.throwIfAborted();
  if (info.code !== 0 || info.data.rootID !== root || attrs.code !== 0) throw Error("Stale block");
  return attrs.data[attribute] || null;
}

// The SQL index is a candidate list. Look up names and text in the live tree,
// including newly marked blocks that have not reached the index yet.
async function candidates(post: Post, root: string, body: HTMLElement, signal: AbortSignal) {
  const ids = new Set<string>();
  let cursor = "";
  for (;;) {
    const stmt = `select b.id from blocks b join attributes a on a.block_id=b.id
      where b.root_id='${root}' and b.id>'${cursor}' and a.name='${attribute}' order by b.id limit 512`;
    const rows = await post("/api/query/sql", { stmt }, undefined, false, signal);
    signal.throwIfAborted();
    if (rows.code !== 0) throw Error("Bookmark index unavailable");
    for (const row of rows.data ?? []) {
      if (typeof row?.id !== "string" || !validId.test(row.id) || row.id <= cursor) throw Error("Invalid index");
      ids.add(cursor = row.id);
    }
    if (!rows.truncated && (rows.data?.length ?? 0) < 512) break;
    if (!rows.data?.length) throw Error("Bookmark index truncated");
  }
  for (const block of body.querySelectorAll<HTMLElement>(`[data-node-id][${attribute}]`)) {
    if (original(block) && validId.test(block.dataset.nodeId!)) ids.add(block.dataset.nodeId!);
  }
  return [...ids];
}

type Child = { id: string; content?: string; markdown?: string; type: string };
export type Projection = { order: string[]; marks: Map<string, ReturnType<typeof label>> };

export async function project(post: Post, root: string, body: HTMLElement, headings: Set<string>, signal: AbortSignal) {
  if (!validId.test(root)) throw Error("Invalid document");
  const ids = await candidates(post, root, body, signal);
  const marks: Projection["marks"] = new Map();
  const order: string[] = [];
  if (!ids.length) return { order, marks };
  const attrs = await post("/api/attr/batchGetBlockAttrs", { ids }, undefined, false, signal);
  if (attrs.code !== 0) throw Error("Cannot verify marks");
  const names = new Map<string, string>();
  for (const id of ids) {
    const name = decode(attrs.data[id]?.[attribute]);
    if (name !== undefined) names.set(id, name);
  }
  if (!names.size) return { order, marks };

  // Fetch each relevant container once. Physical children include paragraphs
  // under folded headings, unlike the partial editor DOM. SQL sort is not unique.
  const children = new Map<string, Child[]>();
  const found = new Set<string>();
  async function load(id: string) {
    signal.throwIfAborted();
    const result = await post("/api/block/getChildBlocks", { id }, undefined, false, signal);
    if (result.code !== 0) throw Error("No block order");
    const blocks = (result.data ?? []).filter(block => block !== null);
    for (const block of blocks) found.add(block.id);
    children.set(id, blocks);
  }
  await load(root);
  let missing = [...names.keys(), ...headings].filter(id => !found.has(id));
  const containers = new Set<string>();
  while (missing.length) {
    signal.throwIfAborted();
    const tree = await post("/api/block/getBlockTreeInfos", { ids: missing }, undefined, false, signal);
    if (tree.code !== 0) throw Error("No container order");
    const next: string[] = [];
    for (const id of missing) {
      const node = tree.data?.[id];
      if (!node || node.parentType === "NodeDocument" || containers.has(node.parentID)) continue;
      containers.add(node.parentID);
      if (!found.has(node.parentID)) next.push(node.parentID);
    }
    missing = next;
  }
  const queue = [...containers];
  for (let i = 0; i < queue.length; i += 6) await Promise.all(queue.slice(i, i + 6).map(load));
  function visit(parent: string) {
    for (const block of children.get(parent) ?? []) {
      const { id } = block;
      const name = names.get(id);
      if (name !== undefined) marks.set(id, label(name, plain(block)));
      if (name !== undefined || headings.has(id)) order.push(id);
      if (children.has(id)) visit(id);
    }
  }
  visit(root);
  if (marks.size !== names.size) throw Error("Bookmark order changed");
  return { order, marks };
}
