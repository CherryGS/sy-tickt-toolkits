import { describe, expect, it } from "vitest";
import { addressKey, markerName } from "./address";

const origin = "http://127.0.0.1:6806";

describe("night image addresses", () => {
  it.each([
    "assets/Example.jpg",
    "./assets/Example.jpg#part",
    "/assets/Example.jpg?style=thumb",
    "//127.0.0.1:6806/assets/Example.jpg",
    origin + "/assets/%45xample.jpg?style=thumb#section",
  ])("uses the same unqualified marker for %s", source => {
    expect(addressKey(source, origin)).toBe('["assets/Example.jpg",null]');
    expect(markerName(source, origin)).toBe(
      "090e1384d0e84351ee46463411b2664865141fceb372a77b678ada4c2b1492c2.dim",
    );
  });

  it("uses UTF-8, preserves case and decodes each part only once", () => {
    const src = "assets/%E7%9B%AE%E5%BD%95/My%20Picture.png?style=thumb&box=20250101000000-abcdefg";
    expect(addressKey(src, origin)).toBe('["assets/目录/My Picture.png","20250101000000-abcdefg"]');
    expect(markerName(src, origin)).toBe(
      "9dbd1448829ad0f7c9e0c9d7cac3d2a632806203cc7f5b8adfb6d1d61c2d6a14.dim",
    );
    expect(addressKey("assets/%2520.png?box=a&box=%61", origin)).toBe('["assets/%20.png","a"]');
    expect(markerName(src, origin)).not.toBe(markerName(src.toLowerCase(), origin));
    expect(markerName(src, origin)).not.toBe(markerName(src.replace("abcdefg", "aaaaaaa"), origin));
  });

  it.each([
    "", "assets/", "/assets//photo.jpg", "assets/%", "assets/../assets/photo.jpg",
    "assets/dir/%2e%2e/photo.jpg", "assets/%5cphoto.jpg", "assets\\photo.jpg",
    "img/photo.jpg", "emoji/photo.jpg", "/other/assets/photo.jpg", "file:///assets/photo.jpg",
    "data:image/png;base64,abc", "blob:http://127.0.0.1:6806/assets/photo.jpg",
    "https://127.0.0.1:6806/assets/photo.jpg", "//example.org/assets/photo.jpg",
    "assets/photo.jpg?box=", "assets/photo.jpg?box=%xx", "assets/photo.jpg?box=a&box=b",
  ])("rejects an unidentified, ambiguous or remote source %s", source => {
    expect(markerName(source, origin)).toBeUndefined();
  });
});
