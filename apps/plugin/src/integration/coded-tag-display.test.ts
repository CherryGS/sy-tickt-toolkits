import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Tag } from "../tools/coded-tag-display";
import { connectCodedTags } from "./coded-tag-display";

const root = "A - One & Two";
const mid = "A12 - Middle";
const child = "A123 - Match";
const decode = (s: string) => s.replace("&amp;", "&");
const sort = { sort: 0 };

function tag(name: string, children: Tag[] | null = null, depth = 0): Tag {
  return { name, label: name.replace("&", "&amp;"), depth, count: 2, children };
}
function source() {
  return [tag(root), tag(mid), tag(child), tag("Plain", [tag("Plain/Leaf", null, 1)])];
}

function filter(data: Tag[], value: string): Tag[] {
  return data.flatMap(item => {
    const children = filter(item.children ?? [], value);
    return children.length || decode(item.label).includes(value) ? [{ ...item, children }] : [];
  });
}

// Mirrors TagTree's decoded fold sets and complete post-filter index.
// Its rows retain sibling references after rebuild for manual moves.
class Panel {
  options = { element: { scrollTop: 0 } };
  sort = 0;
  pending = false;
  disposed = false;
  data = source();
  collapsed = new Set<string>();
  filterCollapsed = new Set<string>();
  filterValue = "";
  byLabel = new Map<string, { item: Tag; siblings: Tag[] }>();
  rows: { label: string; item: Tag }[] = [];
  fail = false;
  scroll?: number | undefined;

  get visible() {
    return this.rows.map(row => row.label);
  }

  get folded() {
    return this.filterValue ? this.filterCollapsed : this.collapsed;
  }

  rebuild(scroll?: number) {
    this.scroll = scroll;
    this.byLabel.clear();
    this.rows = [];
    const visit = (siblings: Tag[], show: boolean) => {
      for (const item of siblings) {
        const label = decode(item.label);
        this.byLabel.set(label, { item, siblings });
        if (show) this.rows.push({ label, item });
        if (item.children) visit(item.children, show && !this.folded.has(label));
      }
    };
    visit(this.filterValue ? filter(this.data, this.filterValue) : this.data, true);
    if (this.fail && this.byLabel.get(child)?.item.depth) throw new Error("projection unavailable");
  }

  search(value: string) {
    this.filterValue = value;
    this.filterCollapsed.clear();
    this.rebuild(42);
  }

  expandAll() {
    this.folded.clear();
    this.rebuild();
  }

  collapseAll() {
    for (const [label, { item }] of this.byLabel) {
      if (item.children?.length) this.folded.add(label);
    }
    this.rebuild();
  }
}

