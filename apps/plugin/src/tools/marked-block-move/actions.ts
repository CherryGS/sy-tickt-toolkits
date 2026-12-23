import { capture, place, type Context, type Mark, type Post } from "./engine";
import { identify, type Selection } from "./evidence";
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

export type Action = { label: string; click?: () => void; disabled?: boolean };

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
    if (busy === "verify") return "正在验证，请稍候…";
    if (!host.key()) return "无法确认桌面与内核版本，块移动已停用";
    if (token) return "验证通过，可在块菜单中标记移动源";
    try {
      const record = host.store.read();
      if (record && record.key !== host.key()) return "版本或验证规则已变化，请重新验证";
      if (record?.status === "failed") return "验证失败，块移动已停用。" + (record.reason ?? "");
      if (record?.status === "pending") return "验证尚未完成。如已中断，请重新验证";
      return "尚未验证，块移动已停用";
    } catch { return "验证记录不可读，请重新验证"; }
  }

  async function check() {
    const activation = host.activation();
    if (busy || !activation || !host.current()) return;
    busy = "verify";
    host.refresh();
    try {
      await verify(host.store, host.key, host.check,
        () => host.current() && !activation.aborted && activation === host.activation(), () => setSource());
      report("块移动验证通过，请在块菜单中标记移动源");
    } catch (e) {
      report("块移动验证未通过。" + (e instanceof Error ? e.message : "请稍后重试"), true);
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
    if (busy === "move") return [{ label: "正在处理块移动…", disabled: true }];
    if (busy || !token) return [{
      label: busy ? "块移动验证中…" : "块移动需验证…",
      click() { if (active()) host.settings(); },
    }];
    const previous = source;
    const opened = generation;
    const n = previous?.mark.ids.length;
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
        report("块移动需重新验证，验证通过后请重新标记", true);
      } else report("菜单已过期，请重新打开块菜单", true);
    }

    let used = false;
    const perform = async (kind: "capture" | "before" | "after") => {
      if (used || busy || !same()) return stale();
      used = true;
      busy = "move";
      host.refresh();
      let submitted = false;
      let notifySuccess = true;
      const uncertain = () => report("移动结果未确认，标记已清除，请先检查原位置和目标位置", true);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        if (kind !== "capture" && previous) {
          const cross = previous.mark.root !== original.root;
          const mode = host.options().confirm;
          if (mode === "always" || (cross && mode === "cross")) {
            const side = kind === "before" ? "目标块前" : folded ? "折叠章节后" : "目标块后";
            const question = `将 ${n} 个选中块移到${cross ? "另一文档的" : ""}${side}？`;
            // Never hold the device lock while the user considers a move.
            const accepted = await host.confirm(question, activation);
            if (!same()) return stale();
            if (!accepted) return;
          }
        }
        timer = setTimeout(() => {
          if (submitted || active()) report(kind === "capture" ? "正在核对源块…" : "正在处理块移动…");
        }, 1000);
        await host.store.exclusive(async () => {
          if (!same()) return stale();
          if (kind === "capture") {
            try {
              const mark = await capture(ctx, host.post);
              if (!same()) return stale();
              setSource({ mark, pass: token });
              const extra = (mark.folded ? "，折叠内容将一起移动" : "") + (mark.nested ? "，子项将一起移动" : "");
              report((previous ? "已改为标记 " : "已标记 ") + mark.ids.length + " 个选中块" + extra + "，请在目标块菜单中选择位置");
            } catch {
              if (!same()) return stale();
              report("无法确认所选块，请重新选择" + (previous ? "。已保留原标记" : ""), true);
            }
            return;
          }
          if (!previous) return;
          const result = await place(previous.mark, ctx, kind, host.post, () => {
            if (submitted || !same()) return false;
            notifySuccess = host.options().toast;
            setSource();
            submitted = true;
            return true;
          });
          if (submitted) {
            if (result !== "moved") return uncertain();
            if (notifySuccess) report("已将 " + n + " 个选中块移到目标块" + (kind === "before" ? "前" : "后"));
            return;
          }
          if (!active() || token !== pass() || result === "unavailable") return stale();
          if (result === "target") return report("此处无法移动，已保留标记，请换个位置", true);
          setSource();
          report("源块已变化或无法核实，请重新标记", true);
        });
      } catch {
        if (submitted) uncertain();
        else if (active()) report("无法开始操作，请检查其他窗口是否正在验证或移动", true);
      } finally {
        clearTimeout(timer);
        busy = undefined;
        if (host.current()) host.refresh();
      }
    };
    if (!previous) return [{ label: "标记为移动源", click: () => void perform("capture") }];
    const items: Action[] = [];
    if (!multiple) {
      items.push(
        { label: "移动到此块前（" + n + "）", click: () => void perform("before") },
        { label: (folded ? "移动到折叠章节后" : "移动到此块后") + "（" + n + "）", click: () => void perform("after") },
      );
    }
    items.push({
      label: multiple ? "取消标记（" + n + "）" : "取消标记",
      click() {
        if (used || busy || !same()) return stale();
        setSource();
        report("已取消移动标记");
      },
    }, { label: multiple ? "改为标记所选块" : "改为标记此块", click: () => void perform("capture") });
    return items;
  }
  function repaint() {
    if (!source) return;
    pass();
    if (source) host.showSource(source.mark.ids);
  }
  return { menu, check, state, repaint, clear: () => setSource(), busy: () => busy, passed: () => !!pass() };
}
