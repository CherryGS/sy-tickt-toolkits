import type * as SiYuan from "siyuan";
import type { BlockMenu, Contribute } from "./block-menu";
import { t } from "../locale";
import { fitColumns, ordinaryTable } from "../tools/table-column-width";
import { titles } from "./settings/options";

export function connectTableColumns(plugin: SiYuan.Plugin, sy: typeof SiYuan, menu: BlockMenu) {
  let closed = false;
  const open: Contribute = ({ protyle, blockElements }, add) => {
    const block = blockElements[0];
    if (blockElements.length !== 1 || !block || block.dataset.type !== "NodeTable") return;
    const id = block.dataset.nodeId;
    const editor = protyle.getInstance?.();
    const editable = () => !closed && window.siyuan.config?.readonly === false && !window.siyuan.isPublish &&
      !protyle.disabled && !protyle.lite && !protyle.options.backlinkData &&
      editor?.protyle === protyle && typeof editor.transaction === "function" &&
      block.dataset.nodeId === id && block.closest(".protyle-wysiwyg") === protyle.wysiwyg?.element;
    if (!id || !editable() || !ordinaryTable(block)) return;
    add({
      label: titles.columns, icon: "iconScale",
      click() {
        if (!editable()) return;
        const target = ordinaryTable(block);
        if (!target) return;
        try {
          fitColumns(target, (after, before) => {
            editor.transaction([{ action: "update", id, data: after }], [{ action: "update", id, data: before }]);
          });
        } catch (error) {
          console.error(plugin.name, error);
          sy.showMessage(t("未能调整列宽，请重新打开表格后重试。", "Could not size columns. Reopen the table and try again."), 5000, "error");
        }
      },
    });
  };
  menu("columns", open);
  return () => {
    closed = true;
    menu("columns");
  };
}
