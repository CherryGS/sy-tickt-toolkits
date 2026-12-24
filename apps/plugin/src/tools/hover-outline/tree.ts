export type Heading = { id: string; title: string; level: number; children: Heading[] };

export function indexParents(headings: Heading[], parents: Map<string, string>, parent = "") {
  for (const heading of headings) {
    parents.set(heading.id, parent);
    indexParents(heading.children, parents, heading.id);
  }
}

export function filterHeadings(headings: Heading[], query: string): Heading[] {
  return headings.flatMap(heading => {
    const children = filterHeadings(heading.children, query);
    return children.length || heading.title.toLowerCase().includes(query) ? [{ ...heading, children }] : [];
  });
}

export function setDepth(headings: Heading[], depth: number, folds: Map<string, boolean>) {
  for (const heading of headings) {
    if (!heading.children.length) continue;
    folds.set(heading.id, depth < 6 && heading.level >= depth);
    setDepth(heading.children, depth, folds);
  }
}
