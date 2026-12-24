import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IAssetUploadDecision, IEventBusMap, IProtyle, Plugin } from "siyuan";
import { connectAutomaticAvif } from "./automatic-avif";

type Request = IEventBusMap["before-upload-assets"];
type Listener = (event: CustomEvent<Request>) => void;

class ControlledWorker {
  static instances: ControlledWorker[] = [];
  onmessage!: (event: { data: File | string }) => void;
  onerror!: () => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor(readonly url: string) {
    ControlledWorker.instances.push(this);
  }
}

const source = new File([new Uint8Array(1000)], "clip.1.PNG", { type: "image/png" });
const chosen = new File([new Uint8Array(800)], "clip.1.avif", { type: "image/avif" });

function setup(options?: Parameters<typeof connectAutomaticAvif>[2]) {
  const on = vi.fn<(type: string, listener: Listener) => void>();
  const off = vi.fn();
  const host = { showMessage: vi.fn(), hideMessage: vi.fn(), fetchSyncPost: vi.fn() };
  const close = connectAutomaticAvif({ name: "toolkits", eventBus: { on, off } } as unknown as Plugin, host, options);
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
  return { emit, close, listener, off, ...host };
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

it("reports mixed paste outcomes, actual cutoffs and retained originals in English", async () => {
  vi.stubGlobal("window", { siyuan: { config: { lang: "en" } } });
  vi.resetModules();
  const { pasteNotice, defaults } = await import("../tools/automatic-avif");
  const options = { ...defaults, save: 25, min: 50 };
  const large = new File([new Uint8Array(100 * 1024)], "large.png");
  const files = [large, source, large, large, large, large];
  expect(pasteNotice(files, [chosen, "skipped", "insufficient", "unsupported", "timeout", "failed"], options)).toEqual({
    text: "Selected AVIF for 1 of 6 images on paste (501.0 KiB → 401.8 KiB, down 19.8%). " +
      "Kept 5 originals (1 skipped for being under 50 KiB, 1 saved less than 25%, 1 unsupported, 1 timed out, 1 failed to convert).",
    error: true,
  });
  expect(pasteNotice([large, large], ["insufficient", "insufficient"], options)?.text)
    .toBe("Kept 2 originals for paste (2 saved less than 25%).");
  const tinyGain = new File([new Uint8Array(large.size - 1)], "large.avif");
  expect(pasteNotice([large], [tinyGain], { ...options, save: 0 })?.text)
    .toBe("Selected AVIF for paste (102400 B → 102399 B, down less than 0.1%).");
  expect(pasteNotice([source], [chosen], { ...defaults, notice: "compact" })?.text)
    .toBe("Selected AVIF for 1 image on paste.");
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
    expect(worker.postMessage).toHaveBeenCalledWith({ file: source, name: chosen.name, index: 0, quality: 50, minimumSaving: 10 });
    worker.onmessage({ data: chosen });
    expect((await replacement(answer))[0]).toBe(chosen);
  }
  expect(validate).not.toHaveBeenCalled();
});

it("snapshots paste settings, skips only below the KiB threshold and counts only hinted skipped images", async () => {
  const settings = { paste: false, manual: false, q: 33, save: 25, min: 50, notice: "detailed" as const };
  const { emit, showMessage } = setup(() => settings);
  expect(emit()).toBeUndefined();
  expect(showMessage).not.toHaveBeenCalled();
  settings.paste = true;
  expect(emit()).toBeUndefined();
  expect(ControlledWorker.instances).toHaveLength(0);
  expect(showMessage).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/小于 50 KiB.*跳过/), 3000, "info", undefined);
  const exact = new File([new Uint8Array(50 * 1024)], "exact.png");
  const files = [source, new File(["note"], "a.txt"), exact, exact];
  const answer = emit({ input: { kind: "files", files } });
  const worker = ControlledWorker.instances[0]!;
  Object.assign(settings, { q: 90, save: 0, min: 0, notice: "compact" });
  worker.onmessage({ data: chosen });
  expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ quality: 33, minimumSaving: 25, index: 3 }));
  worker.onmessage({ data: "insufficient" });
  expect(await replacement(answer)).toEqual([files[0], files[1], chosen, exact]);
  expect(showMessage.mock.lastCall![0]).toMatch(/1\/3 张.*1 张小于 50 KiB.*节省不足 25%/);
  const next = emit();
  ControlledWorker.instances[1]!.onmessage({ data: chosen });
  await replacement(next);
  expect(showMessage.mock.lastCall![0]).toBe("粘贴图片：已选用 AVIF 1 张");
});

