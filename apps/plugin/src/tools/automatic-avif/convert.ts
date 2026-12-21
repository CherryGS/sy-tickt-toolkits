import { isStillAvif, sourceFormat } from "./formats";
import { candidateFile, type Conversion, type Outcome } from "./selection";

async function displayedPixels(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = image;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Unavailable canvas");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height);
    if (context.isContextLost()) throw new Error("Lost canvas");
    return pixels;
  } finally {
    image.close();
  }
}

function matchesDisplay(source: ImageData, result: ImageData) {
  if (source.width !== result.width || source.height !== result.height) return false;
  for (let i = 3; i < source.data.length; i += 4) {
    if (source.data[i] !== result.data[i]) return false;
  }
  return true;
}

export async function convert(job: Conversion, encode: (image: ImageData) => Promise<Uint8Array | null>): Promise<Outcome> {
  // Until we can read the format, a failed file in a mixed paste counts
  // only when its name or MIME type identifies it as an image.
  const format = await sourceFormat(job.file).catch(() => "unavailable" as const);
  if (format !== "supported") return format;
  const source = await displayedPixels(job.file);
  const bytes = await encode(source);
  if (!bytes || !isStillAvif(bytes)) return "failed";
  const candidate = candidateFile(bytes, job);
  if (!candidate) return "insufficient";
  if (!matchesDisplay(source, await displayedPixels(candidate))) return "failed";
  return candidate;
}