let panel: Panel;
let disconnect: ReturnType<typeof connectCodedTags>;
function configure(code: boolean, step: boolean) {
  disconnect();
  const options = { code, step };
  disconnect = connectCodedTags(() => ({ tree: panel }), () => options);
  return options;
}
beforeEach(() => {
  vi.useFakeTimers();
  sort.sort = 0;
  vi.stubGlobal("window", { siyuan: { config: { tag: sort } }, Lute: { UnEscapeHTMLStr: decode } });
  panel = new Panel();
  disconnect = connectCodedTags(() => ({ tree: panel }));
});
afterEach(() => {
  disconnect();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("steps and filters v2 paths but restores the original manual order", () => {
  const labels = ["C123.A - Other", "C123.12 - Match", "C123.1.2 - Legacy", "C123.1 - Parent",
    "C123 - Root", "Z - Temp", "Z1 - Draft"];
  panel.data = labels.map(label => tag(label));
  panel.rebuild();
  expect(panel.visible).toEqual(["C123.1.2 - Legacy", "C123 - Root", "C123.1 - Parent",
    "C123.12 - Match", "C123.A - Other", "Z - Temp", "Z1 - Draft"]);
  panel.collapseAll();
  expect(panel.visible).not.toContain("C123.12 - Match");
  expect(panel.visible).toContain("C123.A - Other");
  panel.search("Match");
  expect(panel.visible).toEqual(["C123 - Root", "C123.1 - Parent", "C123.12 - Match"]);
  panel.search("");
  expect(panel.visible).not.toContain("C123.12 - Match");
  panel.sort = sort.sort = 6;
  panel.rebuild();
  expect(panel.visible).toEqual(labels);
});

it("pins only the top edge during grouping, order changes and native restoration", () => {
  expect(panel.scroll).toBe(0);
  panel.options.element.scrollTop = 100;
  panel.rebuild();
  expect(panel.scroll).toBeUndefined();
  panel.options.element.scrollTop = 0;
  panel.rebuild(42);
  expect(panel.scroll).toBe(42);
  panel.sort = sort.sort = 6;
  panel.rebuild();
  expect(panel.scroll).toBe(0);
  panel.sort = sort.sort = 1;
  panel.rebuild();
  expect(panel.scroll).toBe(0);
  disconnect();
  expect(panel.scroll).toBe(0);
});

it("steps uneven branches independently and stops at either limit", () => {
  const sibling = "A2 - Second";
  panel.data.push(tag(sibling));
  panel.rebuild();
  const expanded = [root, mid, child, sibling, "Plain", "Plain/Leaf"];
  const first = [root, mid, sibling, "Plain"];
  expect(panel.visible).toEqual(expanded);
  panel.collapseAll();
  expect(panel.visible).toEqual(first);
  panel.collapseAll();
  expect(panel.visible).toEqual([root, "Plain"]);
  const unchanged = panel.rows;
  panel.collapseAll();
  expect(panel.rows).toBe(unchanged);
  panel.expandAll();
  expect(panel.visible).toEqual([...first, "Plain/Leaf"]);
  panel.expandAll();
  expect(panel.visible).toEqual(expanded);
  const all = panel.rows;
  panel.expandAll();
  expect(panel.rows).toBe(all);
  disconnect();
  expect(panel.collapseAll).toBe(Panel.prototype.collapseAll);
  expect(panel.expandAll).toBe(Panel.prototype.expandAll);
});

it("retains browsing and filtered folds on toolbar-only changes, with native bulk commands when off", () => {
  const options = configure(true, false);
  panel.collapseAll();
  expect(panel.visible).toEqual([root, "Plain"]);
  panel.search("Match");
  panel.collapseAll();
  expect(panel.visible).toEqual([root]);
  const filtered = panel.rows;
  options.step = true;
  disconnect.refresh();
  expect(panel.rows).toBe(filtered);
  panel.expandAll();
  expect(panel.visible).toEqual([root, mid]);
  panel.search("");
  expect(panel.visible).toEqual([root, "Plain"]);
  options.step = false;
  disconnect.refresh();
  expect(panel.visible).toEqual([root, "Plain"]);
  panel.expandAll();
  expect(panel.visible).toEqual([root, mid, child, "Plain", "Plain/Leaf"]);
});

it("restores only qualifying coded folds when grouping resumes on this panel", () => {
  const options = configure(true, false);
  panel.collapseAll();
  options.code = false;
  disconnect.refresh();
  expect(panel.visible).toEqual([root, mid, child, "Plain"]);
  expect(panel.collapsed).toEqual(new Set(["Plain"]));
  panel.data.splice(2, 1);
  panel.rebuild();
  panel.data = source();
  panel.rebuild();
  options.code = true;
  disconnect.refresh();
  expect(panel.collapsed).toEqual(new Set([root, "Plain"]));
  disconnect();
  disconnect.refresh();
  expect(panel.rebuild).toBe(Panel.prototype.rebuild);
  expect(panel.byLabel.get(child)?.item.depth).toBe(0);
});

it.each([0, 6])("switches toolbar behavior on the native tree in sort mode %i", mode => {
  panel.sort = sort.sort = mode;
  const options = configure(false, true);
  const branch = tag("B/C", [tag("B/C/Leaf", null, 2)], 1);
  panel.data = [tag(root), tag(mid), tag("B", [branch])];
  panel.rebuild();
  expect(panel.byLabel.get(mid)?.siblings).toBe(panel.data);
  panel.collapseAll();
  expect(panel.visible).toEqual([root, mid, "B", "B/C"]);
  options.step = false;
  disconnect.refresh();
  panel.expandAll();
  expect(panel.visible).toContain("B/C/Leaf");
  panel.collapseAll();
  expect(panel.visible).toEqual([root, mid, "B"]);
  options.code = true;
  disconnect.refresh();
  expect(panel.byLabel.get(mid)?.item.depth).toBe(mode === 6 ? 0 : 1);
  panel.expandAll();
  expect(panel.visible).toContain("B/C/Leaf");
  panel.collapseAll();
  expect(panel.visible).toEqual(mode === 6 ? [root, mid, "B"] : [root, "B"]);
});

it("opens only direct children after an arrow fold, without changing arrow behavior", () => {
  panel.collapsed.add(root);
  panel.rebuild();
  panel.collapsed.delete(root);
  panel.rebuild();
  expect(panel.visible).toContain(child);
  panel.collapsed.add(root);
  panel.rebuild();
  panel.expandAll();
  expect(panel.visible).toEqual([root, mid, "Plain", "Plain/Leaf"]);
  panel.rebuild();
  expect(panel.collapsed).toEqual(new Set([mid]));
  panel.expandAll();
  expect(panel.visible).toContain(child);
});

it("steps a native-only manual tree without replacing the original siblings or order", () => {
  const branch = tag("B/C", [tag("B/C/Leaf", null, 2)], 1);
  const manual = [tag("B", [branch]), tag("Z")];
  panel.sort = sort.sort = 6;
  panel.data = manual;
  panel.rebuild();
  panel.collapseAll();
  expect(panel.visible).toEqual(["B", "B/C", "Z"]);
  panel.collapseAll();
  expect(panel.visible).toEqual(["B", "Z"]);
  panel.expandAll();
  expect(panel.visible).toEqual(["B", "B/C", "Z"]);
  panel.expandAll();
  expect(panel.visible).toEqual(["B", "B/C", "B/C/Leaf", "Z"]);
  expect(panel.byLabel.get("B")?.siblings).toBe(manual);
  expect(panel.byLabel.get("B/C")?.item).toBe(branch);
  expect(panel.data).toBe(manual);
});

it("isolates browsing, bulk and filtered folds using host paths and labels", () => {
  expect(panel.byLabel.get(child)?.item.depth).toBe(2);
  expect(panel.data[0]?.children).toBeNull();
  panel.collapseAll();
  panel.collapseAll();
  expect(panel.visible).toEqual([root, "Plain"]);
  panel.collapsed.delete(root);
  panel.rebuild();
  expect(panel.visible).toEqual([root, mid, "Plain"]);
  panel.search("Match");
  expect(panel.scroll).toBe(42);
  expect(panel.visible).toEqual([root, mid, child]);
  panel.collapseAll();
  expect(panel.visible).toEqual([root, mid]);
  panel.collapseAll();
  expect(panel.visible).toEqual([root]);
  panel.rebuild();
  expect(panel.visible).toEqual([root]);
  panel.expandAll();
  expect(panel.visible).toEqual([root, mid]);
  panel.expandAll();
  expect(panel.visible).toEqual([root, mid, child]);
  panel.search("One");
  expect(panel.visible).toEqual([root]);
  panel.search("absent");
  panel.expandAll();
  panel.collapseAll();
  expect(panel.visible).toEqual([]);
  panel.search("");
  expect(panel.visible).toEqual([root, mid, "Plain"]);
  panel.collapsed.clear();
  panel.rebuild();
  expect(panel.visible).toEqual([root, mid, child, "Plain", "Plain/Leaf"]);
});

it("expires only folds whose branch disappears in the corresponding view", () => {
  panel.collapsed.add(mid);
  panel.search("Match");
  panel.filterCollapsed.add(mid);
  panel.data.unshift(tag("A1 - Moved"));
  panel.rebuild();
  expect(panel.visible).toEqual([root, "A1 - Moved", mid]);
  panel.data[3] = tag("A123 - Different");
  panel.rebuild();
  expect(panel.filterCollapsed.has(mid)).toBe(false);
  panel.data = source();
  panel.rebuild();
  expect(panel.visible).toEqual([root, mid, child]);
  expect(panel.collapsed.has(mid)).toBe(true);
  panel.data.push(tag("A12 - Duplicate"));
  panel.rebuild();
  expect(panel.visible).toEqual([root, child]);
  panel.data = source();
  panel.search("");
  expect(panel.collapsed.has(mid)).toBe(false);
});

it("keeps slash and coded roles independent in both directions", () => {
  panel.collapseAll();
  panel.collapseAll();
  panel.data[0] = tag(root, [tag(root + "/Leaf", null, 1)]);
  panel.rebuild();
  expect(panel.visible).toEqual([root, root + "/Leaf", mid, "Plain"]);
  panel.collapseAll();
  panel.data = source();
  panel.rebuild();
  expect(panel.visible).toEqual([root, mid, "Plain"]);
  disconnect();
  expect(panel.collapsed).toEqual(new Set(["Plain"]));
});

it("suspends for active and loaded manual mode and expires removed parents", () => {
  panel.collapseAll();
  panel.collapseAll();
  panel.search("Match");
  panel.collapseAll();
  panel.collapseAll();
  sort.sort = 6;
  vi.advanceTimersByTime(300);
  expect(panel.visible).toEqual([child]);
  expect(panel.filterCollapsed.size).toBe(0);
  panel.sort = 6;
  panel.search("");
  expect(panel.byLabel.get(child)?.siblings).toBe(panel.data);
  panel.data.splice(1, 1);
  panel.rebuild();
  panel.data = source();
  sort.sort = 1;
  panel.rebuild();
  expect(panel.byLabel.get(child)?.siblings).toBe(panel.data);
  panel.sort = 1;
  panel.rebuild();
  expect(panel.collapsed).toEqual(new Set([root, "Plain"]));
});

it("restores native data and retries after a failed rebuild, pending load or incomplete snapshot", () => {
  const native = panel.data;
  panel.collapseAll();
  panel.collapseAll();
  panel.fail = true;
  panel.rebuild();
  expect(panel.data).toBe(native);
  expect(panel.byLabel.get(child)?.siblings).toBe(native);
  panel.fail = false;
  panel.pending = true;
  panel.rebuild();
  expect(panel.byLabel.get(child)?.siblings).toBe(native);
  panel.pending = false;
  panel.data = [tag("incomplete", null, 1)];
  panel.rebuild();
  expect(panel.visible).toEqual(["incomplete"]);
  panel.data = native;
  panel.rebuild();
  expect(panel.visible).toEqual([root, "Plain"]);
  panel.data = [];
  panel.rebuild();
  panel.data = native;
  panel.rebuild();
  expect(panel.visible).toContain(child);
});

it("discovers late panels, tolerates incompatible trees and restores hooks on replacement and unload", () => {
  const first = panel;
  first.collapseAll();
  first.collapseAll();
  panel = new Panel();
  panel.pending = true;
  vi.advanceTimersByTime(300);
  expect(first.collapseAll).toBe(Panel.prototype.collapseAll);
  expect(first.rebuild).toBe(Panel.prototype.rebuild);
  expect(first.visible).toEqual([root, mid, child, "Plain"]);
  expect(panel.rebuild).toBe(Panel.prototype.rebuild);
  panel.pending = false;
  panel.filterCollapsed = panel.collapsed;
  vi.advanceTimersByTime(300);
  expect(panel.rebuild).toBe(Panel.prototype.rebuild);
  panel.filterCollapsed = new Set();
  vi.advanceTimersByTime(300);
  expect(panel.byLabel.get(child)?.item.depth).toBe(2);
  panel.filterCollapsed = panel.collapsed;
  panel.rebuild();
  expect(panel.byLabel.get(child)?.item.depth).toBe(0);
  panel.filterCollapsed = new Set();
  panel.rebuild();
  expect(panel.byLabel.get(child)?.item.depth).toBe(2);
  disconnect();
  expect(panel.byLabel.get(child)?.item.depth).toBe(0);
  expect(Object.hasOwn(panel, "rebuild")).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("keeps both toolbar methods native if only one can be wrapped", () => {
  panel = new Panel();
  Object.defineProperty(panel, "collapseAll", { value: panel.collapseAll, writable: false });
  vi.advanceTimersByTime(300);
  expect(panel.expandAll).toBe(Panel.prototype.expandAll);
  expect(panel.collapseAll).toBe(Panel.prototype.collapseAll);
  expect(panel.byLabel.get(child)?.item.depth).toBe(2);
});

it("falls back to native bulk actions for missing or incompatible host rows", () => {
  Reflect.deleteProperty(panel, "rows");
  panel.collapseAll();
  expect(panel.visible).toEqual([root, "Plain"]);
  Reflect.deleteProperty(panel.rows[0]!, "label");
  panel.expandAll();
  expect(panel.visible).toContain(child);
  panel.collapseAll();
  panel.collapseAll();
  panel.expandAll();
  expect(panel.visible).toEqual([root, mid, "Plain", "Plain/Leaf"]);
});

it("leaves later wrappers installed and avoids rebuilding disposed trees", () => {
  const wrapper = vi.fn(panel.rebuild);
  panel.rebuild = wrapper;
  const expand = vi.fn(panel.expandAll);
  panel.expandAll = expand;
  panel.disposed = true;
  vi.advanceTimersByTime(300);
  expect(wrapper).not.toHaveBeenCalled();
  expect(panel.rebuild).toBe(wrapper);
  expect(panel.expandAll).toBe(expand);
  expect(panel.collapseAll).toBe(Panel.prototype.collapseAll);
});
