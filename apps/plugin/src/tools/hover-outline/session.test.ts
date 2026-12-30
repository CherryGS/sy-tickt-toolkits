// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { outlineSession, type Heading, type OutlineTarget } from "./index";

const tree: Heading[] = [{ id: "a", level: 1, title: "前言", children: [
  { id: "b", level: 2, title: "正文", children: [] },
] }];
const tick = (ms = 300) => vi.advanceTimersByTimeAsync(ms);

function fixture() {
  const options = { delay: 300, leave: 500, width: 320, depth: 6, remember: true, locate: true, closeOnJump: false };
  const warn = vi.fn();
  const session = outlineSession(() => options, warn);
  let follow: () => void;
  let reload: () => void;
  const target = {
    editor: document.createElement("div"), root: "doc", live: vi.fn(() => true),
    read: vi.fn(async () => tree), locate: vi.fn(async () => "a"),
    jump: vi.fn(async (_id: string, _signal: AbortSignal) => {}), place: vi.fn(),
    watch: vi.fn((_signal: AbortSignal, f: () => void, r: () => void) => { follow = f; reload = r; }),
  } satisfies OutlineTarget;
  const button = (selector: string) => session.element?.querySelector<HTMLButtonElement>(selector);
  return { session, target, options, warn, button,
    async open() { session.enter(target); await tick(); },
    follow: () => follow(), reload: () => reload(),
  };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("ignores transit, tolerates the gap and dismisses until a new entry", async () => {
  const { session, target, open } = fixture();
  session.enter(target);
  await tick(299);
  session.leave();
  await tick();
  expect(target.read).not.toHaveBeenCalled();
  await open();
  session.leave();
  await tick(499);
  session.stay();
  await tick(500);
  expect(session.element?.isConnected).toBe(true);
  session.leave();
  await tick(500);
  expect(session.element).toBeUndefined();
  await open();
  session.dismiss();
  session.stay();
  await tick();
  expect(session.owner).toBeUndefined();
  expect(target.watch.mock.calls[1]![0].aborted).toBe(true);
});

it("keeps the open panel on unpin until the pointer leaves both surfaces", async () => {
  const { open, session, button, options } = fixture();
  options.leave = 0;
  await open();
  const pin = button("header button")!;
  pin.click();
  session.leave();
  session.stay();
  pin.click();
  await tick(700);
  expect(pin.isConnected).toBe(true);
  session.leave();
  expect(session.element).toBeUndefined();
});

it("pins across other hovers and clicks and restores the leave delay when unpinned outside", async () => {
  const { open, session, target, button, follow } = fixture();
  await open();
  button("header button")!.click();
  session.leave();
  session.interacting();
  session.enter({ ...target, editor: document.createElement("div") });
  await tick(700);
  expect(session.owner).toBe(target.editor);
  button("header button")!.click();
  await tick(499);
  session.stay();
  await tick(500);
  expect(session.owner).toBe(target.editor);
  session.leave();
  await tick(500);
  expect(session.element).toBeUndefined();
  await open();
  button("header button")!.click();
  target.live.mockReturnValue(false);
  follow();
  expect(session.element).toBeUndefined();
});

it("drags only by the header, keeps the position for this opening and resumes dismissal", async () => {
  const { open, session, button, follow, reload, target } = fixture();
  await open();
  const panel = session.element!;
  const header = panel.querySelector("header")!;
  header.setPointerCapture = vi.fn();
  vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(40, 20, 320, 400));
  const send = (from: Element, type: string, clientX = 50, clientY = 35) =>
    from.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, clientX, clientY }));
  for (const control of panel.querySelectorAll("button, select, input")) send(control, "pointerdown");
  expect(header.setPointerCapture).not.toHaveBeenCalled();
  send(header.querySelector("strong")!, "pointerdown");
  expect(header.setPointerCapture).toHaveBeenCalledWith(1);
  session.leave();
  await tick(600);
  send(header, "pointermove", 110, 215);
  expect(panel.style.left).toBe("100px");
  expect(panel.style.top).toBe("200px");
  session.stay();
  send(header, "pointerup");
  expect(button("header button")!.getAttribute("aria-pressed")).toBe("false");
  follow();
  reload();
  await tick(600);
  expect(target.read).toHaveBeenCalledTimes(2);
  expect(target.place).toHaveBeenCalledOnce();
  vi.stubGlobal("innerWidth", 380);
  vi.stubGlobal("innerHeight", 550);
  follow();
  await tick(30);
  expect(panel.style.left).toBe("60px");
  expect(panel.style.top).toBe("150px");
  button("header button")!.click();
  send(header, "pointerdown");
  send(header, "pointermove", -100, innerHeight + 100);
  send(header, "lostpointercapture");
  send(header, "pointermove", 200, 200);
  expect(panel.style.left).toBe("0px");
  expect(panel.style.top).toBe(innerHeight - 400 + "px");
  button("header button")!.click();
  send(header, "pointerdown");
  session.leave();
  send(header, "pointercancel");
  await tick(500);
  expect(panel.isConnected).toBe(false);
  await open();
  expect(target.place).toHaveBeenCalledTimes(2);
});

