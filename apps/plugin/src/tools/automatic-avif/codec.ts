/// <reference types="@jsquash/avif/emscripten-types.d.ts" />
import createEncoder from "@jsquash/avif/codec/enc/avif_enc.js";
import { defaultOptions } from "@jsquash/avif/meta.js";

// Use the single-threaded binary even when the host supports shared
// memory. The 2.1.1 binary maps 3 to 4:4:4 (verified in av1C).
const profile = { ...defaultOptions, qualityAlpha: 100, speed: 8, subsample: 3, bitDepth: 8 };
let encoder: ReturnType<typeof createEncoder> | undefined;

export async function encode({ data, width, height }: ImageData, quality: number) {
  const codec = await (encoder ??= createEncoder());
  return codec.encode(data, width, height, { ...profile, quality });
}
