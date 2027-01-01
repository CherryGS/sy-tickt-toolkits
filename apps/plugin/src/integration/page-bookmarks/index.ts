import type * as SiYuan from "siyuan";
import { t } from "../../locale";
import { attribute, decode, encode, original } from "../../tools/page-bookmarks";
import css from "../../tools/page-bookmarks/marker.css?inline";
import { current, validId } from "./data";

type Editor = SiYuan.IProtyle;

export function connectPageBookmarks(plugin: SiYuan.Plugin, sy: typeof SiYuan) {
  if (!["desktop", "desktop-window", "browser-desktop"].includes(sy.getFrontend()) || window.siyuan.isPublish) return;
  let life: AbortController | undefined;
  let dialog: SiYuan.Dialog | undefined;
  const style = document.createElement("style");
  style.dataset.ticktBookmarks = "";
  style.textContent = css;
  const pending = new Set<string>();

  function target(editor: Editor, block: HTMLElement) {
    const root = editor.block.rootID;
    const id = block.dataset.nodeId;
    const before = block.getAttribute(attribute) || null;
    const name = decode(before);
    const owner = editor.model?.parent;
    const body = editor.wysiwyg?.element;
    const active = life?.signal;
    if (!active || !root || !validId.test(root) || !id || !validId.test(id) || root === id ||
        !body || !owner || (before && name === undefined)) return;
    const live = () => !active.aborted && !editor.disabled && body.dataset.readonly !== "true" && !editor.lite && !editor.options.backlinkData &&
      !window.siyuan.isPublish && window.siyuan.config?.readonly === false &&
      editor.block.rootID === root && editor.model?.parent === owner && owner.headElement.classList.contains("item--focus") &&
      editor.wysiwyg?.element === body && editor.element.closest('[data-type="wnd"]') && editor.element.contains(body) &&
      block.closest(".protyle-wysiwyg") === body && original(block) && block.dataset.nodeId === id &&
      (block.getAttribute(attribute) || null) === before;
    if (!live()) return;

    const save = async (value: string | null) => {
      if (!live() || before === value || pending.has(id)) return;
      pending.add(id);
      try {
        const signal = AbortSignal.any([active, AbortSignal.timeout(6000)]);
        if (await current(sy.fetchSyncPost, root, id, signal) !== before) throw Error("Bookmark changed");
        if (!live()) return;
        const result = await sy.fetchSyncPost("/api/attr/setBlockAttrs", { id, attrs: { [attribute]: value } },
          undefined, false, AbortSignal.timeout(6000));
        if (result.code !== 0) throw Error("Bookmark write failed");
        // Keep other open splits in sync. Never replace a later change.
        for (const view of sy.getAllEditor()) {
          const ed = view.protyle;
          if (ed.block.rootID !== root) continue;
          const nodes = ed.wysiwyg?.element.querySelectorAll<HTMLElement>(`[data-node-id="${id}"]`);
          for (const node of nodes ?? []) {
            if (!original(node) || (node.getAttribute(attribute) || null) !== before) continue;
            if (value) node.setAttribute(attribute, value);
            else node.removeAttribute(attribute);
          }
        }
      } catch (error) {
        if (active?.aborted) return;
        console.error(plugin.name, error);
        sy.showMessage(t("未能确认页内书签更改，请检查原块后重试。",
          "Could not confirm the bookmark change. Check the original block and try again."), 4000, "error");
      } finally {
        pending.delete(id);
      }
    };
    return {
      marked: name !== undefined,
      toggle: () => { void save(before ? null : encode("")); },
      edit() {
        if (!live() || dialog) return;
        dialog = sy.openInputDialog({
          title: t("页内书签名称", "Page bookmark name"),
          value: name ?? "", placeholder: t("留空使用块开头的文字", "Leave blank to use the opening text"),
          onConfirm(value, input) {
            if (dialog !== input) return;
            input.destroy();
            void save(encode(value));
          },
          destroyCallback() { dialog = undefined; },
        });
      },
    };
  }

  function open({ detail }: CustomEvent<SiYuan.IEventBusMap["click-blockicon"]>) {
    const { blockElements, menu, protyle } = detail;
    if (blockElements.length !== 1) return;
    const item = target(protyle, blockElements[0]!);
    if (!item) return;
    const add = (label: string, click: () => void) => menu.addItem({ icon: "iconBookmark", label, click });
    if (item.marked) {
      add(t("重命名页内书签…", "Rename page bookmark…"), item.edit);
      add(t("移除页内书签", "Remove page bookmark"), item.toggle);
    } else {
      add(t("添加页内书签", "Add page bookmark"), item.toggle);
      add(t("添加命名书签…", "Add named page bookmark…"), item.edit);
    }
  }

  function caret(editor?: Editor) {
    const body = editor?.wysiwyg?.element;
    const selection = document.getSelection();
    const focus = selection?.focusNode;
    if (!life || !editor || !body || !focus || !selection?.isCollapsed || !body.contains(focus) ||
        !body.contains(document.activeElement) || body.querySelector(".protyle-wysiwyg--select") ||
        document.activeElement?.closest('input,textarea,select,[role="dialog"]')) return;
    // SiYuan can focus the wysiwyg root while the selection lives in a child.
    const at = focus instanceof Element ? focus : focus.parentElement;
    if (at?.closest("[contenteditable]")?.getAttribute("contenteditable") !== "true") return;
    const block = at.closest<HTMLElement>("[data-node-id]");
    if (block) return target(editor, block);
  }

  plugin.addCommand({
    langKey: "togglePageBookmark", langText: t("切换页内书签", "Toggle page bookmark"), hotkey: "⌥⇧⌘B",
    when: context => context.source === "keymap" || !!caret(context.protyle),
    editorCallback: editor => caret(editor)?.toggle(),
  });
  return (enabled: boolean) => {
    if (enabled === !!life) return;
    if (enabled) {
      life = new AbortController();
      document.head.append(style);
      plugin.eventBus.on("click-blockicon", open);
    } else {
      life?.abort();
      life = undefined;
      dialog?.destroy();
      style.remove();
      plugin.eventBus.off("click-blockicon", open);
    }
  };
}
