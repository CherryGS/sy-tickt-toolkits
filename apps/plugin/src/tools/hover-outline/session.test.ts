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

it("pins the owner across other hovers and clicks, then closes on unpin or lost ownership", async () => {
  const { open, session, target, button, follow } = fixture();
  await open();
  button("header button")!.click();
  session.leave();
  session.interacting();
  session.enter({ ...target, editor: document.createElement("div") });
  await tick(700);
  expect(session.owner).toBe(target.editor);
  button("header button")!.click();
  expect(session.element).toBeUndefined();
  await open();
  button("header button")!.click();
  target.live.mockReturnValue(false);
  follow();
  expect(session.element).toBeUndefined();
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

it("handles empty and failed reads and discards late responses after teardown", async () => {
  const { session, target, open, warn, reload } = fixture();
  target.read.mockResolvedValueOnce([]).mockRejectedValueOnce(Error());
  await open();
  expect(session.element).toBeUndefined();
  expect(warn).not.toHaveBeenCalled();
  await open();
  expect(warn).toHaveBeenCalledTimes(1);
  await open();
  let resolve!: (value: Heading[]) => void;
  target.read.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  reload();
  await tick(200);
  reload();
  await tick(400);
  expect(target.read).toHaveBeenCalledTimes(4);
  session.close();
  resolve(tree);
  await open();
  expect(session.element).toBeUndefined();
  expect(document.querySelector(".tt-outline")).toBeNull();
});
