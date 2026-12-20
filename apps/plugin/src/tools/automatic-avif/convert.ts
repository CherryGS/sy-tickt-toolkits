import { isStillAvif, isSupportedSource } from "./formats";
import { candidateFile, type Conversion } from "./selection";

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

export async function convert(job: Conversion, encode: (image: ImageData) => Promise<Uint8Array | null>) {
  if (!await isSupportedSource(job.file)) return null;
  const source = await displayedPixels(job.file);
  const bytes = await encode(source);
  if (!bytes || !isStillAvif(bytes)) return null;
  const candidate = candidateFile(bytes, job);
  if (!candidate || !matchesDisplay(source, await displayedPixels(candidate))) return null;
  return candidate;
}
