import { encode } from "./codec";
import { convert } from "./convert";
import type { Conversion } from "./selection";

self.onmessage = async ({ data }: MessageEvent<Conversion>) => {
  try {
    self.postMessage(await convert(data, encode));
  } catch {
    // A single unreadable file or failed encode must not discard prior
    // selections or prevent processing of the rest of this batch.
    self.postMessage("failed");
  }
};
