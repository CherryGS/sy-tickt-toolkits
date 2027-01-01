// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { readFileSync } from "node:fs";
import { attribute } from "../../tools/page-bookmarks";
import { blockMenu } from "../block-menu";
import { connectPageBookmarks } from "./index";

const root = "20261212000000-aaaaaaa";
const id = "20261212000000-bbbbbbb";
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function fixture() {
  vi.stubGlobal("siyuan", { config: { readonly: false } });
  document.body.innerHTML = `<div data-type="wnd"><div class="protyle">
    <article class="protyle-wysiwyg" tabindex="0" contenteditable="true">
    <section data-type="NodeParagraph" data-node-id="${id}" bookmark="Native" name="Named">
      <div contenteditable="true">Text</div></section></article></div></div>`;
  const body = document.querySelector("article")!;
  const block = document.querySelector("section")!;
  const ed = {
    block: { rootID: root }, element: body.parentElement, options: {}, disabled: false,
    model: { parent: { headElement: Object.assign(document.createElement("div"), { className: "item--focus" }) } }, wysiwyg: { element: body },
  };
  const editor = ed as unknown as SiYuan.IProtyle;
  const on = vi.fn();
  const addCommand = vi.fn<(command: SiYuan.ICommand) => void>();
  const plugin = { eventBus: { on, off: vi.fn() }, addCommand } as unknown as SiYuan.Plugin;
  const state = { rootID: root, value: null as string | null };
  const writes = vi.fn();
  const fetchSyncPost = vi.fn(async (url: string, params: { attrs: Record<string, string | null> }) => {
    if (url.endsWith("/getBlockInfo")) return { code: 0, data: state };
    if (url.endsWith("/getBlockAttrs")) return { code: 0, data: { [attribute]: state.value } };
    if (!url.endsWith("/setBlockAttrs")) throw Error(url);
    writes(params);
    state.value = params.attrs[attribute]!;
    return { code: 0 };
  });
  const showMessage = vi.fn();
  let confirm: (value: string) => void;
  const openInputDialog = vi.fn((options: Parameters<typeof SiYuan.openInputDialog>[0]) => {
    const dialog = { destroy: options.destroyCallback } as SiYuan.Dialog;
    confirm = value => options.onConfirm(value, dialog);
    return dialog;
  });
  const enable = connectPageBookmarks(plugin, {
    getFrontend: () => "desktop", getAllEditor: () => [{ protyle: editor }], fetchSyncPost, openInputDialog, showMessage,
  } as unknown as typeof SiYuan, blockMenu(plugin))!;
  enable(true);
  function menu(blockElements = [block]) {
    const items: { submenu: { click(): void; label: string }[] }[] = [];
    on.mock.calls.at(-1)![1]({ detail: { menu: { addItem: (item: typeof items[number]) => items.push(item) },
      protyle: editor, blockElements } });
    return items[0]?.submenu ?? [];
  }
  function shortcut() {
    addCommand.mock.calls[0]![0].editorCallback!(editor);
  }
  return { ed, body, block, state, menu, writes, showMessage, shortcut, enable, openInputDialog, confirm: (v: string) => confirm(v) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("yields the marker to SiYuan selection and jump feedback on paragraphs and headings", () => {
  const f = fixture();
  const marker = readFileSync("src/tools/page-bookmarks/marker.css", "utf8");
  const selector = marker.slice(marker.indexOf("[data-type="), marker.indexOf("{")).trim();
  f.block.setAttribute(attribute, "1");
  for (const type of ["NodeParagraph", "NodeHeading"]) {
    f.block.dataset.type = type;
    expect(f.block.matches(selector)).toBe(true);
    for (const state of ["select", "select-mode", "hl"]) {
      f.block.className = "protyle-wysiwyg--" + state;
      expect(f.block.matches(selector)).toBe(false);
      f.block.className = "";
      expect(f.block.matches(selector)).toBe(true);
    }
  }
  f.enable(false);
});

it("edits just the bookmark and rejects stale dialog or menu actions", async () => {
  const f = fixture();
  const prior = f.menu();
  prior[1]!.click();
  f.confirm("  <alias>&  ");
  await tick();
  expect(f.writes).toHaveBeenCalledWith({ id, attrs: { [attribute]: "n:<alias>&" } });
  expect(f.block.getAttribute(attribute)).toBe("n:<alias>&");
  prior[0]!.click();
  f.menu()[0]!.click();
  expect(f.openInputDialog.mock.lastCall![0].value).toBe("<alias>&");
  f.confirm(" ");
  await tick();
  expect(f.state.value).toBe("1");
  f.menu()[1]!.click();
  await tick();
  expect(f.state.value).toBeNull();
  expect(f.block.hasAttribute(attribute)).toBe(false);
  expect(f.block.getAttribute("bookmark")).toBe("Native");
  expect(f.block.getAttribute("name")).toBe("Named");
  f.menu()[1]!.click();
  f.ed.block.rootID = id;
  f.confirm("stale");
  await tick();
  expect(f.writes).toHaveBeenCalledTimes(3);
  f.enable(false);
});

it("rejects embedded, multiple, disabled, detached, moved and no-longer-enabled targets", async () => {
  const f = fixture();
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(f.menu([f.block, f.block])).toHaveLength(0);
  f.ed.disabled = true;
  expect(f.menu()).toHaveLength(0);
  f.ed.disabled = false;
  f.body.classList.add("protyle-wysiwyg__embed");
  expect(f.menu()).toHaveLength(0);
  f.body.classList.remove("protyle-wysiwyg__embed");
  f.state.rootID = id;
  f.menu()[0]!.click();
  await tick();
  expect(f.showMessage).toHaveBeenCalledOnce();
  f.state.rootID = root;
  f.menu()[0]!.click();
  f.enable(false);
  f.enable(true);
  await tick();
  f.menu()[0]!.click();
  f.block.remove();
  await tick();
  expect(f.writes).not.toHaveBeenCalled();
  f.enable(false);
});

it("toggles only at a collapsed caret in the editing surface", async () => {
  const f = fixture();
  f.body.focus();
  const selection = document.getSelection()!;
  selection.selectAllChildren(f.block.firstElementChild!);
  f.shortcut();
  await tick();
  expect(f.writes).not.toHaveBeenCalled();
  selection.collapse(f.block.firstElementChild!.firstChild, 1);
  f.shortcut();
  await tick();
  expect(f.state.value).toBe("1");
  f.shortcut();
  await tick();
  expect(f.state.value).toBeNull();
  f.enable(false);
});
