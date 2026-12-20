import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IAssetUploadDecision, IEventBusMap, IProtyle, Plugin } from "siyuan";
import { connectAutomaticAvif } from "./automatic-avif";

type Request = IEventBusMap["before-upload-assets"];
type Listener = (event: CustomEvent<Request>) => void;

class ControlledWorker {
  static instances: ControlledWorker[] = [];
  onmessage!: (event: { data: File | null }) => void;
  onerror!: () => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor(readonly url: string) {
    ControlledWorker.instances.push(this);
  }
}

const source = new File([new Uint8Array(1000)], "clip.1.PNG", { type: "image/png" });
const chosen = new File([new Uint8Array(800)], "clip.1.avif", { type: "image/avif" });

function setup() {
  const on = vi.fn<(type: string, listener: Listener) => void>();
  const off = vi.fn();
  const close = connectAutomaticAvif({ name: "toolkits", eventBus: { on, off } } as unknown as Plugin);
  const [type, listener] = on.mock.calls[0]!;
  expect(type).toBe("before-upload-assets");

  function emit(overrides: Partial<Request> = {}) {
    const respondWith = vi.fn<Request["respondWith"]>();
    const onComplete = vi.fn();
    const detail: Request = {
      requestId: "request", signal: new AbortController().signal, source: "paste", target: "editor",
      input: { kind: "files", files: [source] }, respondWith, onComplete, ...overrides,
    };
    const event = new CustomEvent(type, { detail, cancelable: true });
    expect(listener(event)).toBeUndefined();
    expect(event.defaultPrevented).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
    expect(respondWith.mock.calls.length).toBeLessThanOrEqual(1);
    return respondWith.mock.calls[0]?.[0];
  }
  return { emit, close, listener, off };
}

async function replacement(decision: IAssetUploadDecision | PromiseLike<IAssetUploadDecision> | undefined) {
  const result = await decision;
  if (result?.action !== "replace" || result.input.kind !== "files") throw new Error("Expected files");
  return result.input.files;
}

beforeEach(() => {
  vi.useFakeTimers();
  ControlledWorker.instances = [];
  vi.stubGlobal("Worker", ControlledWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("declines synchronously outside live editor file pastes and declared limits", () => {
  const { emit } = setup();
  const requests: Partial<Request>[] = [
    { source: "drop" }, { source: "file-picker" }, { source: "programmatic" },
    { target: "background" }, { target: "pdf-annotation" }, { target: "av-cell" },
    { input: { kind: "local-files", files: [{ path: "do-not-open.png", size: null }] } },
    { input: { kind: "files", files: [] } }, { allowedInputKinds: ["local-files"] },
    { requiredFileCount: 2 }, { signal: AbortSignal.abort() },
  ];
  for (const request of requests) expect(emit(request)).toBeUndefined();
  expect(ControlledWorker.instances).toHaveLength(0);
});

it("checks both names and top-level media types without running custom validators", async () => {
  const { emit } = setup();
  const validate = vi.fn();
  const editor = (accept: string) => ({ options: { upload: { accept, validate } } }) as unknown as IProtyle;
  for (const restriction of [".png", ".AVIF", "video/*", "Image/png"]) {
    expect(emit({ protyle: editor(restriction) })).toBeUndefined();
  }
  for (const accept of [".PNG, .AvIf", "image/jpeg", "image/*"]) {
    const answer = emit({ protyle: editor(accept) });
    const worker = ControlledWorker.instances.at(-1)!;
    expect(worker.postMessage).toHaveBeenCalledWith({ file: source, name: chosen.name, index: 0 });
    worker.onmessage({ data: chosen });
    expect((await replacement(answer))[0]).toBe(chosen);
  }
  expect(validate).not.toHaveBeenCalled();
});

it("claims once, preserves order and original objects for failures and duplicate names", async () => {
  const { emit } = setup();
  const text = new File(["note"], "clip.txt");
  const duplicate = new File(["duplicate"], source.name);
  const files = [duplicate, text, source];
  const answer = emit({ input: { kind: "files", files }, requiredFileCount: 3, allowedInputKinds: ["files"] });
  const worker = ControlledWorker.instances[0]!;
  expect(answer).toBeInstanceOf(Promise);
  expect(worker.url).toMatch(/^\/plugins\/toolkits\//);
  expect(worker.postMessage).toHaveBeenCalledOnce();
  worker.onmessage({ data: null });
  worker.onmessage({ data: null });
  worker.onmessage({ data: chosen });
  expect(worker.postMessage.mock.calls.map(([job]) => job.index)).toEqual([0, 1, 2]);
  const result = await replacement(answer);
  expect(result).toHaveLength(3);
  expect(result[0]).toBe(duplicate);
  expect(result[1]).toBe(text);
  expect(result[2]).toBe(chosen);
  expect(files[2]).toBe(source);
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("keeps partial progress and independent deadlines, ignoring late messages", async () => {
  const { emit } = setup();
  const first = emit({ input: { kind: "files", files: [source, source, source] } });
  const early = ControlledWorker.instances[0]!;
  early.onmessage({ data: chosen });
  vi.advanceTimersByTime(2000);
  const second = emit();
  const later = ControlledWorker.instances[1]!;
  vi.advanceTimersByTime(1000);
  const files = await replacement(first);
  early.onmessage({ data: chosen });
  expect(files[0]).toBe(chosen);
  expect(files[1]).toBe(source);
  expect(files[2]).toBe(source);
  expect(early.postMessage).toHaveBeenCalledTimes(2);
  expect(early.terminate).toHaveBeenCalledOnce();
  expect(later.terminate).not.toHaveBeenCalled();
  later.onmessage({ data: chosen });
  expect((await replacement(second))[0]).toBe(chosen);
});

it("discards results arriving at the deadline even before the timer runs", async () => {
  const { emit } = setup();
  const clock = vi.spyOn(performance, "now").mockReturnValue(100);
  const answer = emit();
  clock.mockReturnValue(3100);
  ControlledWorker.instances[0]!.onmessage({ data: chosen });
  expect((await replacement(answer))[0]).toBe(source);
});

it("lets cancellation win over a timed partial response and stops work on unload", async () => {
  const { emit, close, listener, off } = setup();
  const host = new AbortController();
  const answer = emit({ signal: host.signal, input: { kind: "files", files: [source, source] } });
  const live = emit();
  const worker = ControlledWorker.instances[0]!;
  worker.onmessage({ data: chosen });
  vi.advanceTimersByTime(2999);
  host.abort();
  close();
  worker.onmessage({ data: chosen });
  expect(await answer).toEqual({ action: "cancel" });
  expect((await replacement(live))[0]).toBe(source);
  expect(off).toHaveBeenCalledWith("before-upload-assets", listener);
  for (const instance of ControlledWorker.instances) expect(instance.terminate).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("returns originals on worker load, construction and messaging failures", async () => {
  const { emit } = setup();
  const answer = emit();
  ControlledWorker.instances[0]!.onerror();
  expect((await replacement(answer))[0]).toBe(source);
  vi.stubGlobal("Worker", undefined);
  expect((await replacement(emit()))[0]).toBe(source);
  vi.stubGlobal("Worker", class extends ControlledWorker {
    override postMessage = vi.fn(() => { throw new Error("Unavailable"); });
  });
  expect((await replacement(emit()))[0]).toBe(source);
  expect(vi.getTimerCount()).toBe(0);
});
