import { expect, it } from "vitest";
import { classify, type Tag } from "./classify";

function tag(label: string): Tag {
  return { name: label, label, depth: 0, count: 3, children: null };
}

const project = (...labels: string[]) => classify(labels.map(tag), label => label);
const names = (items?: Tag[] | null) => items?.map(item => item.name);

it("uses the longest unambiguous prefix across group boundaries, regardless of input order", () => {
  const data = ["C123.123.4 - X", "C123.A - A", "C123.1 - A", "C - R", "C123.12 - C",
    "work", "C123 - Parent - Title", "C1 - Child", "C123.123 - D"].map(tag);
  const before = structuredClone(data);
  const { roots, parents } = classify(data, label => label);
  expect(names(roots)).toEqual(["C - R", "work"]);
  const parent = roots[0]?.children?.[0]?.children?.[0];
  expect(parent).toMatchObject({ name: "C123 - Parent - Title", depth: 2, count: 3 });
  expect(names(parent?.children)).toEqual(["C123.1 - A", "C123.A - A"]);
  const child = parent?.children?.[0]?.children?.[0];
  expect(child).toMatchObject({ name: "C123.12 - C", depth: 4 });
  expect(child?.children?.[0]).toMatchObject({ name: "C123.123 - D", depth: 5 });
  expect(child?.children?.[0]?.children?.[0]).toMatchObject({ name: "C123.123.4 - X", depth: 6 });
  expect(parents).toEqual(new Set(["C - R", "C1 - Child", "C123 - Parent - Title",
    "C123.1 - A", "C123.12 - C", "C123.123 - D"]));
  expect(data).toEqual(before);
});

it("orders formal siblings by ASCII and keeps native and temporary root positions", () => {
  const { roots } = project("Y - Books", "CA5 - X", "work", "Z - Temp", "C - Books",
    "CZ - Z", "CA - A", "Z1 - Temp", "Z1 - Other", "Z12 - X", "C9 - Nine", "C0 - Zero");
  expect(names(roots)).toEqual(["C - Books", "work", "Z - Temp", "Y - Books",
    "Z1 - Temp", "Z1 - Other", "Z12 - X"]);
  expect(names(roots[0]?.children)).toEqual(["C0 - Zero", "C9 - Nine", "CA - A", "CZ - Z"]);
  expect(names(roots[0]?.children?.[2]?.children)).toEqual(["CA5 - X"]);
});

it("preserves zeroes and supports arbitrarily many three-character groups", () => {
  const long = "A000" + ".00Z".repeat(7_000);
  const { roots } = project(long + ".A - Leaf", "A000.0 - Zero", long + " - Long",
    "A000 - Root", "A000.00 - Two", "A000.Z - Other");
  const first = roots[0]?.children;
  expect(names(first)).toEqual(["A000.0 - Zero", "A000.Z - Other"]);
  const second = first?.[0]?.children?.[0];
  expect(second?.name).toBe("A000.00 - Two");
  expect(names(second?.children)).toEqual([long + " - Long"]);
  expect(names(second?.children?.[0]?.children)).toEqual([long + ".A - Leaf"]);
});

it("skips ambiguous codes but retains all their titles", () => {
  const { roots } = project("C1 - 一", "C12 - 二", "C1 - 三", "C - 根", "X12 - Alone");
  expect(names(roots)).toEqual(["C - 根", "X12 - Alone"]);
  expect(names(roots[0]?.children)).toEqual(["C1 - 一", "C1 - 三", "C12 - 二"]);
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
    "C123..1 - X", "C123.1a - X", "C123.1 - X/Y", "C123.1\u00a0- X",
    "C123.1.2 - X", "C123.1234 - X", "C123.123. - X", "C1 - X\nY"];
  expect(names(project(...labels).roots)).toEqual(labels);
  const encoded = tag("C - &#32;Title");
  expect(classify([encoded, tag("C1 - X")], s => s.replace("&#32;", " ")).roots).toHaveLength(2);
});
