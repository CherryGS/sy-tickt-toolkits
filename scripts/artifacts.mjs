import assert from "node:assert/strict";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { artifacts, packagePlugin } from "./lib/artifacts.mjs";
import { deployPlugin } from "./lib/deployment.mjs";

const { values, positionals: [action, workspace, ...extra] } = parseArgs({
  options: { tag: { type: "string" } }, allowPositionals: true,
});
assert.ok(!extra.length && (action === "deploy" ? workspace : !workspace), "Expected check, package or deploy <workspace>");
const build = artifacts(resolve(import.meta.dirname, ".."), values.tag);
switch (action) {
  case "check":
    console.log("Verified", build.manifest.name, build.manifest.version);
    break;
  case "package":
    console.log(packagePlugin(build));
    break;
  case "deploy": {
    const { target, backup } = deployPlugin(workspace, build);
    if (backup) console.log("Previous plugin saved at", backup);
    console.log("Installed", build.manifest.version, "at", target);
    console.log("Reload SiYuan to use the updated plugin.");
    break;
  }
  default:
    throw Error("Unknown artifact command");
}
