import { mkdtempSync, mkdirSync, existsSync, rmSync, writeFileSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Server } from "node:net";
import { expect, it, vi } from "vitest";
import { deviceStore } from "./device";
import { cleanup, loopbackPort } from "./runtime";

it("probes only IPv4 loopback and releases the port before desktop launch", async () => {
  const listen = vi.spyOn(Server.prototype, "listen");
  try {
    const port = await loopbackPort(process);
    expect(listen).toHaveBeenCalledWith(0, "127.0.0.1", expect.any(Function));
    expect(listen.mock.contexts[0]).toHaveProperty("listening", false);
    expect(port).toBeGreaterThan(1024);
    expect(port).not.toBe(6806);
  } finally {
    listen.mockRestore();
  }
});

it.runIf(process.platform === "win32")("serializes Windows users of the tool and shares only a local receipt", async () => {
  const root = mkdtempSync(join(tmpdir(), "sy-block-check-"));
  try {
    const node = { ...process, env: { LOCALAPPDATA: root } };
    const first = deviceStore(node);
    const second = deviceStore(node);
    await first.exclusive(async () => {
      first.write({ status: "pending", attempt: "run", key: "version" });
      expect(second.read()?.status).toBe("pending");
      await expect(second.exclusive(async () => {})).rejects.toThrow();
    });
    await second.exclusive(async () => {
      second.write({ status: "passed", attempt: "run", key: "version" });
    });
    expect(first.read()?.status).toBe("passed");
    writeFileSync(join(root, "sy-tickt-toolkits/block-move.json"), "invalid");
    expect(() => first.read()).toThrow();
  } finally {
    rmSync(root, { recursive: true });
  }
});

it("rejects unknown directory links without entering the linked folder", async () => {
  const root = mkdtempSync(join(tmpdir(), "sy-block-check-"));
  const foreign = mkdtempSync(join(tmpdir(), "sy-external-test-"));
  const link = join(root, "link");
  try {
    writeFileSync(join(foreign, "kept"), "sample");
    symlinkSync(foreign, link, "junction");
    await expect(cleanup(process, root)).rejects.toThrow();
    expect(existsSync(join(foreign, "kept"))).toBe(true);
    unlinkSync(link);
    mkdirSync(join(root, "scratch"));
    await cleanup(process, root);
    expect(existsSync(root)).toBe(false);
  } finally {
    rmSync(root, { force: true, recursive: true });
    rmSync(foreign, { force: true, recursive: true });
  }
});