it("remembers folds per document until last close or memory is disabled", async () => {
  const { session, open, button, options } = fixture();
  for (const reset of [() => session.forget("doc"), () => { options.remember = false; session.refresh(); }]) {
    await open();
    button("[aria-expanded]")!.click();
    session.dismiss();
    await open();
    expect(button("[data-id=b]")).toBeNull();
    session.dismiss();
    reset();
    await open();
    expect(button("[data-id=b]")).toBeTruthy();
    session.dismiss();
  }
});

it("lets resize replace a pending first location but only reveals once", async () => {
  const { options, target, follow, open, button } = fixture();
  options.depth = 1;
  let resolve!: (id: string) => void;
  target.locate.mockImplementationOnce(() => new Promise<string>(done => { resolve = done; })).mockResolvedValue("b");
  await open();
  expect(button("[data-id=b]")).toBeNull();
  follow();
  await tick(30);
  resolve("a");
  await tick();
  expect(button("[aria-current]")?.dataset.id).toBe("b");
  button("[aria-expanded]")!.click();
  follow();
  await tick(30);
  expect(button("[aria-current]")?.dataset.id).toBe("a");
  expect(button("[data-id=b]")).toBeNull();
});

it("cancels superseded jumps, reports real failures and honors close on success unless pinned", async () => {
  const { session, target, open, button, warn, options } = fixture();
  await open();
  let reject!: () => void;
  target.jump.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail; }));
  button("[data-id=a]")!.click();
  button("[data-id=b]")!.click();
  reject();
  await tick();
  expect(target.jump.mock.calls[0]![1].aborted).toBe(true);
  expect(warn).not.toHaveBeenCalled();
  expect(button("[aria-current]")?.dataset.id).toBe("b");
  target.jump.mockRejectedValueOnce(Error());
  button("[data-id=a]")!.click();
  await tick();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(target.read).toHaveBeenCalledTimes(2);
  options.closeOnJump = true;
  button("[data-id=b]")!.click();
  await tick();
  expect(session.element).toBeUndefined();
  await open();
  button("header button")!.click();
  button("[data-id=b]")!.click();
  await tick();
  expect(session.element).toBeTruthy();
});

it("offers a retry in place after a pinned refresh fails and removes stale links", async () => {
  const { session, target, open, reload, button } = fixture();
  await open();
  const panel = session.element;
  button("header button")!.click();
  target.read.mockRejectedValueOnce(Error());
  reload();
  await tick(400);
  expect(button("[data-id]")).toBeNull();
  const retry = button("p + button")!;
  expect(retry.hidden).toBe(false);
  retry.click();
  await tick();
  expect(retry.hidden).toBe(true);
  expect(session.element).toBe(panel);
  expect(button("[data-id=a]")).toBeTruthy();
});

it("handles failed initial reads and discards late responses after teardown", async () => {
  const { session, target, open, warn, reload } = fixture();
  target.read.mockRejectedValueOnce(Error());
  await open();
  expect(session.element).toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(1);
  await open();
  let resolve!: (value: Heading[]) => void;
  target.read.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  reload();
  await tick(200);
  reload();
  await tick(400);
  expect(target.read).toHaveBeenCalledTimes(3);
  session.close();
  resolve(tree);
  await open();
  expect(session.element).toBeUndefined();
  expect(document.querySelector(".tt-outline")).toBeNull();
});
