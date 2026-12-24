import { expect, it, vi } from "vitest";
import { currentPass, verify, verificationKey, type Receipt, type Store } from "./eligibility";

const version = { ui: "3.9.0", kernel: "3.9.0", frontend: "desktop", backend: "windows", electron: "44" };
const key = verificationKey(version);

function memory() {
  let record: Receipt = { key, status: "passed", attempt: "previous" };
  const store: Store = {
    read: () => record,
    write: next => { record = next; },
    exclusive: work => work(),
  };
  return store;
}

it("requires a matching Windows desktop, both SiYuan versions and current revisions", () => {
  for (const patch of [{ ui: "" }, { kernel: "3.9.1" }, { frontend: "browser-desktop" }, { backend: "linux" }, { electron: "" }]) {
    expect(verificationKey({ ...version, ...patch })).toBe("");
  }
  const store = memory();
  expect(currentPass(store, key)).toBe("previous");
  for (const mismatch of [key.replaceAll("3.9.0", "3.9.1"), key.replace("drag-2", "drag-1"),
    key.replace("suite-2", "suite-1"), verificationKey({ ...version, electron: "45" })]) {
    expect(currentPass(store, mismatch)).toBe("");
  }
  expect(currentPass({ ...store, read() { throw Error(); } }, key)).toBe("");
});

it("removes a prior pass before launch and waits for the entire check including cleanup", async () => {
  const store = memory();
  const started = vi.fn();
  await verify(store, () => key, async () => {
    expect(started).toHaveBeenCalledOnce();
    expect(currentPass(store, key)).toBe("");
    expect(store.read()?.status).toBe("pending");
  }, () => true, started);
  expect(currentPass(store, key)).toBeTruthy();
  expect(currentPass(store, key)).not.toBe("previous");
});

it.each(["cleanup", "version", "stale", "unload"])("fails closed after %s", async condition => {
  const store = memory();
  let active = true;
  let version = key;
  await expect(verify(store, () => version, async () => {
    if (condition === "cleanup") throw Error("cleanup");
    if (condition === "version") version = "changed";
    if (condition === "stale") store.write({ status: "pending", attempt: "next", key });
    if (condition === "unload") active = false;
  }, () => active, vi.fn())).rejects.toThrow();
  expect(currentPass(store, key)).toBe("");
  if (condition === "stale") expect(store.read()?.attempt).toBe("next");
});
