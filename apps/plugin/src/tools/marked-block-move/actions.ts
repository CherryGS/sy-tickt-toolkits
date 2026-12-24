import { t } from "../../locale";
import { capture, place, revise, type Context, type Mark, type Post } from "./engine";
import { identify, nonOverlapping, type Selection } from "./evidence";
import { currentPass, verify, type Store } from "./eligibility";

export interface MoveOptions {
  mark: boolean;
  color: string;
  alpha: number;
  confirm: "none" | "cross" | "always";
  toast: boolean;
}

export interface Controls {
  store: Store;
  key(): string;
  current(): boolean;
  activation(): AbortSignal | undefined;
  post: Post;
  notify(text: string, error?: boolean): void;
  showSource(ids: readonly string[]): void;
  refresh(): void;
  settings(): void;
  options(): MoveOptions;
  confirm(message: string, signal: AbortSignal): Promise<boolean>;
  check(key: string): Promise<void>;
}

export type Action = { label: string; click?: () => void; disabled?: boolean; standalone?: true };

function selectedCount(n: number) {
  return t(`${n} 个选中块`, `${n} selected ${n === 1 ? "block" : "blocks"}`);
}

export function actions(host: Controls) {
  let source: { mark: Mark; pass: string } | undefined;
  let busy: "verify" | "move" | undefined;
  let generation = 0;
  function setSource(next?: typeof source) {
    if (source === next) return;
    generation++;
    source = next;
    host.showSource(next?.mark.ids ?? []);
  }
  function pass() {
    const token = currentPass(host.store, host.key());
    if (source && source.pass !== token) setSource();
    return token;
  }
  const report = (text: string, error = false) => {
    if (host.current()) host.notify(text, error);
  };

  function state() {
    const token = pass();
    if (busy === "verify") return t("正在验证，请稍候…", "Verifying, please wait…");
    if (!host.key()) return t("无法确认桌面与内核版本，块移动已停用", "Cannot verify desktop and kernel versions. Block moves are disabled.");
    if (token) return t("验证通过，可在块菜单中标记移动源", "Verified. Use the block menu to mark blocks for moving.");
    try {
      const record = host.store.read();
      if (record && record.key !== host.key()) {
        return t("版本或验证规则已变化，请重新验证", "The version or verification rules changed. Verify again.");
      }
      if (record?.status === "failed") {
        return t("验证失败，块移动已停用。", "Verification failed. Block moves are disabled. ") + (record.reason ?? "");
      }
      if (record?.status === "pending") {
        return t("验证尚未完成。如已中断，请重新验证", "Verification is incomplete. If interrupted, verify again.");
      }
      return t("尚未验证，块移动已停用", "Block moves are disabled until verified.");
    } catch { return t("验证记录不可读，请重新验证", "Cannot read the verification record. Verify again."); }
  }

  async function check() {
    const activation = host.activation();
    if (busy || !activation || !host.current()) return;
    busy = "verify";
    host.refresh();
    try {
      await verify(host.store, host.key, host.check,
        () => host.current() && !activation.aborted && activation === host.activation(), () => setSource());
      report(t("块移动验证通过，请在块菜单中标记移动源", "Block moves verified. Use the block menu to mark blocks for moving."));
    } catch (e) {
      report(t("块移动验证未通过。", "Block move verification failed. ") +
        (e instanceof Error ? e.message : t("请稍后重试", "Try again later.")), true);
    } finally {
      busy = undefined;
      if (host.current()) host.refresh();
    }
  }

  function menu(ctx: Context): Action[] {
    const activation = host.activation();
    if (!activation || !host.current()) return [];
    const active = () => host.current() && !activation.aborted && activation === host.activation();
    let original: Selection;
    try { original = identify(ctx); } catch { return []; }
    const token = pass();
    if (busy === "move") return [{ standalone: true, label: t("正在处理块移动…", "Moving blocks…"), disabled: true }];
    if (busy || !token) return [{
      standalone: true,
      label: busy ? t("块移动验证中…", "Verifying block moves…") : t("块移动需验证…", "Block moves require verification…"),
      click() { if (active()) host.settings(); },
    }];
    const previous = source;
    const opened = generation;
    const n = previous?.mark.ids.length ?? 0;
    const multiple = ctx.blocks.length > 1;
    const foldedTarget = () => ctx.blocks[0]!.dataset.type === "NodeHeading" && ctx.blocks[0]!.getAttribute("fold") === "1";
    const folded = foldedTarget();
    const same = () => {
      if (!active() || opened !== generation || token !== pass()) return false;
      try {
        const current = identify(ctx);
        return original.root === current.root && original.notebook === current.notebook &&
          original.ids.join() === current.ids.join() && folded === foldedTarget();
      } catch { return false; }
    };
    function stale() {
      if (!active()) return;
      if (!pass()) {
        setSource();
        report(t("块移动需重新验证，验证通过后请重新标记", "Verify block moves again, then mark the blocks again."), true);
      } else report(t("菜单已过期，请重新打开块菜单", "This menu is out of date. Reopen the block menu."), true);
    }

    function invalidSource() {
      setSource();
      report(t("源块已变化或无法核实，请重新标记", "The source changed or could not be verified. Mark the blocks again."), true);
    }
    function marked(mark: Mark, prefix: string) {
      setSource({ mark, pass: token });
      const folded = mark.folded ? t("，折叠内容将一起移动", ". Folded content will move too") : "";
      const nested = mark.nested ? t("，子项将一起移动", ". Subitems will move too") : "";
      report(prefix + selectedCount(mark.ids.length) + folded + nested +
        t("，请在目标块菜单中选择位置", ". Choose a position from the target block’s menu."));
    }

    let used = false;
    const perform = async (kind: "capture" | "add" | "remove" | "before" | "after") => {
      if (used || busy || !same()) return stale();
      used = true;
      busy = "move";
      host.refresh();
      const moving = kind === "before" || kind === "after";
      let submitted = false;
      let notifySuccess = true;
      const uncertain = () => report(t("移动结果未确认，标记已清除，请先检查原位置和目标位置",
        "Move unconfirmed. The mark was cleared. Check both the source and destination before trying again."), true);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        if (moving && previous) {
          const cross = previous.mark.root !== original.root;
          const mode = host.options().confirm;
          if (mode === "always" || (cross && mode === "cross")) {
            const side = kind === "before" ? t("目标块前", "before the target block")
              : folded ? t("折叠章节后", "after the folded section") : t("目标块后", "after the target block");
            const question = t(`将 ${selectedCount(n)}移到${cross ? "另一文档的" : ""}${side}？`,
              `Move ${selectedCount(n)} ${side}${cross ? " in another document" : ""}?`);
            // Never hold the device lock while the user considers a move.
            const accepted = await host.confirm(question, activation);
            if (!same()) return stale();
            if (!accepted) return;
          }
        }
        timer = setTimeout(() => {
          if (submitted || active()) {
            report(moving ? t("正在处理块移动…", "Moving blocks…") : t("正在核对源块…", "Checking source blocks…"));
          }
        }, 1000);
        await host.store.exclusive(async () => {
          if (!same()) return stale();
          if (kind === "capture") {
            try {
              const mark = await capture(ctx, host.post);
              if (!same()) return stale();
              marked(mark, previous ? t("已改为标记 ", "Replaced the mark with ") : t("已标记 ", "Marked "));
            } catch {
              if (!same()) return stale();
              report(t("无法确认所选块，请重新选择", "Could not verify the selected blocks. Select them again.") +
                (previous ? t("。已保留原标记", " The previous selection is still marked.") : ""), true);
            }
            return;
          }
          if (!previous) return;
          if (!moving) {
            const result = await revise(previous.mark, ctx, kind, host.post);
            if (result === "source") {
              if (active() && source === previous && token === pass()) return invalidSource();
              return stale();
            }
            if (!same()) return stale();
            if (result === "empty") {
              setSource();
              return report(t("已取消全部移动标记", "Cleared all move marks."));
            }
            if (result === "incomplete") {
              return report(t("请在同一编辑器中加载全部源块后重试，已保留原标记",
                "Load all source blocks in the same editor and try again. The previous selection is still marked."), true);
            }
            if (result === "invalid") {
              const verb = kind === "add" ? t("追加", "add") : t("移除", "remove");
              return report(t(`无法${verb}所选块，已保留原标记`,
                `Could not ${verb} the selected blocks. The previous selection is still marked.`), true);
            }
            if (kind === "remove") return marked(result, t("已移除，剩余 ", "Unmarked the selection. Still marking "));
            const replaced = previous.mark.ids.some(id => !result.ids.includes(id));
            return marked(result, replaced
              ? t("已替换重叠的列表标记，现有 ", "Replaced overlapping list marks. Now marking ")
              : t("已追加，现有 ", "Added the selection. Now marking "));
          }
          const result = await place(previous.mark, ctx, kind, host.post, () => {
            if (submitted || !same()) return false;
            notifySuccess = host.options().toast;
            setSource();
            submitted = true;
            return true;
          });
          if (submitted) {
            if (result !== "moved") return uncertain();
            if (notifySuccess) {
              report(t(`已将 ${selectedCount(n)}移到目标块${kind === "before" ? "前" : "后"}`,
                `Moved ${selectedCount(n)} ${kind === "before" ? "before" : "after"} the target block.`));
            }
            return;
          }
          if (!active() || token !== pass() || result === "unavailable") return stale();
          if (result === "target") return report(t("此处无法移动，已保留标记，请换个位置",
            "Cannot move here. Your selection is still marked. Choose another position."), true);
          invalidSource();
        });
      } catch {
        if (submitted) uncertain();
        else if (active()) report(t("无法开始操作，请检查其他窗口是否正在验证或移动",
          "Could not start. Check whether another window is verifying or moving blocks."), true);
      } finally {
        clearTimeout(timer);
        busy = undefined;
        if (host.current()) host.refresh();
      }
    };
    if (!previous) return [{ label: t("标记为移动源", "Mark for moving"), click: () => void perform("capture") }];
    const items: Action[] = [];
    const sameDocument = original.root === previous.mark.root && original.notebook === previous.mark.notebook;
    const markedIds = new Set(previous.mark.ids);
    const selected = sameDocument && original.ids.every(id => markedIds.has(id));
    const type = ctx.blocks[0]!.dataset.type;
    const item = type === "NodeListItem";
    const list = type === "NodeList";
    const listSource = previous.mark.nested || previous.mark.item;
    const wholeListTarget = list && (listSource || ctx.blocks[0]!.parentElement !== ctx.protyle.wysiwyg.element);
    if (!multiple && !selected && (!item || previous.mark.item) && !wholeListTarget) {
      items.push(
        { label: t(`移动到此块前（${n}）`, `Move before this block (${n})`), click: () => void perform("before") },
        { label: folded ? t(`移动到折叠章节后（${n}）`, `Move after folded section (${n})`)
          : t(`移动到此块后（${n}）`, `Move after this block (${n})`), click: () => void perform("after") },
      );
    }
    if (selected) {
      items.push({ label: t("从移动源移除", "Remove from marked blocks"), click: () => void perform("remove") });
    } else if (sameDocument && (previous.mark.item === item || nonOverlapping(previous.mark.ids, ctx).size === 0)) {
      items.push({ label: t("追加到移动源", "Add to marked blocks"), click: () => void perform("add") });
    }
    items.push({
      label: multiple || selected ? t(`取消标记（${n}）`, `Clear mark (${n})`) : t("取消标记", "Clear mark"),
      click() {
        if (used || busy || !same()) return stale();
        setSource();
        report(t("已取消移动标记", "Cleared the move mark."));
      },
    }, {
      label: multiple ? t("改为标记所选块", "Mark selected blocks instead") : t("改为标记此块", "Mark this block instead"),
      click: () => void perform("capture"),
    });
    return items;
  }
  function repaint() {
    if (!source) return;
    pass();
    if (source) host.showSource(source.mark.ids);
  }
  return { menu, check, state, repaint, clear: () => setSource(), busy: () => busy, passed: () => !!pass() };
}
