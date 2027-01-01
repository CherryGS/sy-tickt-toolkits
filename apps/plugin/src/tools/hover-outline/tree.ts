type Bookmark = { title: string; named: boolean; tooltip: string };
export type Heading = { id: string; title: string; level: number; children: Heading[]; bookmark?: Bookmark };

// The native tree owns levels. Walking physical order places a mark before
// the first heading or in the most recently entered section.
export function withBookmarks(tree: Heading[], order: string[], marks: Map<string, Bookmark>) {
  if (!marks.size) return tree;
  const headings = new Map<string, Heading>();
  function copy(rows: Heading[]): Heading[] {
    return rows.map(row => {
      const result: Heading = { ...row, children: [] };
      headings.set(row.id, result);
      result.children = copy(row.children);
      return result;
    });
  }
  const result = copy(tree);
  const expected = headings.keys();
  let section = result;
  for (const id of order) {
    const heading = headings.get(id);
    const bookmark = marks.get(id);
    if (heading) {
      if (expected.next().value !== id) throw Error("Heading order changed");
      if (bookmark) heading.bookmark = bookmark;
      section = heading.children;
    } else if (bookmark) {
      section.push({ id, title: bookmark.title, level: 0, children: [], bookmark });
    }
  }
  if (!expected.next().done) throw Error("Missing heading");
  const ranks = new Map(order.map((id, i) => [id, i]));
  const sort = (items: Heading[]) => items.sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
  for (const h of headings.values()) sort(h.children);
  return sort(result);
}

export function bookmarksOnly(rows: Heading[]): Heading[] {
  return rows.flatMap(row => [
    ...(row.bookmark ? [{ ...row, level: 0, title: row.bookmark.title, children: [] }] : []),
    ...bookmarksOnly(row.children),
  ]);
}

export function indexParents(headings: Heading[], parents: Map<string, string>, parent = "") {
  for (const heading of headings) {
    parents.set(heading.id, parent);
    indexParents(heading.children, parents, heading.id);
  }
}

export function filterHeadings(headings: Heading[], query: string): Heading[] {
  return headings.flatMap(heading => {
    const children = filterHeadings(heading.children, query);
    return children.length || heading.bookmark?.title.toLowerCase().includes(query) || heading.title.toLowerCase().includes(query) ? [{ ...heading, children }] : [];
  });
}

export function setDepth(headings: Heading[], depth: number, folds: Map<string, boolean>) {
  for (const heading of headings) {
    if (!heading.children.length) continue;
    folds.set(heading.id, depth < 6 && heading.level >= depth);
    setDepth(heading.children, depth, folds);
  }
}
