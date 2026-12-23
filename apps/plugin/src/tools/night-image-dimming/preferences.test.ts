import { expect, it, vi } from "vitest";
import { Preferences, type Records, type Storage, type Treatment } from "./preferences";

function workspace() {
  const files = new Map<string, Treatment>();
  const storage: Storage = {
    list: async () => new Map([...files.keys()].map(name => [name, "regular"])),
    read: async path => files.get(path.split("/").at(-1)!)!,
    write: async (path, choice) => {
      const name = path.split("/").at(-1)!;
      if (choice === "default") files.delete(name);
      else files.set(name, choice);
    },
    report: vi.fn(),
  };
  return { files, storage, open: () => new Preferences(storage, vi.fn()) };
}

it("writes only the chosen address across windows and resolves saved records on demand", async () => {
  const { files, storage, open } = workspace();
  const read = vi.spyOn(storage, "read");
  const a = open();
  const b = open();
  await Promise.all([a.readIfNeeded(), b.readIfNeeded()]);
  await Promise.all([a.set("one", "dim"), b.set("two", "invert")]);
  expect(files).toEqual(new Map([["one", "dim"], ["two", "invert"]]));
  expect(b.choice("one")).toBe("default");
  await a.set("one", "default");
  expect(files).toEqual(new Map([["two", "invert"]]));
  await b.set("one", "dim");
  const c = open();
  await c.readIfNeeded();
  expect(read).not.toHaveBeenCalled();
  expect(c.available("one")).toBe(false);
  expect(c.choice("one")).toBe("default");
  expect(c.choice("one")).toBe("default");
  await Promise.resolve();
  expect(c.choice("one")).toBe("dim");
  expect(read).toHaveBeenCalledOnce();
  expect(c.available("two")).toBe(false);
  c.choice("two");
  await Promise.resolve();
  expect(c.choice("two")).toBe("invert");
  expect(a.choice("one")).toBe("default");
});

it("a retry cannot overwrite newer writes or confirm a failure that happened during the read", async () => {
  const { files, storage, open } = workspace();
  const choices = open();
  await choices.readIfNeeded();
  const write = vi.spyOn(storage, "write").mockRejectedValueOnce(new Error());
  await choices.set("one", "dim");
  expect(choices.available("one")).toBe(false);
  let resolve!: (names: Records) => void;
  vi.spyOn(storage, "list").mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const reading = choices.readIfNeeded("one");
  await choices.set("two", "dim");
  write.mockRejectedValueOnce(new Error());
  await choices.set("three", "dim");
  files.set("one", "invert");
  resolve(new Map([["one", "regular"], ["three", "regular"]]));
  await reading;
  expect(choices.choice("one")).toBe("invert");
  expect(choices.available("one")).toBe(true);
  expect(choices.choice("two")).toBe("dim");
  expect(choices.choice("three")).toBe("default");
  expect(choices.available("three")).toBe(false);
  await choices.readIfNeeded("three");
  expect(choices.available("three")).toBe(true);
  expect(choices.choice("three")).toBe("default");
  expect(write).toHaveBeenCalledTimes(3);
});

it("withholds blocked paths, retries on menu open and ignores an unchanged selection", async () => {
  const { storage, open } = workspace();
  vi.spyOn(storage, "list").mockResolvedValueOnce(new Map([["one", "blocked"]]));
  const write = vi.spyOn(storage, "write");
  const prefs = open();
  await prefs.readIfNeeded();
  expect(prefs.choice("one")).toBe("default");
  expect(prefs.available("one")).toBe(false);
  expect(storage.report).not.toHaveBeenCalled();
  await prefs.set("one", "dim");
  await prefs.readIfNeeded("one");
  expect(prefs.available("one")).toBe(true);
  await prefs.set("one", "default");
  expect(write).not.toHaveBeenCalled();
});
