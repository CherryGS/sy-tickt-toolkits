import { classify, PanelFolds, type Tag } from "../tools/coded-tag-display";

interface TagTree {
  rebuild(scroll?: number): void;
  options?: { element?: { scrollTop: number } };
  data: Tag[];
  byLabel: Map<string, { item: Tag }>;
  collapsed: Set<string>;
  filterCollapsed: Set<string>;
  filterValue: string;
  sort?: number;
  pending: boolean;
  disposed: boolean;
}

const manual = 6;
const activeSort = () => window.siyuan.config?.tag?.sort;

function compatible(tree: TagTree) {
  return typeof tree.rebuild === "function" && tree.rebuild.constructor.name !== "AsyncFunction" &&
    tree.byLabel instanceof Map && tree.collapsed instanceof Set &&
    tree.filterCollapsed instanceof Set && tree.collapsed !== tree.filterCollapsed &&
    typeof tree.filterValue === "string" && typeof tree.pending === "boolean" &&
    tree.disposed === false && Number.isInteger(tree.sort) &&
    typeof window.Lute?.UnEscapeHTMLStr === "function";
}

function complete(data: Tag[], depth = 0): boolean {
  return Array.isArray(data) && data.every(item =>
    typeof item?.label === "string" && typeof item.name === "string" &&
    item.depth === depth && Number.isFinite(item.count) &&
    (item.children === null || complete(item.children, depth + 1)));
}

function attach(tree: TagTree) {
  const folds = new PanelFolds();
  const original = tree.rebuild;
  const descriptor = Object.getOwnPropertyDescriptor(tree, "rebuild");
  let connected = true;
  let grouped = false;
  let mode = activeSort();

  // Native anchoring on the previous first row can hide its new parent
  // above the viewport. Keep the top edge fixed across hierarchy changes.
  function topEdge() {
    return tree.options?.element?.scrollTop === 0 ? 0 : undefined;
  }

  function rebuild(scroll?: number) {
    if (tree.disposed) return;
    if (!connected) return original.call(tree, scroll);
    const source = tree.data;
    const atTop = topEdge();
    const wasGrouped = grouped;
    grouped = false;
    folds.withdraw();
    try {
      mode = activeSort();
      if (complete(source) && typeof window.Lute?.UnEscapeHTMLStr === "function") {
        // Even manual loads can remove or rename a suspended parent.
        const { roots, parents } = classify(source, label => window.Lute.UnEscapeHTMLStr(label));
        folds.retain(parents);
        if (compatible(tree) && !tree.pending && tree.sort === mode && mode !== manual) {
          folds.present(tree, parents);
          tree.data = roots;
          original.call(tree, scroll ?? atTop);
          // The native index includes hidden descendants but omits paths
          // removed by filtering. Reuse that decision after every refresh.
          if (tree.filterValue) {
            folds.pruneFiltered(label => !!tree.byLabel.get(label)?.item.children?.length);
          }
          grouped = true;
          return;
        }
      }
    } catch {
      // A failed projection may have populated part of the native row index.
      // Rebuild it from the original source below.
    } finally {
      if (tree.data !== source) tree.data = source;
    }
    folds.suspend();
    original.call(tree, scroll ?? (wasGrouped ? atTop : undefined));
  }

  tree.rebuild = rebuild;
  return {
    tree,
    refreshMode() {
      if (tree.rebuild === rebuild && (mode !== activeSort() || (grouped && !compatible(tree)))) {
        rebuild();
      }
    },
    detach() {
      connected = false;
      folds.suspend();
      if (tree.rebuild === rebuild) {
        if (descriptor) Object.defineProperty(tree, "rebuild", descriptor);
        else Reflect.deleteProperty(tree, "rebuild");
      }
      if (grouped && !tree.disposed && typeof tree.rebuild === "function") tree.rebuild(topEdge());
    },
  };
}

export function connectCodedTags(getModel: (type: "tag") => unknown) {
  let current: ReturnType<typeof attach> | undefined;
  function detach() {
    const previous = current;
    current = undefined;
    previous?.detach();
  }
  function discover() {
    try {
      const model = getModel("tag") as { tree?: TagTree } | undefined;
      const tree = model?.tree;
      if (current && (current.tree !== tree || tree?.disposed)) detach();
      if (current) {
        current.refreshMode();
      } else if (tree && compatible(tree) && !tree.pending && complete(tree.data)) {
        current = attach(tree);
        // An unsolicited rebuild cancels a native manual drag.
        if (tree.sort === activeSort() && tree.sort !== manual) tree.rebuild();
      }
    } catch {
      detach();
    }
  }
  // Dock creation, replacement and sort changes have no common event
  // across desktop and mobile. Never initiate loads or inspect rendered rows.
  const timer = setInterval(discover, 250);
  discover();
  return () => {
    clearInterval(timer);
    detach();
  };
}
