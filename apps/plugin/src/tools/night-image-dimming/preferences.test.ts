import { expect, it, vi } from "vitest";
import { Preferences, type Storage } from "./preferences";

function workspace() {
  const files = new Set<string>();
  const storage: Storage = {
    list: async () => new Set(files),
    write: async (path, present) => {
      const name = path.split("/").at(-1)!;
      if (present) files.add(name);
      else files.delete(name);
    },
    report: vi.fn(),
  };
  return { files, storage, open: () => new Preferences(storage, vi.fn()) };
}

it("writes only the chosen address across windows and reads the last stored choice on reopen", async () => {
  const { files, open } = workspace();
  const a = open();
  const b = open();
  await Promise.all([a.readIfNeeded(), b.readIfNeeded()]);
  await Promise.all([a.set("one", true), b.set("two", true)]);
  expect(files).toEqual(new Set(["one", "two"]));
  expect(b.isDimmed("one")).toBe(false);
  await a.set("one", false);
  expect(files).toEqual(new Set(["two"]));
  await b.set("one", true);
  const c = open();
  await c.readIfNeeded();
  expect(c.isDimmed("one")).toBe(true);
  expect(c.isDimmed("two")).toBe(true);
  expect(a.isDimmed("one")).toBe(false);
});

it("a retry cannot overwrite newer writes or confirm a failure that happened during the read", async () => {
  const { storage, open } = workspace();
  const choices = open();
  await choices.readIfNeeded();
  const write = vi.spyOn(storage, "write").mockRejectedValueOnce(new Error());
  await choices.set("one", true);
  expect(choices.available("one")).toBe(false);
  let resolve!: (names: Set<string>) => void;
  vi.spyOn(storage, "list").mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const reading = choices.readIfNeeded();
  await choices.set("two", true);
  write.mockRejectedValueOnce(new Error());
  await choices.set("three", true);
  resolve(new Set(["one", "three"]));
  await reading;
  expect(choices.isDimmed("one")).toBe(true);
  expect(choices.available("one")).toBe(true);
  expect(choices.isDimmed("two")).toBe(true);
  expect(choices.isDimmed("three")).toBe(false);
  expect(choices.available("three")).toBe(false);
  await choices.readIfNeeded();
  expect(choices.available("three")).toBe(true);
  expect(choices.isDimmed("three")).toBe(false);
  expect(write).toHaveBeenCalledTimes(3);
});
