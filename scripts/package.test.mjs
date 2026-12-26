import assert from "node:assert/strict";
import { cpSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { unzipSync } from "fflate";
import { artifacts, packagePlugin, sha256 } from "./lib/artifacts.mjs";

function fixture(t) {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, "tickt-package-"));
  t.after(() => {
    assert.equal(dirname(realpathSync(root)), parent);
    rmSync(root, { recursive: true, force: true });
  });
  const plugin = join(root, "apps/plugin");
  const dist = join(plugin, "dist");
  mkdirSync(plugin, { recursive: true });
  for (const path of ["LICENSE", "apps/plugin/package.json", "apps/plugin/public"]) {
    cpSync(join(import.meta.dirname, "..", path), join(root, path), { recursive: true });
  }
  cpSync(join(plugin, "public"), dist, { recursive: true });
  writeFileSync(join(dist, "index.js"), 'require("siyuan")');
  writeFileSync(join(dist, "move-check.js"), "fixture");
  const tag = "v" + JSON.parse(readFileSync(join(plugin, "package.json"))).version;
  return { root, dist, tag };
}

test("packages only runtime and marketplace files, even on a second run", t => {
  const { root, tag } = fixture(t);
  packagePlugin(artifacts(root, tag));
  const result = packagePlugin(artifacts(root, tag));
  const bytes = readFileSync(result.archive);
  assert.equal(result.sha256, sha256(bytes));
  assert.equal(result.size, bytes.length);
  const files = unzipSync(bytes);
  assert.deepEqual(Object.keys(files).sort(), ["LICENSE", "README.md", "README_zh_CN.md",
    "icon.png", "index.css", "index.js", "move-check.js", "plugin.json"]);
  assert.ok(readFileSync(join(root, "LICENSE")).equals(files.LICENSE));
});

test("rejects mismatched tags, stale or unexpected output and incomplete bundles", t => {
  const { root, dist, tag } = fixture(t);
  assert.throws(() => artifacts(root, tag + ".1"), /Release tag/);
  writeFileSync(join(dist, "move-check.js"), "");
  assert.throws(() => artifacts(root), /Empty build output/);
  writeFileSync(join(dist, "plugin.json"), "{}");
  assert.throws(() => artifacts(root), /stale/);
  writeFileSync(join(dist, "extra.txt"), "secret");
  assert.throws(() => artifacts(root), /Unexpected build output/);
});

test("refuses linked ZIP destinations", t => {
  const { root, dist } = fixture(t);
  linkSync(join(root, "LICENSE"), join(dist, "package.zip"));
  assert.throws(() => artifacts(root), /ordinary file/);
});
