// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { connectKeepTab } from "./keep-tab";

function documentTab() {
  const headElement = document.createElement("li");
  headElement.className = "item item--focus item--unupdate";
  const panelElement = document.createElement("div");
  panelElement.className = "protyle";
  panelElement.tabIndex = 0;
  document.body.append(headElement, panelElement);
  const protyle = { element: panelElement, updated: false };
  const model = { headElement, editor: { protyle } };
  Object.assign(protyle, { model });
  return { headElement, panelElement, model };
}

function fixture() {
  const fileTree = { openFilesUseCurrentTab: true };
  vi.stubGlobal("siyuan", { config: { fileTree } });
  const addCommand = vi.fn<(command: SiYuan.ICommand) => void>();
  const active = documentTab();
  const getActiveTab = vi.fn().mockReturnValue(active);
  const getActiveEditor = vi.fn().mockReturnValue(active.model.editor);
  connectKeepTab({ addCommand } as unknown as SiYuan.Plugin, {
    getFrontend: () => "desktop", getActiveTab, getActiveEditor,
  } as unknown as typeof SiYuan)!(true);
  const command = addCommand.mock.calls[0]![0];
  return { active, fileTree, getActiveTab, press: () => command.callback!() };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("keeps only the active document, without pinning or marking the editor dirty", () => {
  const { active, press } = fixture();
  const other = documentTab();
  other.panelElement.focus();
  press();
  expect(active.headElement.className).toContain("item--unupdate");
  active.panelElement.focus();
  press();
  press();
  expect(active.headElement.className).toBe("item item--focus");
  expect(other.headElement.className).toContain("item--unupdate");
  expect(active.model.editor.protyle.updated).toBe(false);
  expect(document.activeElement).toBe(active.panelElement);
});

it("requires focus inside the document for a pane without an active tab", () => {
  const { active, getActiveTab, press } = fixture();
  getActiveTab.mockReturnValue(undefined);
  press();
  expect(active.headElement.className).toContain("item--unupdate");
  active.panelElement.focus();
  press();
  expect(active.headElement.className).toBe("item item--focus");
});

it("skips unrelated controls, disabled replacement, pinned or detached tabs and non-document models", () => {
  const { active, fileTree, getActiveTab, press } = fixture();
  const header = active.headElement;
  const skip = () => {
    press();
    expect(header.classList.contains("item--unupdate")).toBe(true);
  };
  const input = document.createElement("input");
  active.panelElement.append(input);
  input.focus();
  skip();
  input.remove();
  fileTree.openFilesUseCurrentTab = false;
  skip();
  fileTree.openFilesUseCurrentTab = true;
  header.classList.add("item--pin");
  skip();
  header.classList.remove("item--pin");
  getActiveTab.mockReturnValue({ ...active, model: { editors: [] } });
  skip();
  getActiveTab.mockReturnValue(active);
  header.remove();
  skip();
});
