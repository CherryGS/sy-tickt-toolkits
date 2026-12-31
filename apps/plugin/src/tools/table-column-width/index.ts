import { columnWidths } from "./widths";

export function ordinaryTable(block: HTMLElement) {
  if (block.dataset.type !== "NodeTable" || !block.dataset.nodeId || !block.isConnected ||
      block.closest('[data-type="NodeBlockQueryEmbed"], [data-type="NodeAttributeView"], .protyle-wysiwyg__embed, .table__cell-rich, .mindmap-view') ||
      block.getAttribute("custom-sy-table-fit-width") === "true") return;
  const table = block.querySelector<HTMLTableElement>(":scope > div:first-child > table");
  if (!table || table.getAttribute("contenteditable") !== "true" || table.hasAttribute("data-sy-table-virtual-id") ||
      table.querySelector("table, [data-sy-table-virtual-columns], [data-sy-table-virtual-rows], tr[aria-hidden=true], " +
        ".table__cell-rich, .table__cell-editor, [data-node-id], img, video, audio, iframe, object, embed, script, svg, canvas, [hidden], .fn__none")) return;
  const columns = table.querySelectorAll<HTMLTableColElement>(":scope > colgroup > col");
  if (!columns.length || !table.rows.length || table.querySelectorAll("colgroup").length !== 1 ||
      Array.from(columns).some(col => col.span !== 1)) return;
  for (const row of table.rows) {
    if (row.cells.length !== columns.length || Array.from(row.cells).some(cell => cell.colSpan !== 1 || cell.rowSpan !== 1)) return;
  }
  return { block, table, columns };
}

type Target = NonNullable<ReturnType<typeof ordinaryTable>>;
const px = (value: string) => parseFloat(value) || 0;

function measure({ table, block }: Target) {
  const wrapper = table.parentElement!;
  const style = getComputedStyle(table);
  const em = px(style.fontSize);
  let room = wrapper.clientWidth;
  // SiYuan shrink-wraps these scroll containers to the current columns.
  // Use the containing block's content box, still local to its list or pane.
  if (block.matches('[custom-pinthead="true"], [custom-sy-table-height]') || wrapper.hasAttribute("data-table-height-preview")) {
    const box = getComputedStyle(block);
    const scrollbarAndBorders = wrapper.offsetWidth - wrapper.clientWidth;
    room = block.clientWidth - px(box.paddingLeft) - px(box.paddingRight) - scrollbarAndBorders;
  }
  const available = room - px(style.borderLeftWidth) - px(style.borderRightWidth);
  if (em <= 0 || available <= 0) throw Error("No layout for table");

  // Let the browser measure the widest line in each column, including inline
  // styles and header weight. Never measure the user's wrapped or resized cells.
  const probe = table.cloneNode(true) as HTMLTableElement;
  probe.querySelector("colgroup")!.remove();
  probe.style.cssText += ";position:fixed;visibility:hidden;pointer-events:none;width:max-content;max-width:none;table-layout:auto";
  for (const cell of probe.querySelectorAll<HTMLElement>("td,th")) {
    cell.style.width = "auto";
    cell.style.maxWidth = "none";
  }
  wrapper.append(probe);
  try {
    const cells = Array.from(probe.rows[0]!.cells);
    const cell = getComputedStyle(cells[0]!);
    const inset = px(cell.paddingLeft) + px(cell.paddingRight) + px(cell.borderLeftWidth) + px(cell.borderRightWidth);
    const content = cells.map(item => item.getBoundingClientRect().width - inset);
    if (content.some(width => !Number.isFinite(width) || width < -1)) throw Error("Invalid cell layout");
    return columnWidths(content.map(width => Math.max(0, width)), available, em, inset);
  } finally {
    probe.remove();
  }
}

export function fitColumns(target: Target, save: (after: string, before: string) => void) {
  const widths = measure(target);
  const { block, columns, table } = target;
  const before = block.outerHTML;
  const original = new Map<HTMLElement, string | null>();
  try {
    columns.forEach((col, i) => {
      if (col.style.width === widths[i] + "px" && !col.style.minWidth) return;
      original.set(col, col.getAttribute("style"));
      col.style.width = widths[i] + "px";
      col.style.removeProperty("min-width");
    });
    for (const cell of table.querySelectorAll<HTMLElement>("td,th")) {
      if (!cell.style.width) continue;
      original.set(cell, cell.getAttribute("style"));
      cell.style.removeProperty("width");
    }
    if (original.size) save(block.outerHTML, before);
  } catch (error) {
    for (const [node, style] of original) {
      if (style === null) node.removeAttribute("style");
      else node.setAttribute("style", style);
    }
    throw error;
  }
}
