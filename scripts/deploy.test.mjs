import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { pluginId } from "./lib/artifacts.mjs";
import { deployPlugin } from "./lib/deployment.mjs";

function fixture(t) {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, "tickt-deploy-"));
  t.after(() => {
    assert.equal(dirname(realpathSync(root)), parent);
    rmSync(root, { recursive: true, force: true });
  });
  const workspace = join(root, "workspace");
  const dist = join(root, "dist");
  const target = join(workspace, "data/plugins", pluginId);
  for (const path of [dist, join(workspace, "conf"), dirname(target)]) mkdirSync(path, { recursive: true });
  const files = { "plugin.json": JSON.stringify({ name: pluginId }), "index.js": "new", "move-check.js": "fixture" };
  return { target, workspace, dist, files, deploy: () => deployPlugin(workspace, { dist, files }) };
}

test("backs up an unmarked installation once, including its original assets", t => {
  const { target, files, workspace, deploy } = fixture(t);
  mkdirSync(join(target, "assets"), { recursive: true });
  writeFileSync(join(target, "plugin.json"), files["plugin.json"]);
  writeFileSync(join(target, "index.js"), "old");
  writeFileSync(join(target, "assets/old.js"), "legacy");
  const { backup } = deploy();
  assert.equal(dirname(dirname(backup)), join(workspace, ".tickt-plugin-backups"));
  assert.equal(readFileSync(join(backup, "index.js"), "utf8"), "old");
  assert.equal(readFileSync(join(backup, "assets/old.js"), "utf8"), "legacy");
  assert.ok(!existsSync(join(target, "assets")));
  assert.equal(readFileSync(join(target, "move-check.js"), "utf8"), "fixture");
  writeFileSync(join(target, "personal.txt"), "preserve");
  files["index.js"] = "updated";
  assert.equal(deploy().backup, undefined);
  assert.equal(readFileSync(join(target, "personal.txt"), "utf8"), "preserve");
  assert.equal(readFileSync(join(target, "index.js"), "utf8"), "updated");
});

test("installs into a clean workspace and rejects foreign builds and unmanaged files", t => {
  const { target, workspace, files, deploy } = fixture(t);
  assert.deepEqual(deploy(), { target, backup: undefined });
  assert.throws(() => deployPlugin(workspace, { dist: workspace, files }), /different build/);
  writeFileSync(join(target, "extra.txt"), "mine");
  files["extra.txt"] = "conflict";
  files["index.js"] = "changed";
  assert.throws(deploy, /Unmanaged/);
  assert.equal(readFileSync(join(target, "index.js"), "utf8"), "new");
});

test("refuses unrelated plugin directories, links and malformed workspaces", t => {
  const { target, workspace, dist, files, deploy } = fixture(t);
  assert.throws(() => deployPlugin(dist, { dist, files }), /conf/);
  mkdirSync(target);
  writeFileSync(join(target, "plugin.json"), '{"name":"other"}');
  assert.throws(deploy, /Cannot identify/);
  assert.ok(!existsSync(join(workspace, ".tickt-plugin-backups")));
  const other = fixture(t);
  symlinkSync(dist, other.target, "junction");
  assert.throws(other.deploy, /ordinary directory/);
  const linked = fixture(t);
  linked.deploy();
  linkSync(join(linked.target, "move-check.js"), join(dist, "shared"));
  linked.files["index.js"] = "changed";
  assert.throws(linked.deploy, /ordinary file/);
  assert.equal(readFileSync(join(linked.target, "index.js"), "utf8"), "new");
});
