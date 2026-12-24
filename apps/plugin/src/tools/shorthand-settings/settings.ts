import { locale, t } from "../../locale";
import { normalize, type Destination, type Store } from "./destination";

interface Desktop extends Store {
  session(): AbortSignal | undefined;
  dailyPath(notebook: string): Promise<string | undefined>;
  save(destination: Destination): Promise<void>;
}

// Illustrate a small subset of Go date layouts without executing templates.
function preview(notebook: string, path: string) {
  if (!notebook) return t("请选择目标笔记本。", "Choose a notebook.");
  if (!path) return notebook + t(" · 每条速记单独建文档。", " · One document per note.");
  const today = new Date();
  const digits: Record<string, string> = {
    "2006": String(today.getFullYear()),
    "01": String(today.getMonth() + 1).padStart(2, "0"),
    "02": String(today.getDate()).padStart(2, "0"),
  };
  const example = path.replace(/\{\{\s*now\s*\|\s*date\s+"((?:2006|01|02|[./ 年月日_-])+)"\s*\}\}/g,
    (_, layout: string) => layout.replace(/2006|01|02/g, part => digits[part]!));
  if (example.includes("{{") || example.includes("}}")) {
    return notebook + t(" · 此模板暂不支持预览，请以手机导入结果为准。", " · Preview unavailable for this template. Check the imported note on your phone.");
  }
  return notebook + " / " + example.replace(/^\/+/, "");
}

