import { expect, it } from "vitest";
import { classify, type Tag } from "./classify";

function tag(label: string): Tag {
  return { name: label, label, depth: 0, count: 3, children: null };
}

const project = (...labels: string[]) => classify(labels.map(tag), label => label);
const names = (items?: Tag[] | null) => items?.map(item => item.name);

it("attaches in host order even when descendants precede their parents", () => {
  const data = ["C123.01.2 - X", "C123.1 - A", "C123.01 - B", "C - R", "C123.12 - C",
    "work", "C123 - Parent - Title", "C1 - Child"].map(tag);
  const before = structuredClone(data);
  const { roots, parents } = classify(data, label => label);
  expect(names(roots)).toEqual(["C - R", "work"]);
  const parent = roots[0]?.children?.[0]?.children?.[0];
  expect(parent).toMatchObject({ name: "C123 - Parent - Title", depth: 2, count: 3 });
  expect(names(parent?.children)).toEqual(["C123.1 - A", "C123.01 - B", "C123.12 - C"]);
  expect(parent?.children?.[1]?.children?.[0]).toMatchObject({ name: "C123.01.2 - X", depth: 4 });
  expect(parents).toEqual(new Set(["C - R", "C1 - Child", "C123 - Parent - Title", "C123.01 - B"]));
  expect(data).toEqual(before);
});

it("skips ambiguous codes but retains all their titles", () => {
  const { roots } = project("C1 - 一", "C12 - 二", "C1 - 三", "C - 根", "X12 - Alone");
  expect(names(roots)).toEqual(["C - 根", "X12 - Alone"]);
  expect(names(roots[0]?.children)).toEqual(["C1 - 一", "C12 - 二", "C1 - 三"]);
});

it("leaves native branches intact and excludes them from parent selection", () => {
  const branch = { ...tag("C1 - Native"), children: [{ ...tag("C1 - Native/child"), depth: 1 }] };
  const { roots } = classify([branch, tag("C12 - Flat"), tag("C - Root")], label => label);
  expect(roots[0]).toBe(branch);
  expect(names(roots[1]?.children)).toEqual(["C12 - Flat"]);
});

it("matches only the literal grammar on decoded labels", () => {
  const labels = ["C - Root", " C1 - X", "c1 - X", "C１ - X", "C1-X", "C1  - X",
    "C1 -  X", "C1 - \tX", "C1 - ", "C1.1 - X", "C1234 - X", "C123. - X",
    "C123..1 - X", "C123.1a - X", "C123.1 - X/Y", "C123.1\u00a0- X"];
  expect(names(project(...labels).roots)).toEqual(labels);
  const long = "C000." + "0".repeat(20_000);
  const { roots } = project(long + " - X", long + ".123 - Y");
  expect(names(roots[0]?.children)).toEqual([long + ".123 - Y"]);
  const encoded = tag("C - &#32;Title");
  expect(classify([encoded, tag("C1 - X")], s => s.replace("&#32;", " ")).roots).toHaveLength(2);
});
