// A successful bitmap decode can mean the first frame of an animation.
// Check the container and the qualified pixel modes before decoding.
function tag(data: DataView, offset: number) {
  return String.fromCharCode(data.getUint8(offset), data.getUint8(offset + 1),
    data.getUint8(offset + 2), data.getUint8(offset + 3));
}

const srgbChromaticity = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];

// Bound both fragmented JPEG profiles and inflated PNG metadata. Qualify
// ordinary RGB matrix/curve profiles here. The browser owns color conversion.
const maxProfileBytes = 1024 * 1024;

function rgbProfile(bytes: Uint8Array) {
  if (bytes.length < 132 || bytes.length > maxProfileBytes) return false;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (data.getUint32(0) !== bytes.length || ![2, 4].includes(data.getUint8(8)) ||
      !["mntr", "scnr"].includes(tag(data, 12)) || tag(data, 16) !== "RGB " ||
      tag(data, 20) !== "XYZ " || tag(data, 36) !== "acsp") return false;
  const tableEnd = 132 + data.getUint32(128) * 12;
  if (tableEnd > bytes.length) return false;
  const required = new Set(["rXYZ", "gXYZ", "bXYZ", "rTRC", "gTRC", "bTRC"]);
  const seen = new Set<string>();
  for (let i = 132; i < tableEnd; i += 12) {
    const key = tag(data, i);
    const start = data.getUint32(i + 4);
    const length = data.getUint32(i + 8);
    if (start < tableEnd || start % 4 || length < 8 || start + length > bytes.length) return false;
    if (seen.has(key) || key === "cicp" || key.startsWith("A2B")) return false;
    seen.add(key);
    if (!required.delete(key)) continue;
    const type = tag(data, start);
    if (key.endsWith("XYZ")) {
      if (type !== "XYZ " || length !== 20) return false;
    } else if (type === "curv") {
      if (length < 12 || length < 12 + data.getUint32(start + 8) * 2) return false;
    } else if (type === "para" && length >= 12) {
      const params = [1, 3, 4, 5, 7][data.getUint16(start + 8)];
      if (!params || length < 12 + params * 4) return false;
    } else return false;
  }
  return !required.size;
}

async function pngProfile(chunk: Uint8Array<ArrayBuffer>) {
  const nameEnd = chunk.indexOf(0);
  if (nameEnd < 1 || nameEnd > 79 || chunk[nameEnd + 1] !== 0) return false;
  try {
    const stream = new Blob([chunk.subarray(nameEnd + 2)]).stream().pipeThrough(new DecompressionStream("deflate"));
    const reader = stream.getReader();
    const bytes = new Uint8Array(maxProfileBytes);
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return rgbProfile(bytes.subarray(0, length));
      if (length + value.length > maxProfileBytes) {
        await reader.cancel();
        return false;
      }
      bytes.set(value, length);
      length += value.length;
    }
  } catch {
    return false;
  }
}

// Some display decoders tolerate damaged chunks. Their type (including
// animation and color information) must be reliable for selection.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return value;
});

function validChecksum(data: DataView, start: number, end: number) {
  let crc = -1;
  for (let i = start; i < end; i++) {
    crc = crcTable[(crc ^ data.getUint8(i)) & 0xff]! ^ (crc >>> 8);
  }
  return ~crc === data.getInt32(end);
}

