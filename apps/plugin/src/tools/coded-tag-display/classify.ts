export interface Tag {
  label: string;
  name: string;
  count: number;
  depth: number;
  children: Tag[] | null;
}

function ancestor(code: string) {
  const dot = code.lastIndexOf(".");
  return code.slice(0, dot < 0 ? -1 : dot);
}

export function classify(data: Tag[], decode: (label: string) => string) {
  const unique = new Map<string, Tag | null>();
  const entries = data.map(item => {
    const label = decode(item.label);
    const code = !item.children?.length && !label.includes("/")
      ? /^([A-Z](?:[0-9]{0,2}|[0-9]{3}(?:\.[0-9]+)*)) - \S/.exec(label)?.[1]
      : undefined;
    if (!code) return { item };
    const copy = { ...item, children: [] };
    unique.set(code, unique.has(code) ? null : copy);
    return { item: copy, code };
  });

  const roots: Tag[] = [];
  const queue: Tag[] = [];
  for (const { item, code } of entries) {
    let parent: Tag | null | undefined;
    for (let key = code && ancestor(code); key && !parent; key = ancestor(key)) {
      parent = unique.get(key);
    }
    if (parent?.children) {
      parent.children.push(item);
    } else {
      roots.push(item);
      if (code) queue.push(item);
    }
  }

  // A child can precede every ancestor in the chosen host sort.
  const parents = new Set<string>();
  for (const parent of queue) {
    if (!parent.children?.length) continue;
    parents.add(decode(parent.label));
    for (const child of parent.children) {
      child.depth = parent.depth + 1;
      queue.push(child);
    }
  }
  return { roots, parents };
}
