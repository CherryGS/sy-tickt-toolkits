// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Plugin } from "siyuan";
import { connectLinkHoverCard } from "./link-hover-card";

const eventBus = { on: vi.fn(), off: vi.fn() };
const post = vi.fn();
const address = "https://github.com/A/B?private=1#local";
const repo = "https://api.github.com/repos/a/b";
const video = "https://api.bilibili.com/x/web-interface/view?aid=1";
const image = "https://i1.hdslb.com/bfs/archive/aaa.jpg";
const data = { full_name: "A/B", private: false, description: "<img onerror=bad()>", language: "Go", stargazers_count: 0 };
const movie = { code: 0, data: { aid: 1, title: "作品", desc: "a\n".repeat(100) + "end", duration: 70,
  owner: { name: "作者" }, pic: image.replace("https:", "http:"),
  pages: [{ page: 1, part: "一", duration: 19 }, { page: 2, part: "二", duration: 51 }] } };

function response(url = repo, json: unknown = data) {
  return { code: 0, data: { url, body: JSON.stringify(json), bodyEncoding: "text",
    status: 200, headers: {}, contentType: "application/json" } };
}

let close: () => void;
const find = (selector: string) => document.querySelector(selector)!;
const card = () => document.querySelector(".tickt-link-hover-card");
const tick = (ms = 350) => vi.advanceTimersByTimeAsync(ms);
function mouse(element: Element, type = "mouseover", relatedTarget: Element | null = null) {
  return element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget }));
}
const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div class="protyle-wysiwyg" contenteditable="false">' +
    '<span id="a" data-type="a strong" data-href="' + address + '" data-title="private title"><b>label</b></span>' +
    '<span id="b" data-type="a" data-href="http://bilibili.com/video/av1?p=2">video</span>' +
    '<span id="short" data-type="a" data-href="https://b23.tv/abc">short</span></div>' +
    '<div class="protyle-preview"><div class="b3-typography">' +
    '<a title="other" href="https://github.com/a/b"><i>preview</i></a></div></div>';
  post.mockReset().mockResolvedValue(response());
  close = connectLinkHoverCard({ eventBus } as unknown as Plugin, post);
});
afterEach(() => {
  close();
  document.body.replaceChildren();
  vi.useRealTimers();
});

it("suppresses just the active native link hint and preserves text selection and native actions", async () => {
  const element = find("#a");
  const original = element.outerHTML;
  const selection = document.getSelection()!;
  selection.selectAllChildren(element);
  mouse(find("b"));
  const hint = '<span style="word-break: break-all">url</span>';
  function tooltip(target: Element, message = hint) {
    const detail = { target, message };
    eventBus.on.mock.lastCall![1]({ detail });
    return detail.message;
  }
  expect(tooltip(element)).toBe("");
  expect(tooltip(find("#short"))).toBe(hint);
  expect(tooltip(element, "other")).toBe("other");
  await tick();
  expect(post).toHaveBeenCalledExactlyOnceWith("/api/network/forwardProxy", {
    url: repo, method: "GET", redirect: false, responseEncoding: "text", timeout: 6500,
  }, undefined, false, expect.any(AbortSignal));
  for (const text of [address, "private title", "A/B", "Go", "★ 0", data.description]) {
    expect(card()?.textContent).toContain(text);
  }
  expect(card()?.querySelector("img")).toBeNull();
  expect(selection.toString()).toBe("label");
  expect(mouse(element, "contextmenu")).toBe(true);
  expect(card()).toBeNull();
  expect(element.outerHTML).toBe(original);
  expect(tooltip(element)).toBe(hint);
  mouse(find("i"));
  expect(find("a").hasAttribute("title")).toBe(false);
  await tick();
  expect(post).toHaveBeenCalledTimes(1);
  expect(card()?.textContent).toContain("other");
  expect(card()?.textContent).not.toContain("private");
  expect(mouse(find("a"), "click")).toBe(true);
  expect(find("a").getAttribute("title")).toBe("other");
  expect(card()).toBeNull();
});

it("ignores transient passes, Escape, images, database cells, normal text and unsupported links", async () => {
  mouse(find("b"));
  await tick(349);
  mouse(find("b"), "mouseout");
  mouse(find("#b"));
  escape();
  for (const selector of ["#short", ".protyle-wysiwyg"]) {
    mouse(find(selector));
    await tick();
  }
  find("a").append(document.createElement("img"));
  mouse(find("a"));
  find(".protyle-wysiwyg").classList.add("av");
  mouse(find("#a"));
  await tick();
  expect(post).not.toHaveBeenCalled();
  expect(find("a").getAttribute("title")).toBe("other");
});

