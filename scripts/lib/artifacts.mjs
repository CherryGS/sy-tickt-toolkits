import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync, unzipSync } from "fflate";

export const pluginId = "sy-tickt-toolkits";
const publicFiles = ["plugin.json", "icon.png", "index.css", "README.md", "README_zh_CN.md"];
const outputs = [...publicFiles, "index.js", "move-check.js"];
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

export function validateManifest(manifest, pkg, tag) {
  assert.equal(manifest.name, pluginId, "Unexpected plugin ID");
  assert.equal(pkg.name, manifest.name);
  assert.equal(pkg.version, manifest.version, "plugin.json and package.json versions differ");
  assert.match(manifest.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  if (tag !== undefined) assert.equal(tag, "v" + manifest.version, "Release tag must match the plugin version");
  assert.equal(manifest.url, "https://github.com/CherryGS/" + pluginId);
  assert.ok(manifest.author?.trim() && manifest.minAppVersion);
  assert.ok(manifest.displayName?.default?.trim() && manifest.description?.default?.trim());
  assert.equal(manifest.readme.default, "README.md");
  for (const path of Object.values(manifest.readme)) assert.ok(publicFiles.includes(path) && path.endsWith(".md"));
}

export function ordinaryFile(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat) assert.ok(stat.isFile() && stat.nlink === 1, "Expected an ordinary file without links: " + path);
  return stat;
}

// All three commands consume the same flat, verified set of runtime files.
export function artifacts(root, tag) {
  const plugin = join(root, "apps/plugin");
  const dist = join(plugin, "dist");
  assert.ok(lstatSync(dist).isDirectory(), "Expected an ordinary dist directory");
  const files = {};
  for (const name of readdirSync(dist)) {
    assert.ok(outputs.includes(name) || name === "package.zip", "Unexpected build output: " + name);
    ordinaryFile(join(dist, name));
  }
  for (const name of outputs) {
    files[name] = readFileSync(join(dist, name));
    assert.ok(files[name].length, "Empty build output: " + name);
    if (publicFiles.includes(name)) {
      assert.ok(files[name].equals(readFileSync(join(plugin, "public", name))), "Rebuild stale output: " + name);
    }
  }
  const manifest = JSON.parse(files["plugin.json"]);
  validateManifest(manifest, JSON.parse(readFileSync(join(plugin, "package.json"))), tag);
  assert.match(files["index.js"].toString(), /require\(["']siyuan["']\)/, "Keep the SiYuan module external");
  files.LICENSE = readFileSync(join(root, "LICENSE"));
  assert.ok(files.LICENSE.length, "Missing license");
  return { dist, files, manifest };
}

export function packagePlugin({ dist, files }) {
  const archive = join(dist, "package.zip");
  const bytes = zipSync(files);
  const unpacked = unzipSync(bytes);
  assert.deepEqual(Object.keys(unpacked).sort(), Object.keys(files).sort());
  for (const [name, data] of Object.entries(files)) assert.ok(data.equals(unpacked[name]), "ZIP mismatch: " + name);
  writeFileSync(archive, bytes);
  return { archive, size: bytes.length, sha256: sha256(bytes) };
}