async function png(data: DataView<ArrayBuffer>) {
  if (data.byteLength < 33 || data.getUint32(8) !== 13 || tag(data, 12) !== "IHDR" ||
      !validChecksum(data, 12, 29) || !data.getUint32(16) || !data.getUint32(20) ||
      data.getUint8(24) !== 8 || ![2, 6].includes(data.getUint8(25)) ||
      data.getUint16(26) !== 0 || data.getUint8(28) > 1) return false;
  const seen = new Set<string>();
  let pixels = false;
  let endOfPixels = false;
  for (let offset = 33; offset + 12 <= data.byteLength;) {
    const size = data.getUint32(offset);
    const kind = tag(data, offset + 4);
    const start = offset + 8;
    offset += size + 12;
    if (offset > data.byteLength || !validChecksum(data, start - 4, start + size)) return false;
    if (pixels && kind !== "IDAT") endOfPixels = true;
    if (["sRGB", "iCCP", "cHRM", "gAMA", "eXIf"].includes(kind)) {
      if (pixels || seen.has(kind)) return false;
      seen.add(kind);
    }
    switch (kind) {
      case "IEND":
        return size === 0 && pixels && offset === data.byteLength;
      case "IDAT":
        if (endOfPixels) return false;
        if (size) pixels = true;
        break;
      case "gAMA":
        if (size !== 4 || data.getUint32(start) !== 45455) return false;
        break;
      case "cHRM":
        if (size !== 32 || srgbChromaticity.some((value, i) => data.getUint32(start + 4 * i) !== value)) return false;
        break;
      case "sRGB":
        if (seen.has("iCCP") || size !== 1 || data.getUint8(start) > 3) return false;
        break;
      case "iCCP":
        if (seen.has("sRGB") || !await pngProfile(new Uint8Array(data.buffer, data.byteOffset + start, size))) return false;
        break;
      case "eXIf": case "pHYs": case "tIME": case "bKGD":
      case "tEXt": case "zTXt": case "iTXt":
        break;
      default:
        // Includes APNG chunks and HDR signaling.
        return false;
    }
  }
  return false;
}

function jpeg(data: DataView) {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const parts: Uint8Array[] = [];
  let partCount = 0, profileSize = 0;
  let frame = false;
  let scans = 0;
  let inScan = false;
  // Follow every scan through to the sole EOI. Stuffed 0xff and restart
  // markers inside compressed data do not begin new segments.
  for (let offset = 2; offset < bytes.length;) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) return scans > 0 && offset === bytes.length;
    if (marker === undefined || offset + 2 > bytes.length) return false;
    if (inScan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) {
      offset = bytes.indexOf(0xff, offset);
      if (offset < 0) return false;
      continue;
    }
    const size = data.getUint16(offset);
    if (size < 2 || offset + size > bytes.length) return false;
    inScan = marker === 0xda;
    if (marker === 0xc0 || marker === 0xc2) {
      if (frame || size !== 17 || bytes[offset + 2] !== 8 || bytes[offset + 7] !== 3 ||
          !data.getUint16(offset + 3) || !data.getUint16(offset + 5)) return false;
      frame = true;
    } else if (marker === 0xe2) {
      // APP2 can also carry MPF (multiple pictures). Accept only a complete
      // sequence of ICC_PROFILE segments before the first scan.
      if (scans || size <= 16 ||
          String.fromCharCode(...bytes.subarray(offset + 2, offset + 14)) !== "ICC_PROFILE\0") return false;
      const count = data.getUint8(offset + 15);
      if (!count || (partCount && count !== partCount) || parts.length >= count ||
          data.getUint8(offset + 14) !== parts.length + 1) return false;
      partCount = count;
      profileSize += size - 16;
      if (profileSize > maxProfileBytes) return false;
      parts.push(bytes.subarray(offset + 16, offset + size));
    } else if (inScan) {
      if (!frame || size < 8 || size > 12 || size !== 6 + 2 * data.getUint8(offset + 2)) return false;
      if (!scans && partCount) {
        if (parts.length !== partCount) return false;
        const profile = new Uint8Array(profileSize);
        let position = 0;
        for (const part of parts) {
          profile.set(part, position);
          position += part.length;
        }
        if (!rgbProfile(profile)) return false;
      }
      scans++;
    } else if (![0xc4, 0xdb, 0xdd, 0xe0, 0xe1, 0xfe].includes(marker)) {
      // Reject nonstandard frame modes, secondary images and unsupported color transforms.
      return false;
    }
    offset += size;
    if (inScan) {
      offset = bytes.indexOf(0xff, offset);
      if (offset < 0) return false;
    }
  }
  return false;
}

