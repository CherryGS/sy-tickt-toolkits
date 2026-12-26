import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { ordinaryFile, pluginId } from "./artifacts.mjs";

const marker = ".tickt-deployment.json";

function directory(path, create = false) {
  if (create && !lstatSync(path, { throwIfNoEntry: false })) mkdirSync(path);
  assert.ok(lstatSync(path).isDirectory(), "Expected an ordinary directory: " + path);
}

export function deployPlugin(workspace, { dist, files }) {
  assert.ok(isAbsolute(workspace), "Specify an absolute SiYuan workspace path");
  directory(workspace);
  workspace = realpathSync(workspace);
  directory(join(workspace, "conf"));
  directory(join(workspace, "data"));
  const plugins = join(workspace, "data", "plugins");
  directory(plugins, true);
  const target = join(plugins, pluginId);
  const source = realpathSync(dist);
  const markerPath = join(target, marker);
  const contents = JSON.stringify({ source, files: Object.keys(files) });
  function install(directory) {
    for (const [name, data] of Object.entries(files)) writeFileSync(join(directory, name), data);
    writeFileSync(join(directory, marker), contents);
  }
  const existing = lstatSync(target, { throwIfNoEntry: false });
  if (existing) {
    directory(target);
    const manifest = join(target, "plugin.json");
    assert.ok(ordinaryFile(manifest) && JSON.parse(readFileSync(manifest)).name === pluginId,
      "Cannot identify the existing plugin at " + target);
  }

  if (existing && ordinaryFile(markerPath)) {
    const previous = JSON.parse(readFileSync(markerPath));
    assert.equal(previous.source, source, "A different build manages this installation");
    assert.ok(Array.isArray(previous.files), "Invalid deployment marker");
    for (const name of Object.keys(files)) {
      const path = join(target, name);
      if (ordinaryFile(path)) assert.ok(previous.files.includes(name), "Unmanaged file: " + path);
    }
    // Only overwrite known build files. User files stay in the plugin directory.
    install(target);
    return { target };
  }

  // Stage the entire first install before moving the unmarked original.
  // Both locations are on the workspace volume and outside SiYuan's plugin scan.
  const backups = join(workspace, ".tickt-plugin-backups");
  if (existing) directory(backups, true);
  const staged = mkdtempSync(join(workspace, ".tickt-install-"));
  install(staged);
  let backup;
  if (existing) {
    backup = join(mkdtempSync(join(backups, new Date().toISOString().replaceAll(":", "-") + "-")), pluginId);
    renameSync(target, backup);
  }
  try {
    renameSync(staged, target);
  } catch (error) {
    if (backup) renameSync(backup, target);
    throw error;
  }
  return { target, backup };
}
