export interface Tag {
  label: string;
  name: string;
  count: number;
  depth: number;
  children: Tag[] | null;
}

const formalLabel = /^([A-Y](?:(?:[0-9A-Z]{3}\.)*[0-9A-Z]{1,3})?) - \S.*$/;

interface CodedTag {
  code: string;
  label: string;
  item: Tag & { children: Tag[] };
}

export function classify(data: Tag[], decode: (label: string) => string) {
  const coded: CodedTag[] = [];
  const rows = data.map(item => {
    if (item.children?.length) return { item };
    const label = decode(item.label);
    const code = !label.includes("/") && formalLabel.exec(label)?.[1];
    if (!code) return { item };
    const entry: CodedTag = { code: code.replaceAll(".", ""), label, item: { ...item, children: [] } };
    coded.push(entry);
    return entry;
  });

  // ASCII order puts every subtree immediately after its prefix. Only
  // unambiguous codes can become ancestors, even when levels are missing.
  coded.sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  const path: CodedTag[] = [];
  const parents = new Set<string>();
  const codedRoots: Tag[] = [];
  for (const [i, entry] of coded.entries()) {
    const { code, item } = entry;
    while (path.length && !code.startsWith(path.at(-1)!.code)) path.pop();
    const parent = path.at(-1);
    if (parent) {
      parent.item.children.push(item);
      parents.add(parent.label);
    } else {
      codedRoots.push(item);
    }
    item.depth = path.length;
    if (coded[i - 1]?.code !== code && coded[i + 1]?.code !== code) path.push(entry);
  }

  // Refill only the formal root positions so native branches stay in place.
  const roots: Tag[] = [];
  let next = 0;
  for (const row of rows) {
    if (!("code" in row)) roots.push(row.item);
    else if (row.item.depth === 0) roots.push(codedRoots[next++]!);
  }
  return { roots, parents };
}
