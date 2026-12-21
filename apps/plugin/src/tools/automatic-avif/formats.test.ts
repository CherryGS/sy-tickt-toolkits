import { expect, it } from "vitest";
import { isStillAvif, sourceFormat } from "./formats";

function bytes(hex: string) {
  return Uint8Array.from(hex.match(/../g)!, pair => Number.parseInt(pair, 16));
}

// Use actual PNG chunk checksums so metadata and mode exclusions are
// tested independently of damaged-file rejection.
const signature = "89504e470d0a1a0a";
const rgb = "0000000d4948445200000001000000010802000000907753de";
const rgba = "0000000d49484452000000010000000108060000001f15c489";
const rgbData = "0000000c49444154789c63f8df700f0004df025ed9585102";
const rgbaData = "0000000d49444154789c63f8df70af1e0007bc02dd756e3ee8";
const end = "0000000049454e44ae426082";

async function sniff(hex: string) {
  return await sourceFormat(new File([bytes(hex)], "mislabeled.gif", { type: "image/gif" })) === "supported";
}

it("recognizes RGB and RGBA PNG by contents and rejects invalid or unqualified chunks", async () => {
  const png = signature + rgb + rgbData + end;
  expect(await sniff(png)).toBe(true);
  expect(await sniff(signature + rgba + "000000017352474200aece1ce9" + rgbaData + end)).toBe(true);
  for (const chunk of [
    "000000086163544c0000000200000000f38d9370", // acTL
    "0000001a6663544c00000000000000000000000000000000000000000000000000000491c706", // fcTL
    "0000000369434350000000ded083b1", // iCCP
    "0000000467414d4100015f9047cbd8a5", // nonstandard gamma
    "0000000463494350091009019ce198b7", // cICP
  ]) {
    expect(await sniff(signature + rgb + chunk + rgbData + end)).toBe(false);
  }
  for (const header of ["0000000d4948445200000001000000011002000000c0e78f9d",
    "0000000d494844520000000100000001080300000028cb34bb"]) {
    expect(await sniff(signature + header + rgbData + end)).toBe(false);
  }
  expect(await sniff(png.replace("d9585102", "d9585103"))).toBe(false);
  expect(await sniff(png.slice(0, -4))).toBe(false);
  expect(await sniff(png + "00")).toBe(false);
  expect(await sourceFormat(new File(["not a PNG file"], "photo.png", { type: "image/png" }))).toBe("unknown");
});

it("checks JPEG frame mode, scan markers and the end of the single image", async () => {
  // Framing only. The browser decoder must also accept the compressed data.
  const frame = "ffc00011080001000103011100021100031100";
  const scan = "ffda000c03010002000300003f0001ff0012ffd034";
  const jpeg = "ffd8" + frame + scan + "ffd9";
  expect(await sniff(jpeg)).toBe(true);
  expect(await sniff(jpeg.replace("ffc0", "ffc2").replace("ffd9", scan + "ffd9"))).toBe(true);
  for (const invalid of [
    jpeg.replace("1108", "110c"), jpeg.replace("0103", "0104"),
    jpeg.replace("ffd8", "ffd8ffe200044943"), jpeg.replace(frame, frame + frame),
    jpeg.replace("000c", "ffff"), jpeg.slice(0, -4), jpeg + jpeg,
  ]) expect(await sniff(invalid)).toBe(false);
});

it("checks declared and actual WebP chunks for animation, color, padding and stillness", async () => {
  const vp8 = "565038200b0000001000009d012a010001000000";
  const lossless = "5650384c060000002f0000000000";
  const extended = "565038580a00000000000000000000000000";
  const alpha = "414c5048020000000000";
  const riff = (chunks: string) =>
    "52494646" + (chunks.length / 2 + 4).toString(16).padStart(2, "0") + "00000057454250" + chunks;
  expect(await sniff(riff(vp8))).toBe(true);
  expect(await sniff(riff(lossless))).toBe(true);
  expect(await sniff(riff(extended.replace("0a00000000", "0a00000010") + alpha + vp8))).toBe(true);
  for (const chunks of [
    extended.replace("0a00000000", "0a00000002") + vp8, // animation flag
    extended.replace("0a00000000", "0a00000020") + vp8, // ICC flag
    extended + "414e494d06000000000000000000" + vp8, // ANIM
    extended + vp8 + "414e4d46020000000000", // ANMF
    vp8 + lossless, alpha + vp8, vp8.slice(0, -2), lossless.replace("2f", "00"),
  ]) expect(await sniff(riff(chunks))).toBe(false);
  expect(await sniff(riff(vp8) + "00")).toBe(false);
});

it("checks AVIF brands, exact box lengths and absence of sequence tracks", () => {
  const ftyp = "0000001466747970617669660000000061766966";
  const boxes = "000000096d65746100000000096d64617400";
  expect(isStillAvif(bytes(ftyp + boxes))).toBe(true);
  for (const invalid of [
    ftyp.replace("61766966", "61766973") + boxes,
    ftyp.slice(0, -2) + "73" + boxes,
    ftyp + boxes + "000000086d6f6f76",
    ftyp + boxes.slice(0, -2), ftyp, signature + rgb + rgbData + end,
  ]) expect(isStillAvif(bytes(invalid))).toBe(false);
});
