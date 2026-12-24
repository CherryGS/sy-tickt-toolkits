import { equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = readFileSync(fileURLToPath(new URL("./release.mjs", import.meta.url)));
const manifest = "apps/plugin/public/plugin.json";
const pkg = "apps/plugin/package.json";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "tickt-release-"));
  t.after(() => {
    if (dirname(cwd) === tmpdir()) rmSync(cwd, { recursive: true, force: true });
  });
  // No GitHub or user Git configuration is needed to exercise a real atomic push.
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(cwd, "empty"), GIT_CONFIG_NOSYSTEM: "1" };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[key];
  function run(cmd, ...args) {
    return spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
  }
  function git(...args) {
    const result = run("git", ...args);
    equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  function write(path, data) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), data);
  }
  const remote = join(cwd, ".git", "remote.git");
  git("init", "-b", "main");
  git("config", "user.email", "release@example.invalid");
  git("config", "user.name", "Test");
  git("init", "-b", "main", "--bare", remote);
  git("remote", "add", "origin", remote);
  write("scripts/release.mjs", script);
  for (const file of [manifest, pkg]) write(file, '{"name":"plugin","version":"0.1.9"}\n');
  git("add", ".");
  git("commit", "-m", "Initial");
  git("push", "origin", "main");
  const release = (...args) => run(process.execPath, "scripts/release.mjs", ...args);
  const published = (...args) => git("--git-dir", remote, ...args);
  return { git, published, write, release };
}

test("release pushes main and only the chosen stable tag with matching manifests", t => {
  const { git, published, release } = fixture(t);
  git("tag", "unrelated");
  for (const [arg, version] of [["patch", "0.1.10"], ["minor", "0.2.0"], ["major", "1.0.0"], ["1.2.3", "1.2.3"]]) {
    const result = release(arg);
    equal(result.status, 0, result.stderr);
    const tag = "v" + version;
    equal(published("rev-parse", tag), published("rev-parse", "main"));
    for (const file of [manifest, pkg]) equal(JSON.parse(published("show", tag + ":" + file)).version, version);
    equal(release("--verify-tag", tag).status, 0);
    equal(release("--verify-tag", "v0.0.1").status, 1);
  }
  equal(published("tag", "--list", "unrelated"), "");
  equal(git("status", "--porcelain"), "");
});

test("bad versions, local changes, wrong branch and duplicate remote tags fail before edits", t => {
  const { git, published, release, write } = fixture(t);
  for (const invalid of ["0.1.8", "0.1.9", "v1.0.0", "01.0.0", "1.0", "1.0.0-rc.1"]) equal(release(invalid).status, 1);
  git("switch", "-c", "other");
  match(release("minor").stderr, /from main/);
  git("switch", "main");
  write(pkg, '{"version":"2.0.0"}');
  match(release("patch").stderr, /versions differ/);
  git("restore", pkg);
  write("draft", "local changes");
  match(release("patch").stderr, /stash/);
  git("add", "draft");
  git("commit", "-m", "Draft");
  published("tag", "v0.1.10");
  match(release("patch").stderr, /already exists on origin/);
  equal(git("status", "--porcelain"), "");
  equal(git("tag"), "");
  const concurrent = git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Concurrent change");
  git("push", "origin", concurrent + ":refs/heads/main");
  match(release("minor").stderr, /Integrate the latest/);
  equal(git("status", "--porcelain"), "");
});

test("a rejected push leaves origin untouched and retains a retryable local tag", t => {
  const { published, release, git } = fixture(t);
  const before = published("rev-parse", "main");
  published("config", "receive.advertiseAtomic", "false");
  const result = release("minor");
  equal(result.status, 1);
  match(result.stderr, /Kept the local commit and tag/);
  equal(published("rev-parse", "main"), before);
  equal(published("tag"), "");
  equal(git("rev-parse", "v0.2.0"), git("rev-parse", "HEAD"));
});
