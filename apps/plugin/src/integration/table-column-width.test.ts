// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { blockMenu } from "./block-menu";
import { connectTableColumns } from "./table-column-width";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function fixture(wrapperWidth = 500) {
  const config = { readonly: false };
  vi.stubGlobal("siyuan", { config });
  document.body.innerHTML = `<div class="protyle-wysiwyg">
    <div data-node-id="20261221000000-abcdefg" data-type="NodeTable" class="table">
      <div contenteditable="false"><table contenteditable="true" style="font-size:16px">
        <colgroup><col style="min-width:60px"><col style="width:300px"></colgroup>
        <thead><tr><th style="padding:4px 8px">名称</th><th>值</th></tr></thead>
        <tbody><tr><td style="width:80px;color:red">甲</td><td><b>示例 A1</b></td></tr></tbody>
      </table></div>
    </div></div>`;
  const block = document.querySelector<HTMLElement>(".table")!;
  const table = block.querySelector("table")!;
  Object.defineProperty(table.parentElement!, "clientWidth", { value: wrapperWidth });
  // Simulate the browser's max-content layout with a header winning the
  // first column and a mixed-script body cell winning the second.
  const measure = vi.spyOn(HTMLTableCellElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLTableCellElement) {
      const probe = this.closest("table")!;
      expect(probe).not.toBe(table);
      expect(probe.querySelector("colgroup")).toBeNull();
      expect(probe.querySelector("b")!.textContent).toBe("示例 A1");
      expect(probe.querySelector("td")!.style.width).toBe("auto");
      expect(this.style.maxWidth).toBe("none");
      return new DOMRect(0, 0, this.cellIndex ? 73 : 48, 25);
    });
  const transaction = vi.fn();
  const protyle = { disabled: false, wysiwyg: { element: block.parentElement }, options: {},
    getInstance: () => ({ protyle, transaction }) };
  const bus = new EventTarget();
  const eventBus = { on: bus.addEventListener.bind(bus), off: bus.removeEventListener.bind(bus) };
  const showMessage = vi.fn();
  const plugin = { eventBus } as unknown as SiYuan.Plugin;
  const stop = connectTableColumns(plugin, { showMessage } as unknown as typeof SiYuan, blockMenu(plugin));
  function menu(blockElements = [block], event = "click-blockicon") {
    const addItem = vi.fn<(item: { submenu: { label: string; click(): void }[] }) => void>();
    bus.dispatchEvent(new CustomEvent(event, { detail: { blockElements, protyle, menu: { addItem } } }));
    return addItem.mock.calls[0]?.[0].submenu[0];
  }
  return { menu, block, table, protyle, transaction, config, stop, showMessage, measure };
}

it("only sizes on click, preserving content and submitting one native update with exact undo", () => {
  const { menu, block, table, transaction, measure } = fixture();
  const before = block.outerHTML;
  const action = menu()!;
  expect(action.label).toBe("舒展列宽");
  expect(measure).not.toHaveBeenCalled();
  action.click();
  expect([...table.querySelectorAll("col")].map(col => col.style.width)).toEqual(["96px", "121px"]);
  expect(table.querySelector("col")!.style.minWidth).toBe("");
  expect(table.querySelector("td")!.style.color).toBe("red");
  expect(table.querySelector("td")!.style.width).toBe("");
  expect(block.querySelectorAll("table")).toHaveLength(1);
  const operation = { action: "update", id: block.dataset.nodeId };
  expect(transaction).toHaveBeenCalledWith([{ ...operation, data: block.outerHTML }], [{ ...operation, data: before }]);
  menu()!.click();
  window.dispatchEvent(new Event("resize"));
  table.querySelector("td")!.textContent = "编辑";
  table.dispatchEvent(new Event("input", { bubbles: true }));
  expect(transaction).toHaveBeenCalledOnce();
  expect(measure).toHaveBeenCalledTimes(4);
});

it.each(["custom-pinthead", "custom-sy-table-height"])("uses local room beyond the shrink-wrapped table with %s", attr => {
  const { block, table, menu } = fixture(163);
  block.setAttribute(attr, attr === "custom-pinthead" ? "true" : "200px");
  block.style.padding = "4px";
  table.style.borderLeft = "1px solid";
  Object.defineProperty(table.parentElement!, "offsetWidth", { value: 175 });
  Object.defineProperty(block, "clientWidth", { value: 1526, configurable: true });
  const widths = () => [...table.querySelectorAll("col")].map(col => col.style.width);
  menu()!.click();
  expect(widths()).toEqual(["96px", "121px"]);
  // A narrower containing block leaves 189px after padding, scrollbar and border.
  Object.defineProperty(block, "clientWidth", { value: 210 });
  menu()!.click();
  expect(widths()).toEqual(["82px", "107px"]);
  block.removeAttribute(attr);
  menu()!.click();
  expect(widths()).toEqual(["69px", "93px"]);
});

it("rejects non-gutter, bulk, read-only, stale and disabled actions", () => {
  const { menu, block, config, protyle, transaction, stop } = fixture();
  const action = menu()!;
  expect(menu([block], "click-editorcontent")).toBeUndefined();
  expect(menu([block, block])).toBeUndefined();
  config.readonly = true;
  expect(menu()).toBeUndefined();
  action.click();
  config.readonly = false;
  protyle.disabled = true;
  expect(menu()).toBeUndefined();
  action.click();
  protyle.disabled = false;
  block.dataset.type = "NodeAttributeView";
  expect(menu()).toBeUndefined();
  action.click();
  block.dataset.type = "NodeTable";
  stop();
  action.click();
  expect(menu()).toBeUndefined();
  expect(transaction).not.toHaveBeenCalled();
});

it("avoids embedded, merged, fit-width and partly loaded tables", () => {
  const { menu, block, table } = fixture();
  block.parentElement!.classList.add("protyle-wysiwyg__embed");
  expect(menu()).toBeUndefined();
  block.parentElement!.classList.remove("protyle-wysiwyg__embed");
  block.setAttribute("custom-sy-table-fit-width", "true");
  expect(menu()).toBeUndefined();
  block.removeAttribute("custom-sy-table-fit-width");
  table.dataset.syTableVirtualId = "5";
  expect(menu()).toBeUndefined();
  delete table.dataset.syTableVirtualId;
  table.querySelector("td")!.colSpan = 2;
  expect(menu()).toBeUndefined();
});

it("restores original styles and reports synchronous host failure", () => {
  const { block, transaction, menu, showMessage } = fixture();
  const before = block.outerHTML;
  vi.spyOn(console, "error").mockImplementation(() => {});
  transaction.mockImplementation(() => { throw Error("Rejected"); });
  menu()!.click();
  expect(showMessage).toHaveBeenCalledOnce();
  expect(block.outerHTML).toBe(before);
});