it("silences successful pastes in exceptions-only mode and preserves warnings and partial results", async () => {
  const settings = { paste: true, manual: false, q: 65, save: 0, min: 50, notice: "errors" as const };
  const { emit, showMessage } = setup(() => settings);
  expect(emit()).toBeUndefined();
  settings.min = 0;
  const answer = emit();
  ControlledWorker.instances[0]!.onmessage({ data: chosen });
  await replacement(answer);
  expect(showMessage).not.toHaveBeenCalled();
  const partial = emit({ input: { kind: "files", files: [source, source, source] } });
  for (const data of [chosen, "insufficient", "failed"]) ControlledWorker.instances[1]!.onmessage({ data });
  await replacement(partial);
  expect(showMessage).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/1\/3 张.*体积未减小.*转换失败/), 5000, "error", undefined);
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
  worker.onmessage({ data: "unsupported" });
  worker.onmessage({ data: "unknown" });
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
  const { emit, showMessage } = setup();
  const first = emit({ input: { kind: "files", files: [source, source, source] } });
  const early = ControlledWorker.instances[0]!;
  early.onmessage({ data: chosen });
  vi.advanceTimersByTime(2000);
  expect(showMessage).not.toHaveBeenCalled();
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
  expect(showMessage).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/1\/3 张.*6\.7%.*2 张超时/), 5000, "error", undefined);
  later.onmessage({ data: chosen });
  expect((await replacement(second))[0]).toBe(chosen);
  expect(showMessage).toHaveBeenLastCalledWith(
    expect.stringContaining("1000 B → 800 B，减少 20%"), 3000, "info", undefined);
});

it("weighs all retained images, counts recognized contents and excludes unrelated files", async () => {
  const { emit, showMessage } = setup();
  const text = new File([new Uint8Array(4000)], "note.txt");
  const unknown = new File([new Uint8Array(500)], "image");
  const gif = new File([new Uint8Array(500)], "animation.GIF");
  const answer = emit({ input: { kind: "files", files: [source, text, unknown, gif, source] } });
  const worker = ControlledWorker.instances[0]!;
  for (const data of [chosen, "unknown", "insufficient", "unknown", "failed"]) worker.onmessage({ data });
  await replacement(answer);
  expect(showMessage).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/1\/4 张.*6\.7%.*不足 10%.*不支持.*转换失败.*保留原图/), 5000, "error", undefined);

  const unrelated = emit({ input: { kind: "files", files: [text] } });
  ControlledWorker.instances[1]!.onmessage({ data: "unknown" });
  await replacement(unrelated);
  expect(showMessage).toHaveBeenCalledOnce();

  const noGain = emit();
  ControlledWorker.instances[2]!.onmessage({ data: "insufficient" });
  await replacement(noGain);
  expect(showMessage).toHaveBeenLastCalledWith(
    expect.stringMatching(/节省不足 10%.*保留原图/), 3000, "info", undefined);
});

it("discards results arriving at the deadline even before the timer runs", async () => {
  const { emit } = setup();
  const clock = vi.spyOn(performance, "now").mockReturnValue(100);
  const answer = emit();
  clock.mockReturnValue(3100);
  ControlledWorker.instances[0]!.onmessage({ data: chosen });
  expect((await replacement(answer))[0]).toBe(source);
});

it("reports a timer expiry even when the clock sample is just short of the deadline", async () => {
  const { emit, showMessage } = setup();
  const clock = vi.spyOn(performance, "now").mockReturnValue(0);
  const answer = emit();
  clock.mockReturnValue(2999.8);
  vi.advanceTimersByTime(3000);
  expect((await replacement(answer))[0]).toBe(source);
  expect(showMessage).toHaveBeenCalledExactlyOnceWith("粘贴图片：超时，已保留原图", 5000, "error", undefined);
});

it("lets cancellation win over a timed partial response and stops work on unload", async () => {
  const { emit, close, listener, off, showMessage } = setup();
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
  expect(showMessage).not.toHaveBeenCalled();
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