it("allows crossing and scrolling, retains facts on a cover failure, reselects parts per dwell", async () => {
  post.mockResolvedValueOnce(response(video, movie)).mockRejectedValueOnce(new Error("failed image"));
  const mark = find("#b");
  mark.parentElement!.setAttribute("contenteditable", "true");
  mouse(mark);
  await tick();
  expect(post.mock.calls[0]![1].url).toBe(video);
  expect(post.mock.calls[1]![1]).toEqual({ url: image, method: "GET", redirect: false, timeout: 6500, responseEncoding: "base64" });
  for (const text of ["作品", "作者", "01:10", "P2", "二", "00:51", "end"]) expect(card()?.textContent).toContain(text);
  mouse(mark, "mouseout");
  await tick(160);
  mouse(card()!);
  card()!.dispatchEvent(new Event("scroll"));
  await tick();
  expect(card()).toBeTruthy();
  mouse(card()!, "mouseout");
  await tick();
  expect(card()).toBeNull();
  post.mockResolvedValue({ code: 0, data: { ...response(image).data, body: "/9j/", bodyEncoding: "base64", contentType: "image/jpeg" } });
  for (const [number, text] of [["1", "00:19"], ["9", "所选分P暂不可用"]] as const) {
    mark.setAttribute("data-href", "https://bilibili.com/video/av1?p=" + number);
    mouse(mark);
    await tick();
    expect(card()?.textContent).toContain(text);
    expect(card()?.querySelector("img")?.src).toBe("data:image/jpeg;base64,/9j/");
    escape();
  }
  expect(post).toHaveBeenCalledTimes(3);
});

it("discards a pending load on switching, Escape or view replacement and restores title on unload", async () => {
  let resolve!: (value: unknown) => void;
  post.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  mouse(find("#b"));
  await tick();
  expect(card()?.textContent).toContain("正在加载");
  mouse(find("b"));
  expect(post.mock.calls[0]![4].aborted).toBe(true);
  await tick();
  resolve(response(video, movie));
  await tick();
  expect(card()?.textContent).toContain("A/B");
  expect(post).toHaveBeenCalledTimes(2);
  find("#a").setAttribute("data-href", "https://example.com");
  await tick(0);
  expect(card()).toBeNull();
  mouse(find("#b"));
  await tick();
  find(".protyle-wysiwyg").remove();
  await tick(0);
  expect(card()).toBeNull();
  mouse(find("i"));
  close();
  expect(find("a").getAttribute("title")).toBe("other");
  expect(eventBus.off).toHaveBeenCalledWith(...eventBus.on.mock.lastCall!);
  mouse(find("i"));
  await tick();
  expect(card()).toBeNull();
});

it("keeps local details for host, transport and malformed replies and allows a new attempt", async () => {
  post.mockResolvedValueOnce({ code: 8, data: null }).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(response("https://example.org"));
  for (let index = 0; index < 3; index++) {
    mouse(find("b"));
    await tick();
    expect(card()?.textContent).toContain("暂时无法预览");
    expect(card()?.textContent).toContain(address);
    mouse(find("b"), "mouseout");
    await tick();
  }
  mouse(find("b"));
  await tick();
  expect(card()?.textContent).toContain("A/B");
});

it("cancels pending work on Escape and rejects a late cover after switching", async () => {
  let deliver!: (value: unknown) => void;
  post.mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(response(video, movie))
    .mockImplementationOnce(() => new Promise(done => { deliver = done; }));
  mouse(find("#a"));
  await tick();
  expect(card()?.textContent).toContain("正在加载");
  escape();
  expect(post.mock.calls[0]![4].aborted).toBe(true);
  mouse(find("b"), "mouseover", find("#a"));
  await tick();
  expect(card()).toBeNull();
  mouse(find("#b"));
  await tick();
  expect(card()?.textContent).toContain("作品");
  mouse(find("#a"));
  expect(post.mock.calls[2]![4].aborted).toBe(true);
  await tick();
  deliver({ code: 0, data: { ...response(image).data, body: "/9j/", bodyEncoding: "base64", contentType: "image/jpeg" } });
  await tick();
  expect(card()?.textContent).toContain("A/B");
  expect(card()?.querySelector("img")).toBeNull();
  close();
  expect(card()).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
