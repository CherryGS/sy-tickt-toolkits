import { normalize, type Destination, type Store } from "./destination";

interface Desktop extends Store {
  session(): AbortSignal | undefined;
  dailyPath(notebook: string): Promise<string | undefined>;
  save(destination: Destination): Promise<void>;
}

export function createSettings(host: Desktop) {
  const form = document.createElement("form");
  form.innerHTML = `
    <div class="fn__flex">
      <select class="b3-select fn__flex-1" aria-label="闪念速记笔记本"></select>
      <span class="fn__space"></span>
      <button class="b3-button b3-button--outline" type="button">填入日记路径</button>
    </div>
    <div class="fn__hr"></div>
    <input class="b3-text-field fn__block" aria-label="闪念速记存放路径" spellcheck="false"
      placeholder="输入存放路径，留空则每条速记单独建文档">
    <div class="b3-label__text">日记按导入日期归档，不套用正文模板。<br>留空或模板解析失败时，每条速记会单独建文档。可修改路径后重新保存。</div>
    <div class="fn__hr"></div>
    <div class="fn__flex fn__flex-center">
      <output class="fn__flex-1 b3-label__text" role="status"></output>
      <span class="fn__space"></span>
      <button class="b3-button" type="submit">保存设置</button>
    </div>`;
  const notebook = form.querySelector("select")!;
  const path = form.querySelector("input")!;
  const copy = form.querySelector<HTMLButtonElement>("[type=button]")!;
  const save = form.querySelector<HTMLButtonElement>("[type=submit]")!;
  const status = form.querySelector("output")!;
  let saved: Destination | undefined;
  let pending: Destination | undefined;
  let busy = true;

  function refresh() {
    notebook.disabled = busy;
    path.disabled = busy;
    copy.disabled = busy || !notebook.value;
    save.disabled = copy.disabled || (notebook.value === saved?.notebook && normalize(path.value) === saved.path);
  }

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
      notebook.value = available?.id ?? "";
      path.value = current?.path ?? "";
      busy = false;
      refresh();
      status.value = !choices.length ? "请打开非加密笔记本后重新打开设置。" :
        current ? "显示电脑上次保存的设置。" : "尚未配置，手机保留原设置。";
    } catch {
      status.value = "读取失败，请重新打开设置重试。";
    }
  }

  form.oninput = () => {
    status.value = "";
    refresh();
  };
  copy.onclick = async () => {
    busy = true;
    refresh();
    status.value = "正在读取日记路径…";
    try {
      const template = await host.dailyPath(notebook.value);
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
    if (save.disabled || !session) return;
    busy = true;
    refresh();
    status.value = "正在保存…";
    try {
      const value = normalize(path.value);
      if (!pending || pending.notebook !== notebook.value || pending.path !== value) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const revision = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
        pending = { notebook: notebook.value, path: value, revision };
      }
      if (!(await host.notebooks()).some(item => item.id === pending?.notebook)) {
        status.value = "笔记本已不可用，请重新打开设置选择。";
        return;
      }
      session.throwIfAborted();
      await host.save(pending);
      saved = pending;
      pending = undefined;
      path.value = saved.path;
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
