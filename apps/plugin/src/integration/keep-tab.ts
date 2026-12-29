import type * as SiYuan from "siyuan";
import { t } from "../locale";
import { keepTab, previewHeader } from "../tools/keep-tab";

export function connectKeepTab(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  if (!["desktop", "desktop-window", "browser-desktop"].includes(sy.getFrontend()) || window.siyuan.isPublish) return;
  let enabled = false;

  function target() {
    if (!enabled || !window.siyuan.config?.fileTree?.openFilesUseCurrentTab) return;
    const focus = document.activeElement;
    if (focus?.closest("input, textarea, select, [role=dialog], .block__popover")) return;
    const tab = sy.getActiveTab();
    if (tab) {
      // PDF, search and custom tabs can also be replaceable.
      const model = tab.model as SiYuan.Editor | undefined;
      if (!model || model.editor?.protyle?.model !== model) return;
      if (focus?.closest(".protyle") && !tab.panelElement.contains(focus)) return;
      return previewHeader(tab.headElement);
    }
    // A newly opened editor can have focus before its pane becomes active.
    const editor = sy.getActiveEditor()?.protyle;
    if (editor?.element.contains(focus)) return previewHeader(editor.model?.headElement);
  }

  // Register once so SiYuan owns shortcut customization and unload.
  plugin.addCommand({
    langKey: "keepTab",
    langText: t("保留当前文档页签", "Keep current document tab open"),
    hotkey: "⌘S",
    when: context => context.source === "keymap" || !!target(),
    callback() {
      const header = target();
      if (header) keepTab(header);
    },
  });
  return (value: boolean) => { enabled = value; };
}
