import { normalize, type Destination, type Store } from "./destination";

interface Desktop extends Store {
  session(): AbortSignal | undefined;
  dailyPath(notebook: string): Promise<string | undefined>;
  save(destination: Destination): Promise<void>;
}

// Illustrate a small subset of Go date layouts without executing templates.
function preview(notebook: string, path: string) {
  if (!notebook) return "请选择目标笔记本。";
  if (!path) return notebook + " · 每条速记单独建文档。";
  const today = new Date();
  const digits: Record<string, string> = {
    "2006": String(today.getFullYear()),
    "01": String(today.getMonth() + 1).padStart(2, "0"),
    "02": String(today.getDate()).padStart(2, "0"),
  };
  const example = path.replace(/\{\{\s*now\s*\|\s*date\s+"((?:2006|01|02|[./ 年月日_-])+)"\s*\}\}/g,
    (_, layout: string) => layout.replace(/2006|01|02/g, part => digits[part]!));
  if (example.includes("{{") || example.includes("}}")) {
    return notebook + " · 此模板暂不支持预览，请以手机导入结果为准。";
  }
  return notebook + " / " + example.replace(/^\/+/, "");
}

export function createSettings(host: Desktop) {
  const form = document.createElement("form");
  form.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0";
  form.innerHTML = `
    <label class="fn__flex" style="align-items:center;gap:12px">
      <strong>目标笔记本</strong>
      <select class="b3-select fn__flex-1" aria-label="闪念速记笔记本" style="min-width:0"></select>
    </label>
    <div class="fn__flex" style="align-items:center;justify-content:space-between">
      <strong>保存路径</strong>
      <button class="b3-button b3-button--text" type="button">填入日记路径</button>
    </div>
    <input class="b3-text-field fn__block" aria-label="闪念速记存放路径" spellcheck="false"
      placeholder="输入存放路径，留空则每条速记单独建文档">
    <div class="b3-label__text">日记按导入日期归档，不套用正文模板。留空或模板解析失败时，每条速记会单独建文档。可修改路径后重新保存。</div>
    <div style="padding:12px;background:var(--b3-theme-surface);border-radius:6px">
      <strong>今日路径示例</strong>
      <div class="b3-label__text" data-preview style="overflow-wrap:anywhere"></div>
    </div>
    <div class="fn__flex" style="align-items:center;gap:12px">
      <div class="fn__flex-1">
        <strong>最近保存</strong>
        <div class="b3-label__text" data-saved></div>
        <output class="b3-label__text fn__block" role="status"></output>
      </div>
      <button class="b3-button" type="submit">保存设置</button>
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
    lastSaved.textContent = !saved ? "尚未保存" : saved.savedAt === undefined ?
      "已保存，时间未知" : new Date(saved.savedAt).toLocaleString();
    refresh();
  }

  form.onreset = event => {
    event.preventDefault();
    if (busy || !host.session()) return;
    restore();
    status.value = "已重置草稿，未更改手机设置。";
  };

  async function load() {
    status.value = "正在读取设置…";
    refresh();
    try {
      const [current, choices] = await Promise.all([host.read(), host.notebooks()]);
      saved = current;
      const available = choices.find(item => item.id === current?.notebook);
      const placeholder = current && !available ? "原笔记本不可用，请重新选择" : "选择笔记本";
      notebook.add(new Option(placeholder, ""));
      const names = choices.map(item => item.name);
      for (const { name, id } of choices) {
        notebook.add(new Option(names.indexOf(name) === names.lastIndexOf(name) ? name : name + " · " + id, id));
      }
      busy = false;
      restore();
      status.value = !choices.length ? "请打开非加密笔记本后重新打开设置。" :
        current ? "显示电脑上次保存的设置。" : "尚未配置，手机保留原设置。";
    } catch {
      form.setAttribute("aria-busy", "false");
      status.value = "读取失败，请重新打开设置重试。";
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
    status.value = "正在读取日记路径…";
    try {
      const template = await host.dailyPath(notebook.value);
      session.throwIfAborted();
      if (template) {
        path.value = template;
        status.value = "已填入当前日记路径，后续变更需重新填入。";
      } else {
        status.value = "未找到可复制的普通日记路径，请手动填写。";
      }
    } catch {
      status.value = "读取日记路径失败，请重试或手动填写。";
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
    status.value = "正在保存…";
    try {
      const value = normalize(path.value);
      if (!pending || pending.notebook !== notebook.value || pending.path !== value) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const revision = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
        pending = { notebook: notebook.value, path: value, revision, savedAt: Date.now() };
      }
      if (!(await host.notebooks()).some(item => item.id === pending?.notebook)) {
        status.value = "笔记本已不可用，请重新打开设置选择。";
        return;
      }
      session.throwIfAborted();
      await host.save(pending);
      saved = pending;
      pending = undefined;
      notebook.options[0]!.text = "选择笔记本";
      restore();
      status.value = "已保存到电脑。手机启用插件并同步插件数据后生效。";
    } catch {
      status.value = "未能确认保存，请重试。";
    } finally {
      busy = false;
      refresh();
    }
  };
  void load();
  return form;
}
