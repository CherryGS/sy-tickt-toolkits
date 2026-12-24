import { afterEach, expect, it, vi } from "vitest";
import { candidateFile, planPaste } from "./selection";
import { convert } from "./convert";

// Real 2x1 AVIF from the single-threaded encoder with alpha 64, 255.
const still = Uint8Array.from(atob(
  "AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUEAAAGNbWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWY" +
  "AAAAADnBpdG0AAAAAAAEAAAAsaWxvYwAAAABEAAACAAEAAAABAAABzgAAACoAAgAAAAEAAAG1AAAAGQAAAEJpaW5mAAAAAAACAAAAGmluZmUC" +
  "AAAAAAEAAGF2MDFDb2xvcgAAAAAaaW5mZQIAAAAAAgAAYXYwMUFscGhhAAAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAAw2lwcnAAAACdaX" +
  "BjbwAAABRpc3BlAAAAAAAAAAIAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgSAAAAAAABNjb2xybmNseAACAAIABoAAAAAOcGl4aQAAAAAB" +
  "CAAAAAxhdjFDgQAcAAAAADhhdXhDAAAAAHVybjptcGVnOm1wZWdCOmNpY3A6c3lzdGVtczphdXhpbGlhcnk6YWxwaGEAAAAAHmlwbWEAAAAA" +
  "AAAAAgABBAECgwQAAgQBBYYHAAAAS21kYXQSAAoEGAAmFTIPEACG0okpG4nSbdp12nX6EgAKBzgAJhAgIGkyHRgACiiihABEnZdy8CZPzq8dm" +
  "0oeQ3mSorKtG8EM"), char => char.charCodeAt(0));

// Controlled JPEG framing. Use the bitmap API's oriented dimensions,
// independent of the stored 1x2 frame dimensions.
const file = new File([
  new Uint8Array([255, 216, 255, 254, 3, 194]), new Uint8Array(960),
  new Uint8Array([255, 192, 0, 17, 8, 0, 2, 0, 1, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0,
    255, 218, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, 255, 217]),
], "test.copy.JPEG");
const job = { file, name: "test.copy.avif" };

function bitmapDisplay(width = 2, height = 1, alpha = 255, colorSpace = "srgb") {
  const close = vi.fn();
  const decode = vi.fn().mockResolvedValueOnce({ width: 2, height: 1, close })
    .mockResolvedValueOnce({ width, height, close });
  vi.stubGlobal("createImageBitmap", decode);
  vi.stubGlobal("OffscreenCanvas", class {
    constructor(readonly width: number, readonly height: number) {}
    getContext(_type: string, options: CanvasRenderingContext2DSettings) {
      expect(options.colorSpace).toBe("srgb");
      return {
        drawImage: vi.fn(), isContextLost: () => false,
        getImageData: () => ({
          width: this.width, height: this.height, colorSpace,
          data: new Uint8ClampedArray([250, 50, 32, 64, 16, 240, 230, close.mock.calls.length ? alpha : 255]),
        }),
      };
    }
  });
  return { decode, close };
}
afterEach(() => vi.unstubAllGlobals());

it("compares exact complete bytes and uses the current stem, extension and MIME type", () => {
  const batch = planPaste({
    source: "paste", target: "editor",
    input: { kind: "files", files: [file, new File(["clip"], "no-extension")] },
  }, () => true);
  expect(batch?.jobs.map(item => item.name)).toEqual([job.name, "no-extension.avif"]);
  expect(file.size).toBe(1000);
  expect(candidateFile(new Uint8Array(900), job)).toMatchObject({ type: "image/avif", name: job.name, size: 900 });
  expect(candidateFile(new Uint8Array(901), job)).toBeUndefined();
  expect(candidateFile(new Uint8Array(200), { ...job, minimumSaving: 80 })?.size).toBe(200);
  expect(candidateFile(new Uint8Array(201), { ...job, minimumSaving: 80 })).toBeUndefined();
  expect(candidateFile(new Uint8Array(999), { ...job, minimumSaving: 0 })?.size).toBe(999);
  expect(candidateFile(new Uint8Array(1000), { ...job, minimumSaving: 0 })).toBeUndefined();
  expect(candidateFile(new Uint8Array(999), { ...job, manual: true })?.size).toBe(999);
  expect(candidateFile(new Uint8Array(1000), { ...job, manual: true })).toBeUndefined();
});

it("encodes oriented pixels once and verifies the displayed result before selection", async () => {
  const { decode, close } = bitmapDisplay();
  const encode = vi.fn(async () => still);
  const chosen = await convert(job, encode);
  expect(chosen).toMatchObject({ name: job.name, size: still.length, type: "image/avif" });
  expect(encode).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ width: 2, height: 1 }), 50);
  const options = { imageOrientation: "from-image", colorSpaceConversion: "default" };
  expect(decode).toHaveBeenNthCalledWith(1, file, options);
  expect(decode).toHaveBeenNthCalledWith(2, chosen, options);
  expect(close).toHaveBeenCalledTimes(2);
});

it("does not pass non-sRGB samples to the encoder", async () => {
  const { close } = bitmapDisplay(2, 1, 255, "display-p3");
  const encode = vi.fn(async () => still);
  await expect(convert(job, encode)).rejects.toThrow("sRGB");
  expect(encode).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});

it("rejects changed dimensions, one changed alpha sample, missing bytes and a disguised PNG", async () => {
  for (const [w, h, alpha] of [[1, 2, 255], [2, 1, 254]]) {
    bitmapDisplay(w, h, alpha);
    expect(await convert(job, async () => still)).toBe("failed");
  }
  const { decode } = bitmapDisplay();
  expect(await convert(job, async () => new Uint8Array([137, 80, 78, 71]))).toBe("failed");
  expect(decode).toHaveBeenCalledOnce();
  bitmapDisplay();
  expect(await convert(job, async () => null)).toBe("failed");
});

it("keeps decode failures local to the worker item and selects the qualified single-thread profile", async () => {
  const encode = vi.fn(() => still);
  vi.doMock("@jsquash/avif/codec/enc/avif_enc.js", () => ({ default: async () => ({ encode }) }));
  const worker = { postMessage: vi.fn(), onmessage: vi.fn() };
  vi.stubGlobal("self", worker);
  await import("./convert.worker");
  vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("Unreadable")));
  await worker.onmessage({ data: job });
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith("failed");
  bitmapDisplay();
  await worker.onmessage({ data: job });
  expect(encode).toHaveBeenCalledExactlyOnceWith(expect.any(Uint8ClampedArray), 2, 1, expect.objectContaining({
    quality: 50, qualityAlpha: 100, bitDepth: 8, subsample: 3, speed: 8,
  }));
  expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ name: job.name }));
  bitmapDisplay();
  await worker.onmessage({ data: { ...job, quality: 93, minimumSaving: 80 } });
  expect(encode).toHaveBeenLastCalledWith(expect.any(Uint8ClampedArray), 2, 1, expect.objectContaining({
    quality: 93, qualityAlpha: 100, bitDepth: 8, subsample: 3, speed: 8,
  }));
  expect(worker.postMessage).toHaveBeenLastCalledWith("insufficient");
  vi.doUnmock("@jsquash/avif/codec/enc/avif_enc.js");
});
