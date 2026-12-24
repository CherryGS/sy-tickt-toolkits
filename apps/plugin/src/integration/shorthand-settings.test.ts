// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { Plugin } from "siyuan";
import { connectShorthandSettings } from "./shorthand-settings";

const notebook = "20261221091011-abcdefg";
const book = { id: notebook, name: "<Work>", encrypted: false, closed: false };
const path = '/daily/{{now | date "2006-01-02"}}';
const destination = { notebook, path, revision: "a".repeat(32) };
const ok = (data: unknown) => ({ code: 0, data });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function fixture(frontend: "desktop" | "mobile", backend = frontend === "desktop" ? "windows" : "android") {
  const config = { readonly: false, fileTree: { sort: 2, shorthandSavePath: "/original" } };
  vi.stubGlobal("siyuan", { config, isPublish: false });
  const state = {
    record: { code: 404 } as unknown, receipt: null as unknown, target: undefined as unknown,
    books: [book], confirmed: true,
  };
  const saveData = vi.fn(async (_file: string, value: unknown) => {
    state.record = value;
    return { code: 0 };
  });
  const writes: unknown[] = [];
  const post = vi.fn(async (url: string, body: { val?: unknown }) => {
    switch (url) {
      case "/api/file/getFile": return state.record;
      case "/api/notebook/lsNotebooks": return ok({ notebooks: state.books });
      case "/api/notebook/getNotebookConf":
        return ok({ box: notebook, conf: { dailyNoteSavePath: path, dailyNoteTarget: state.target } });
      case "/api/storage/getLocalStorageVal": return ok(state.receipt);
      case "/api/storage/setLocalStorageVal": state.receipt = body.val; return ok(null);
      case "/api/setting/setFiletree": writes.push(body); return ok(state.confirmed ? body : {});
      default: throw new Error(url);
    }
  });
  const showMessage = vi.fn();
  let open!: () => HTMLElement;
  const setting = { addItem(item: { createActionElement(): HTMLElement }) { open = item.createActionElement; } };
  function connect(connectTool = connectShorthandSettings) {
    const tool = connectTool({ name: "test", saveData, setting } as unknown as Plugin, {
      getBackend: () => backend, getFrontend: () => frontend, fetchSyncPost: post, showMessage,
    } as unknown as Parameters<typeof connectShorthandSettings>[1]);
    tool?.enable(true);
    return tool;
  }
  async function settings() {
    const form = open();
    document.body.replaceChildren(form);
    await tick();
    return {
      select: form.querySelector("select")!, input: form.querySelector("input")!,
      copy: form.querySelector<HTMLButtonElement>("[type=button]")!,
      save: form.querySelector<HTMLButtonElement>("[type=submit]")!,
      status: form.querySelector("output")!,
      preview: form.querySelector("[data-preview]")!,
      saved: form.querySelector("[data-saved]")!,
      reset: () => form.querySelector("form")!.reset(),
    };
  }
  return { config, state, writes, connect, settings, saveData, showMessage, post };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("publishes an explicit desktop edit, reuses the identity on retry and reloads without resending", async () => {
  const f = fixture("desktop");
  f.state.books.push({ ...book, closed: true }, { ...book, encrypted: true }, { ...book, id: "20210808180117-czj9bvb" });
  expect(f.connect()?.apply).toBeUndefined();
  const { select, input, copy, save, status } = await f.settings();
  expect(select.options).toHaveLength(2);
  expect(select.options[1]?.text).toBe("<Work>");
  expect(save.disabled).toBe(true);
  select.value = notebook;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  copy.click();
  await tick();
  expect(input.value).toBe(path);
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  expect(input.form!.querySelector("[data-preview]")!.textContent).toBe(
    `<Work> / daily/${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
  expect(f.saveData).not.toHaveBeenCalled();
  f.saveData.mockRejectedValueOnce(new Error("Unconfirmed"));
  save.click();
  save.click();
  await tick();
  expect(status.value).toContain("重试");
  save.click();
  await tick();
  expect(f.saveData).toHaveBeenCalledTimes(2);
  expect(f.saveData.mock.calls[0]).toEqual(f.saveData.mock.calls[1]);
  expect(f.saveData).toHaveBeenCalledWith("shorthand.json", {
    notebook, path, revision: expect.stringMatching(/^[a-f0-9]{32}$/), savedAt: expect.any(Number),
  });
  const reopened = await f.settings();
  expect(reopened.saved.textContent).toBe(new Date((f.state.record as { savedAt: number }).savedAt).toLocaleString("zh-CN"));
  expect(reopened.input.value).toBe(path);
  expect(reopened.save.disabled).toBe(true);
  expect(f.writes).toEqual([]);
});

it("illustrates only supported templates as text and restores the pair last confirmed in this draft", async () => {
  const f = fixture("desktop");
  const second = { ...book, name: "<img>", id: "20261221091012-abcdefg" };
  f.state.books.push(second);
  f.state.record = destination;
  f.connect();
  const form = await f.settings();
  const edit = (value: string) => {
    form.input.value = value;
    form.input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  expect(form.saved.textContent).toContain("时间未知");
  form.select.value = second.id;
  edit('/{{ now | date "2006/01/02" }}');
  expect(form.preview.textContent).toMatch(/^<img> \/ \d{4}\/\d\d\/\d\d$/);
  expect(form.preview.children).toHaveLength(0);
  edit('/{{now | date "15:04"}}');
  expect(form.preview.textContent).toContain("不支持预览");
  edit('/{{get "a"}}');
  expect(form.preview.textContent).toContain("不支持预览");
  form.reset();
  expect(form.select.value).toBe(notebook);
  expect(form.input.value).toBe(path);
  expect(f.saveData).not.toHaveBeenCalled();
  form.select.value = second.id;
  edit("notes");
  form.save.click();
  form.reset();
  await tick();
  expect(form.input.value).toBe("/notes");
  edit("");
  expect(form.preview.textContent).toContain("每条速记单独建文档");
  form.reset();
  expect(form.select.value).toBe(second.id);
  expect(form.input.value).toBe("/notes");
  expect(form.save.disabled).toBe(true);
  expect(f.saveData).toHaveBeenCalledOnce();
  expect(f.state.receipt).toBeNull();
});

it("resets to unconfigured without publishing or losing an unconfirmed retry identity", async () => {
  const f = fixture("desktop");
  f.connect();
  const form = await f.settings();
  f.saveData.mockRejectedValueOnce(new Error());
  for (let i = 0; i < 2; i++) {
    form.select.value = notebook;
    form.input.value = "/new";
    form.input.dispatchEvent(new Event("input", { bubbles: true }));
    form.save.click();
    await tick();
    if (i === 0) {
      form.reset();
      expect(form.select.value).toBe("");
      expect(form.input.value).toBe("");
      expect(form.save.disabled).toBe(true);
      expect(f.saveData).toHaveBeenCalledOnce();
    }
  }
  expect(f.saveData.mock.calls[0]).toEqual(f.saveData.mock.calls[1]);
});

it("preserves drafts for structured daily targets and never substitutes an unavailable notebook", async () => {
  const f = fixture("desktop");
  f.state.record = { ...destination, path: "/notes" };
  f.state.target = { notebook: "elsewhere" };
  f.connect();
  const form = await f.settings();
  form.copy.click();
  await tick();
  expect(form.input.value).toBe("/notes");
  expect(form.status.value).toContain("手动填写");
  f.state.books = [];
  const reopened = await f.settings();
  expect(reopened.select.value).toBe("");
  expect(reopened.save.disabled).toBe(true);
  expect(f.saveData).not.toHaveBeenCalled();
});

it("applies only the two native fields once and honors later local edits until a new save", async () => {
  const f = fixture("mobile");
  const apply = f.connect()!.apply!;
  await apply();
  expect(f.writes).toEqual([]);
  f.state.record = destination;
  await apply();
  expect(f.writes).toEqual([{ shorthandSaveBox: notebook, shorthandSavePath: path }]);
  expect(f.state.receipt).toBe(destination.revision);
  expect(f.showMessage).toHaveBeenCalledWith(expect.stringContaining("&lt;Work&gt;"), 5000, "info");
  f.config.fileTree.shorthandSavePath = "/manual";
  await f.connect()!.apply!();
  expect(f.config.fileTree.shorthandSavePath).toBe("/manual");
  f.state.record = { ...destination, path: "", revision: "b".repeat(32), savedAt: Date.now() };
  await apply();
  expect(f.writes).toHaveLength(2);
  expect(f.config.fileTree).toEqual({ sort: 2, shorthandSaveBox: notebook, shorthandSavePath: "" });
});

it("skips malformed and ineligible destinations and retries an unconfirmed kernel write", async () => {
  const f = fixture("mobile", "ios");
  const apply = f.connect()!.apply!;
  f.state.record = { ...destination, path: null };
  await apply();
  f.state.record = { ...destination, savedAt: "invalid" };
  await apply();
  expect(f.writes).toHaveLength(0);
  f.state.record = destination;
  f.state.books = [{ ...book, closed: true }];
  await apply();
  expect(f.writes).toEqual([]);
  f.state.books = [book];
  f.state.confirmed = false;
  await apply();
  expect(f.state.receipt).toBeNull();
  expect(f.showMessage).toHaveBeenLastCalledWith(expect.any(String), 5000, "error");
  f.state.confirmed = true;
  await apply();
  expect(f.state.receipt).toBe(destination.revision);
});

it("leaves read-only sessions, published views and mobile browsers of desktop kernels alone", () => {
  const f = fixture("mobile", "harmony");
  f.config.readonly = true;
  expect(f.connect()).toBeUndefined();
  f.config.readonly = false;
  window.siyuan.isPublish = true;
  expect(f.connect()).toBeUndefined();
  expect(f.post).not.toHaveBeenCalled();
  expect(fixture("mobile", "windows").connect()).toBeUndefined();
});
it("shows English labels without translating notebook names or path templates", async () => {
  vi.resetModules();
  vi.stubGlobal("siyuan", { config: { lang: "en" } });
  try {
    const { connectShorthandSettings } = await import("./shorthand-settings");
    const f = fixture("desktop");
    f.state.books[0] = { ...book, name: "工作笔记" };
    f.state.record = { ...destination, path: "/日记" + path };
    f.connect(connectShorthandSettings);
    const form = await f.settings();
    expect(form.save.textContent).toBe("Save settings");
    expect(form.select.selectedOptions[0]!.text).toBe("工作笔记");
    expect(form.input.value).toBe("/日记" + path);
  } finally {
    vi.resetModules();
  }
});
