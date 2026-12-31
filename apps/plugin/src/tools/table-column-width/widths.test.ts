import { expect, it } from "vitest";
import { columnWidths } from "./widths";

const fit = (content: number[], room: number) => columnWidths(content, room, 16, 17);

it("keeps spare space outside a small table and counts native padding in the gap", () => {
  expect(fit([0, 32, 72, 176], 1000)).toEqual([64, 96, 136, 240]);
  expect(columnWidths([22, 60], 600, 20, 20)).toEqual([102, 140]);
});

it("reserves reading room before reducing short gaps together, then permits scrolling", () => {
  expect(fit([32, 64, 680], 481)).toEqual([96, 128, 257]);
  expect(fit([32, 64, 680], 353)).toEqual([72, 104, 177]);
  expect(fit([32, 64, 680], 240)).toEqual([52, 84, 177]);
  expect(fit([32, 64], 160)).toEqual([64, 96]);
});

it("shares space by need with a 1.5 cap and a floor even for several long columns", () => {
  expect(fit([400, 1000], 500)).toEqual([200, 300]);
  expect(fit([400, 1000], 380)).toEqual([177, 203]);
  expect(fit([400, 1000, 480], 300)).toEqual([177, 177, 177]);
  expect(fit([400, 416], 500)).toEqual([246, 254]);
  expect(fit([400, 1000, 400], 700)).toEqual([200, 300, 200]);
  expect(fit([176, 1024], 800)).toEqual([240, 560]);
});

it("rounds boundaries once so equal columns and fractional text widths still fit", () => {
  expect(fit([400, 400], 501)).toEqual([251, 250]);
  expect(fit([40.5, 80.5], 249)).toEqual([105, 144]);
  expect(fit([8.5, 10.5, 20.5, 920], 602).reduce((a, b) => a + b)).toBe(602);
});