function webp(data: DataView) {
  if (data.getUint32(4, true) + 8 !== data.byteLength) return false;
  let pixels = false;
  let flags = 0;
  let alpha = false;
  let width = 0;
  let height = 0;
  for (let offset = 12; offset < data.byteLength;) {
    if (offset + 8 > data.byteLength) return false;
    const kind = tag(data, offset);
    const size = data.getUint32(offset + 4, true);
    const start = offset + 8;
    if (!size || start + size > data.byteLength) return false;
    if (kind === "VP8X") {
      // Only ICC, alpha, EXIF and XMP flags. Refuse animation and reserved bits.
      if (offset !== 12 || size !== 10) return false;
      flags = data.getUint32(start, true);
      if (flags & ~0x3c) return false;
      width = (data.getUint32(start + 4, true) & 0xffffff) + 1;
      height = (data.getUint32(start + 6, true) >>> 8) + 1;
    } else if (kind === "ICCP") {
      if (!(flags & 0x20) || offset !== 30 ||
          !rgbProfile(new Uint8Array(data.buffer, data.byteOffset + start, size))) return false;
      flags &= ~0x20;
    } else if (kind === "ALPH") {
      if (!(flags & 0x10) || pixels || alpha) return false;
      alpha = true;
    } else if (kind === "VP8 ") {
      if (pixels || size <= 10 || alpha !== Boolean(flags & 0x10) ||
          (data.getUint8(start) & 1) || (data.getUint32(start + 2) & 0xffffff) !== 0x9d012a) return false;
      if (width && ((data.getUint16(start + 6, true) & 0x3fff) !== width ||
          (data.getUint16(start + 8, true) & 0x3fff) !== height)) return false;
      pixels = true;
    } else if (kind === "VP8L") {
      if (pixels || alpha || size <= 5 || data.getUint8(start) !== 0x2f) return false;
      const header = data.getUint32(start + 1, true);
      if (header >>> 29 || (width && ((header & 0x3fff) + 1 !== width ||
          ((header >>> 14) & 0x3fff) + 1 !== height))) return false;
      pixels = true;
    } else if (kind === "EXIF" && pixels && (flags & 8)) {
      flags &= ~8;
    } else if (kind === "XMP " && pixels && (flags & 4)) {
      flags &= ~4;
    } else {
      return false;
    }
    offset = start + size;
    if (size % 2 && (offset >= data.byteLength || data.getUint8(offset++) !== 0)) return false;
  }
  return pixels && !(flags & 0x2c);
}

export async function sourceFormat(file: File) {
  // Sniff only the header of unrelated files in a mixed paste.
  if (file.size < 12) return "unknown";
  const header = new DataView(await file.slice(0, 12).arrayBuffer());
  const signature = tag(header, 0);
  const check = signature === "\x89PNG" && header.getUint32(4) === 0x0d0a1a0a ? png
    : header.getUint16(0) === 0xffd8 ? jpeg
    : signature === "RIFF" && tag(header, 8) === "WEBP" ? webp
    : undefined;
  if (!check) return "unknown";
  return await check(new DataView(await file.arrayBuffer())) ? "supported" : "unsupported";
}

export function isStillAvif(bytes: Uint8Array) {
  // Accept only the still item layout produced by the bundled encoder.
  // A sequence (avis brand or moov tracks) must never pass as a still.
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  for (const kind of ["ftyp", "meta", "mdat"]) {
    if (offset + 8 > bytes.length || tag(data, offset + 4) !== kind) return false;
    const size = data.getUint32(offset);
    if (size <= 8 || offset + size > bytes.length) return false;
    if (kind === "ftyp") {
      if (size < 20 || size % 4 || tag(data, 8) !== "avif") return false;
      for (let i = 16; i < size; i += 4) {
        if (tag(data, i) === "avis") return false;
      }
    }
    offset += size;
  }
  return offset === bytes.length;
}