export function createSettings(host: Desktop) {
  const form = document.createElement("form");
  form.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0";
  form.innerHTML = `
    <label class="fn__flex" style="align-items:center;gap:12px">
      <strong>${t("目标笔记本", "Notebook")}</strong>
      <select class="b3-select fn__flex-1" aria-label="${t("闪念速记笔记本", "Quick note notebook")}" style="min-width:0"></select>
    </label>
    <div class="fn__flex" style="align-items:center;justify-content:space-between">
      <strong>${t("保存路径", "Save path")}</strong>
      <button class="b3-button b3-button--text" type="button">${t("填入日记路径", "Use Daily Note path")}</button>
    </div>
    <input class="b3-text-field fn__block" aria-label="${t("闪念速记存放路径", "Quick note path")}" spellcheck="false"
      placeholder="${t("输入存放路径，留空则每条速记单独建文档", "Enter a path or leave blank for a separate document per note")}">
    <div class="b3-label__text">${t("日记按导入日期归档，不套用正文模板。留空或模板解析失败时，每条速记会单独建文档。可修改路径后重新保存。", "Daily notes use the import date without applying a content template. A blank or invalid path creates a separate document for each note. You can edit the path and save again.")}</div>
    <div style="padding:12px;background:var(--b3-theme-surface);border-radius:6px">
      <strong>${t("今日路径示例", "Today’s path preview")}</strong>
      <div class="b3-label__text" data-preview style="overflow-wrap:anywhere"></div>
    </div>
    <div class="fn__flex" style="align-items:center;gap:12px">
      <div class="fn__flex-1">
        <strong>${t("最近保存", "Last saved")}</strong>
        <div class="b3-label__text" data-saved></div>
        <output class="b3-label__text fn__block" role="status"></output>
      </div>
      <button class="b3-button" type="submit">${t("保存设置", "Save settings")}</button>
    </div>`;
  const notebook = form.querySelector("select")!;
  const path = form.querySelector("input")!;
  const copy = form.querySelector<HTMLButtonElement>("[type=button]")!;
  const save = form.querySelector<HTMLButtonElement>("[type=submit]")!;
  const status = form.querySelector("output")!;
  const example = form.querySelector("[data-preview]")!;
  const lastSaved = form.querySelector("[data-saved]")!;
  let saved: Destination | undefined;
  let pending: Destination | undefined;
  let busy = true;

  function refresh() {
    form.setAttribute("aria-busy", String(busy));
    example.textContent = preview(notebook.value ? notebook.selectedOptions[0]!.text : "", normalize(path.value));
    notebook.disabled = busy;
    path.disabled = busy;
    copy.disabled = busy || !notebook.value;
    save.disabled = copy.disabled || (notebook.value === saved?.notebook && normalize(path.value) === saved.path);
  }

  function restore() {
    notebook.value = saved?.notebook ?? "";
    if (notebook.selectedIndex < 0) notebook.selectedIndex = 0;
    path.value = saved?.path ?? "";
    lastSaved.textContent = !saved ? t("尚未保存", "Not saved yet") : saved.savedAt === undefined ?
      t("已保存，时间未知", "Saved, time unknown") : new Date(saved.savedAt).toLocaleString(locale);
    refresh();
  }

  form.onreset = event => {
    event.preventDefault();
    if (busy || !host.session()) return;
    restore();
    status.value = t("已重置草稿，未更改手机设置。", "Draft reset. Phone settings are unchanged.");
  };

  async function load() {
    status.value = t("正在读取设置…", "Loading settings…");
    refresh();
    try {
      const [current, choices] = await Promise.all([host.read(), host.notebooks()]);
      saved = current;
      const available = choices.find(item => item.id === current?.notebook);
      const placeholder = current && !available ? t("原笔记本不可用，请重新选择", "Notebook unavailable. Choose another.") : t("选择笔记本", "Choose a notebook");
      notebook.add(new Option(placeholder, ""));
      const names = choices.map(item => item.name);
      for (const { name, id } of choices) {
        notebook.add(new Option(names.indexOf(name) === names.lastIndexOf(name) ? name : name + " · " + id, id));
      }
      busy = false;
      restore();
      status.value = !choices.length ? t("请打开非加密笔记本后重新打开设置。", "Open an unencrypted notebook, then reopen settings.") :
        current ? t("显示电脑上次保存的设置。", "Showing the last settings saved on desktop.") : t("尚未配置，手机保留原设置。", "No settings saved yet. Your phone keeps its current settings.");
    } catch {
      form.setAttribute("aria-busy", "false");
      status.value = t("读取失败，请重新打开设置重试。", "Could not load settings. Reopen settings to try again.");
    }
  }

  form.oninput = () => {
    status.value = "";
    refresh();
  };
  copy.onclick = async () => {
    const session = host.session();
    if (copy.disabled || !session || !form.isConnected) return;
    busy = true;
    refresh();
    status.value = t("正在读取日记路径…", "Loading the Daily Note path…");
    try {
      const template = await host.dailyPath(notebook.value);
      session.throwIfAborted();
      if (template) {
        path.value = template;
        status.value = t("已填入当前日记路径，后续变更需重新填入。", "Daily Note path copied. Copy it again if the path changes.");
      } else {
        status.value = t("未找到可复制的普通日记路径，请手动填写。", "No standard Daily Note path found. Enter one manually.");
      }
    } catch {
      status.value = t("读取日记路径失败，请重试或手动填写。", "Could not load the Daily Note path. Try again or enter it manually.");
    } finally {
      busy = false;
      refresh();
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const session = host.session();
    if (save.disabled || !session || !form.isConnected) return;
    busy = true;
    refresh();
    status.value = t("正在保存…", "Saving…");
    try {
      const value = normalize(path.value);
      if (!pending || pending.notebook !== notebook.value || pending.path !== value) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const revision = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
        pending = { notebook: notebook.value, path: value, revision, savedAt: Date.now() };
      }
      if (!(await host.notebooks()).some(item => item.id === pending?.notebook)) {
        status.value = t("笔记本已不可用，请重新打开设置选择。", "Notebook unavailable. Reopen settings and choose another.");
        return;
      }
      session.throwIfAborted();
      await host.save(pending);
      saved = pending;
      pending = undefined;
      notebook.options[0]!.text = t("选择笔记本", "Choose a notebook");
      restore();
      status.value = t("已保存到电脑。手机启用插件并同步插件数据后生效。", "Saved on desktop. Enable the plugin on your phone and sync plugin data to apply.");
    } catch {
      status.value = t("未能确认保存，请重试。", "Could not confirm the save. Please try again.");
    } finally {
      busy = false;
      refresh();
    }
  };
  void load();
  return form;
}
