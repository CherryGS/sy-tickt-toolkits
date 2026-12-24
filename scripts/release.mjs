import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const files = ["apps/plugin/public/plugin.json", "apps/plugin/package.json"];
const usage = "pnpm release [patch | minor | major | X.Y.Z]";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();

function parts(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw Error("Expected a stable version like 0.2.0.");
  }
  return version.split(".").map(BigInt);
}

function newer(next, current) {
  const a = parts(next);
  const b = parts(current);
  const i = a.findIndex((n, i) => n !== b[i]);
  return i !== -1 && a[i] > b[i];
}

async function choose(version, arg) {
  const [major, minor, patch] = parts(version);
  const choices = new Map([
    ["patch", [major, minor, patch + 1n].join(".")],
    ["minor", [major, minor + 1n, 0].join(".")],
    ["major", [major + 1n, 0, 0].join(".")],
  ]);
  if (arg) return choices.get(arg) ?? arg;
  if (!process.stdin.isTTY) throw Error(usage);
  const ui = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("Current version " + version);
    let i = 0;
    for (const [name, value] of choices) console.log(++i + ". " + name + "  " + value);
    console.log("4. custom\n5. cancel");
    const answer = (await ui.question("Choose a version [5] ")).trim();
    if (!answer || answer === "5" || answer === "cancel") return;
    const key = ["", "patch", "minor", "major", "custom"][answer] || answer;
    const next = key === "custom" ? (await ui.question("Version (X.Y.Z) ")).trim() : choices.get(key);
    if (!next || !newer(next, version)) throw Error("Choose a higher version.");
    const ok = await ui.question("Push main and v" + next + " to origin and publish on GitHub? [y/N] ");
    if (/^y(es)?$/i.test(ok.trim())) return next;
  } finally {
    ui.close();
  }
}

async function run(args) {
  if (args[0] === "--help") return console.log(usage);
  const texts = files.map(file => readFileSync(file, "utf8"));
  const [current, other] = texts.map(text => JSON.parse(text).version);
  if (current !== other) throw Error("plugin.json and package.json versions differ.");
  parts(current);
  if (args[0] === "--verify-tag") {
    if (args.length !== 2 || args[1] !== "v" + current) throw Error("Tag must match v" + current);
    return;
  }
  if (args.length > 1) throw Error(usage);
  const next = await choose(current, args[0]);
  if (!next) return console.log("Cancelled.");
  if (!newer(next, current)) throw Error("Choose a higher version.");
  const tag = "v" + next;
  if (git("branch", "--show-current") !== "main") throw Error("Release from main.");
  if (git("status", "--porcelain")) throw Error("Commit or stash local changes first.");
  if (git("tag", "--list", tag)) throw Error(tag + " already exists locally.");
  git("fetch", "--no-tags", "origin", "refs/heads/main");
  if (git("rev-list", "--count", "HEAD..FETCH_HEAD") !== "0") {
    throw Error("Integrate the latest origin/main before releasing.");
  }
  if (git("ls-remote", "--tags", "--refs", "origin", "refs/tags/" + tag)) {
    throw Error(tag + " already exists on origin.");
  }

  if (files.some((file, i) => readFileSync(file, "utf8") !== texts[i])) {
    throw Error("A manifest changed during release. Start again.");
  }
  const updated = texts.map(text => {
    const result = text.replace(/("version"\s*:\s*")[^"]+(")/, (_, before, after) => before + next + after);
    if (JSON.parse(result).version !== next) throw Error("Cannot update the version.");
    return result;
  });
  files.forEach((file, i) => writeFileSync(file, updated[i]));
  git("commit", "-m", "🔧 chore(release): " + tag, "--", ...files);
  git("tag", tag);
  const refs = ["refs/heads/main", "refs/tags/" + tag];
  try {
    git("push", "--no-follow-tags", "--atomic", "origin", ...refs);
  } catch (error) {
    // A connection failure can occur after the server accepted both refs.
    console.error("Check origin before retrying. Kept the local commit and tag.");
    console.error("git push --no-follow-tags --atomic origin " + refs.join(" "));
    throw error;
  }
  console.log("Pushed " + tag + ". Check GitHub Actions for the release result.");
}

run(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
