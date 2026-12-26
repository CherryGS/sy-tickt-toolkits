import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { after } from "node:test";
import { pnpmInvocation } from "./lib/pnpm.mjs";
import {
  bumpVersion,
  commandRunner,
  planRelease,
  publishPlugin,
  runPublishCli,
} from "./lib/publishing.mjs";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));

// Keep fixture hooks, URL rewrites and push settings independent of the user's Git.
for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete process.env[key];
process.env.GIT_CONFIG_NOSYSTEM = "1";
process.env.GIT_CONFIG_GLOBAL = process.platform === "win32" ? "NUL" : "/dev/null";

test("pnpm accepts JS entry points and standalone executables without shell quoting", () => {
  const args = ["--dir", "plugin with spaces", "check"];
  for (const executable of ["C:/Program Files/pnpm/pnpm.exe", "/usr/local/bin/pnpm"]) {
    assert.deepEqual(pnpmInvocation(executable, args), { executable, parameters: args });
  }
  for (const script of ["pnpm.cjs", "pnpm.mjs", "pnpm.js"]) {
    assert.deepEqual(pnpmInvocation(script, args), {
      executable: process.execPath,
      parameters: [script, ...args],
    });
  }
});

function temporaryDirectory(cleanup) {
  const temporaryRoot = realpathSync(tmpdir());
  const temporary = mkdtempSync(join(temporaryRoot, "tickt-publish-"));
  cleanup(() => {
    assert.equal(dirname(resolve(temporary)), temporaryRoot);
    assert.ok(temporary.startsWith(join(temporaryRoot, "tickt-publish-")));
    rmSync(temporary, { recursive: true, force: true });
  });
  return temporary;
}

function repositories(temporary) {
  const root = join(temporary, "work"),
    remote = join(temporary, "remote.git");
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const packagePath = join(root, "apps/plugin/package.json");
  const manifestPath = join(root, "apps/plugin/public/plugin.json");
  return { root, remote, git, packagePath, manifestPath };
}

// Build one baseline for each line-ending mode. Each test copies both
// repositories, so commits, hooks, remote tags and failures stay isolated.
const baselineRoot = temporaryDirectory(after);
const baselines = new Map();
function baseline(crlf) {
  if (baselines.has(crlf)) return baselines.get(crlf);
  const temporary = join(baselineRoot, crlf ? "crlf" : "lf");
  const { root, remote, git, packagePath, manifestPath } = repositories(temporary);
  mkdirSync(root, { recursive: true });
  git("init", "--bare", "--initial-branch=main", remote);
  git("init", "--initial-branch=main");
  git("config", "user.name", "Release Test");
  git("config", "user.email", "release@example.test");
  git("config", "commit.gpgsign", "false");
  git("config", "tag.gpgsign", "false");
  git("config", "core.autocrlf", crlf ? "true" : "false");
  git("config", "core.hooksPath", "../no-hooks");
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(
    packagePath,
    JSON.stringify({ name: "sy-tickt-toolkits", version: "0.1.0", private: true }, null, 2) + "\n",
  );
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        name: "sy-tickt-toolkits",
        version: "0.1.0",
        author: "Owner",
        url: "https://github.com/CherryGS/sy-tickt-toolkits",
        minAppVersion: "3.8.3",
        displayName: { default: "TickT Toolkits" },
        description: { default: "Test" },
        readme: { default: "README.md" },
      },
      null,
      2,
    ) + "\n",
  );
  if (crlf) {
    writeFileSync(join(root, ".gitattributes"), "*.json text eol=crlf\n");
    for (const path of [packagePath, manifestPath])
      writeFileSync(path, readFileSync(path, "utf8").replaceAll("\n", "\r\n"));
  }
  writeFileSync(join(root, ".gitignore"), "dist/\n");
  writeFileSync(join(root, "source.txt"), "baseline\n");
  git("add", ".");
  git("commit", "-m", "initial");
  git("tag", "-a", "v0.1.0", "-m", "baseline");
  git("remote", "add", "origin", "../remote.git");
  git("push", "-u", "origin", "main", "refs/tags/v0.1.0");
  writeFileSync(join(root, "source.txt"), "feature\n");
  git("commit", "-am", "feat: improve tools & labels");
  const head = git("rev-parse", "HEAD"),
    remoteHead = git("rev-parse", "origin/main");
  const template = { temporary, head, remoteHead };
  baselines.set(crlf, template);
  return template;
}

function fixture(t, options = {}) {
  const { temporary: template, head, remoteHead } = baseline(!!options.crlf);
  const temporary = temporaryDirectory((cleanup) => t.after(cleanup));
  cpSync(template, temporary, { recursive: true });
  const { root, remote, git, packagePath, manifestPath } = repositories(temporary);
  const commands = [],
    messages = [];
  let published;
  const realRun = commandRunner(root);
  const run = (program, args, settings) => {
    commands.push([program, ...args]);
    if (program === "git") {
      if (args[0] === "remote" && args[1] === "get-url")
        return options.wrongRemote
          ? "https://github.com/Other/example"
          : "git@github.com:CherryGS/sy-tickt-toolkits.git";
      if (args[0] === "commit" && options.failCommit) throw new Error("commit hook failed");
      if (args[0] === "commit") options.beforeCommit?.({ root, git });
      return realRun(program, args, { ...settings, capture: true });
    }
    if (program === "pnpm") {
      if (args[0] === "check") {
        options.duringCheck?.({ root, manifestPath, packagePath });
        if (options.failCheck) throw new Error("build failed");
      } else {
        assert.deepEqual(args, ["package:artifacts", "--tag", `v${json(packagePath).version}`]);
        const path = join(root, "apps/plugin/dist/package.zip");
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, `validated package ${json(packagePath).version}`);
      }
      return "";
    }
    assert.equal(program, "gh");
    if (args[0] === "api") {
      if (args[1] === "repos/CherryGS/sy-tickt-toolkits") {
        if (options.failAuth) throw new Error("GitHub authentication failed");
        return JSON.stringify({
          full_name: "CherryGS/sy-tickt-toolkits",
          default_branch: "main",
          private: false,
          archived: false,
          permissions: { push: true },
        });
      }
      assert.equal(args[1], "repos/CherryGS/sy-tickt-toolkits/releases/latest");
      return JSON.stringify(published || { tag_name: options.latestTag || "v0.1.0" });
    }
    assert.deepEqual(args.slice(0, 2), ["release", "create"]);
    if (options.failUpload) throw new Error("upload failed");
    const bytes = readFileSync(args[3]);
    published = {
      tag_name: args[2],
      draft: false,
      prerelease: false,
      html_url: `https://github.com/CherryGS/sy-tickt-toolkits/releases/tag/${args[2]}`,
      assets: [
        {
          name: "package.zip",
          state: "uploaded",
          size: bytes.length,
          digest: `sha256:${options.badDigest ? "bad" : createHash("sha256").update(bytes).digest("hex")}`,
        },
      ],
    };
    return published.html_url;
  };
  const publish = (confirm = async () => true) =>
    publishPlugin(planRelease(root, "patch"), {
      run,
      confirm,
      log: (message) => messages.push(message),
    });
  return {
    root,
    remote,
    git,
    run,
    commands,
    messages,
    head,
    remoteHead,
    packagePath,
    manifestPath,
    publish,
  };
}

test("version increments reset lower components and reject non-stable versions", () => {
  assert.equal(bumpVersion("0.1.9", "patch"), "0.1.10");
  assert.equal(bumpVersion("0.1.9", "minor"), "0.2.0");
  assert.equal(bumpVersion("0.1.9", "major"), "1.0.0");
  for (const version of ["01.2.3", "1.2", "1.2.3-beta.1", "-1.0.0"])
    assert.throws(() => bumpVersion(version, "patch"));
  assert.throws(() => bumpVersion("1.2.3", "other"));
});

test("dry-run previews the requested version without Git or file mutations", async (t) => {
  const f = fixture(t);
  const output = [];
  t.mock.method(console, "log", (value) => output.push(value));
  await runPublishCli(f.root, ["--bump", "minor", "--dry-run"]);
  assert.match(output.join("\n"), /0\.1\.0 → 0\.2\.0/);
  assert.equal(json(f.packagePath).version, "0.1.0");
  assert.equal(f.git("status", "--porcelain"), "");
  assert.equal(existsSync(join(f.root, ".git/plugin-releases")), false);
});

test("positional bumps and custom stable versions still work and require confirmation", async t => {
  const f = fixture(t);
  const output = [];
  t.mock.method(console, "log", value => output.push(value));
  await runPublishCli(f.root, ["patch", "--dry-run"]);
  await runPublishCli(f.root, ["1.2.3", "--dry-run"]);
  assert.match(output[0], /v0\.1\.1/);
  assert.match(output[1], /v1\.2\.3/);
  for (const arg of ["0.1.0", "0.0.9", "1.2", "1.2.3-beta", "v2.0.0", "01.0.0"]) {
    await assert.rejects(runPublishCli(f.root, [arg, "--dry-run"]));
  }
  await assert.rejects(runPublishCli(f.root, ["patch", "--current", "--dry-run"]));
  assert.equal(f.git("status", "--porcelain"), "");
});

function committedVersion(t, options = {}) {
  const f = fixture(t, options);
  for (const file of planRelease(f.root, "patch").files) writeFileSync(file.absolute, file.after);
  f.git("commit", "-am", "chore: prepare local version");
  // The release includes subsequent commits even when the version files did not change.
  writeFileSync(join(f.root, "source.txt"), "verified changes\n");
  f.git("commit", "-am", "fix: finish plugin changes");
  const head = f.git("rev-parse", "HEAD");
  const publish = (confirm = async () => true) =>
    publishPlugin(planRelease(f.root, "current"), {
      run: f.run,
      confirm,
      log: (message) => f.messages.push(message),
    });
  return { ...f, head, publish };
}

test("--current previews the manifest version and rejects conflicting flags", async (t) => {
  const f = committedVersion(t);
  const output = [];
  t.mock.method(console, "log", (message) => output.push(message));
  await runPublishCli(f.root, ["--current", "--dry-run"]);
  assert.match(output.join("\n"), /标签：v0\.1\.1/);
  assert.doesNotMatch(output.join("\n"), /0\.1\.2|同步两个版本文件/);
  await assert.rejects(
    runPublishCli(f.root, ["--current", "--bump", "patch", "--dry-run"]),
    /不能同时/,
  );
  await assert.rejects(runPublishCli(f.root, ["--bump", "current", "--dry-run"]), /仅支持/);
  assert.equal(f.git("status", "--porcelain"), "");
  assert.equal(existsSync(join(f.root, ".git/plugin-releases")), false);
});

test("current mode tags and pushes the checked HEAD with no commit or version rewrite", async (t) => {
  const f = committedVersion(t, { crlf: true, failCommit: true });
  const result = await f.publish(async (preview) => {
    assert.equal(preview.tag, "v0.1.1");
    assert.match(preview.notes, /finish plugin changes/);
    assert.equal(f.git("status", "--porcelain"), "");
    assert.equal(f.git("tag", "--list", preview.tag), "");
    return true;
  });
  assert.equal(result.version, "0.1.1");
  assert.equal(f.git("rev-parse", "HEAD"), f.head);
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "main"), f.head);
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "v0.1.1^{}"), f.head);
  assert.equal(
    f.commands.some(
      ([program, cmd]) => program === "git" && ["add", "commit", "restore"].includes(cmd),
    ),
    false,
  );
  assert.ok(f.commands.some(([program, cmd]) => program === "pnpm" && cmd === "check"));
  assert.ok(
    f.commands.some(
      ([program, cmd, arg]) => program === "git" && cmd === "push" && arg === "--atomic",
    ),
  );
});

test("current mode refuses a previously tagged version", async (t) => {
  const f = fixture(t);
  await assert.rejects(
    publishPlugin(planRelease(f.root, "current"), { run: f.run }),
    /标签 v0.1.0 已存在/,
  );
  assert.equal(
    f.commands.some(([program]) => program === "pnpm"),
    false,
  );
});

test("current mode preserves user edits on cancellation and rejects changes after checks", async (t) => {
  const f = committedVersion(t);
  assert.deepEqual(await f.publish(async () => false), { cancelled: true });
  assert.equal(f.git("tag", "--list", "v0.1.1"), "");
  await assert.rejects(
    f.publish(async () => {
      writeFileSync(join(f.root, "source.txt"), "concurrent edit\n");
      return true;
    }),
    /额外改动/,
  );
  assert.equal(readFileSync(join(f.root, "source.txt"), "utf8"), "concurrent edit\n");
  assert.equal(f.git("rev-parse", "HEAD"), f.head);
  assert.equal(f.git("tag", "--list", "v0.1.1"), "");
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "main"), f.remoteHead);
});

test("current mode reports recovery information after tagging without an extra commit", async (t) => {
  const f = committedVersion(t, { failUpload: true });
  await assert.rejects(f.publish(), /标签 v0.1.1 已保留[\s\S]*恢复资料/);
  assert.equal(f.git("rev-parse", "v0.1.1^{}"), f.head);
  assert.equal(f.git("status", "--porcelain"), "");
});

test("a confirmed release commits only versions and atomically pushes its tested revision", async (t) => {
  const f = fixture(t);
  const result = await f.publish(async (preview) => {
    assert.match(preview.notes, /feat: improve tools & labels/);
    assert.equal(json(f.packagePath).version, "0.1.1");
    assert.ok(existsSync(preview.asset));
    assert.equal(f.git("rev-parse", "HEAD"), f.head);
    assert.equal(
      f.commands.some((command) => command[1] === "push"),
      false,
    );
    return true;
  });
  assert.equal(result.version, "0.1.1");
  assert.equal(json(f.manifestPath).version, "0.1.1");
  assert.equal(f.git("status", "--porcelain"), "");
  const released = f.git("rev-parse", "HEAD");
  assert.equal(f.git("rev-parse", "v0.1.1^{}"), released);
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "main"), released);
  assert.deepEqual(f.git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD").split("\n"), [
    "apps/plugin/package.json",
    "apps/plugin/public/plugin.json",
  ]);
  const push = f.commands.find((command) => command[1] === "push");
  assert.deepEqual(push, [
    "git",
    "push",
    "--atomic",
    "--no-follow-tags",
    "origin",
    `${released}:refs/heads/main`,
    "refs/tags/v0.1.1",
  ]);
  const upload = f.commands.find((command) => command[0] === "gh" && command[1] === "release");
  assert.ok(
    upload.includes("--verify-tag") &&
      upload.includes("--latest") &&
      upload.includes("--notes-file"),
  );
  assert.equal(
    f.commands.some(([, cmd]) => cmd === "ls-remote"),
    false,
  );
  assert.match(
    f.messages.join("\n"),
    /推送分支和标签耗时 .*秒.*创建 GitHub Release 并上传安装包耗时 .*秒.*查询 GitHub 发布结果耗时 .*秒.*确认后总耗时 .*秒/s,
  );
});

test("cancelling after preparation restores versions without creating a commit or tag", async (t) => {
  const f = fixture(t);
  assert.deepEqual(await f.publish(async () => false), { cancelled: true });
  assert.equal(f.git("rev-parse", "HEAD"), f.head);
  assert.equal(f.git("status", "--porcelain"), "");
  assert.equal(json(f.manifestPath).version, "0.1.0");
  assert.equal(f.git("tag", "--list", "v0.1.1"), "");
});

for (const failure of ["failCheck", "failCommit"]) {
  test(`${failure} restores both the worktree and the script-owned index changes`, async (t) => {
    const f = fixture(t, { [failure]: true });
    await assert.rejects(f.publish(), /failed/);
    assert.equal(f.git("status", "--porcelain"), "");
    assert.equal(f.git("rev-parse", "HEAD"), f.head);
    assert.equal(f.git("--git-dir", f.remote, "rev-parse", "main"), f.remoteHead);
    assert.equal(json(f.packagePath).version, "0.1.0");
  });
}

for (const options of [{ wrongRemote: true }, { failAuth: true }, { latestTag: "v0.2.0" }]) {
  test(`preflight rejects ${Object.keys(options)[0]} before changing versions`, async (t) => {
    const f = fixture(t, options);
    await assert.rejects(f.publish());
    assert.equal(json(f.packagePath).version, "0.1.0");
    assert.equal(f.git("status", "--porcelain"), "");
    assert.equal(
      f.commands.some((command) => command[0] === "pnpm"),
      false,
    );
  });
}

test("failed commits restore CRLF version files and their normalized Git index", async (t) => {
  const f = fixture(t, { failCommit: true, crlf: true });
  await assert.rejects(f.publish(), /commit hook failed/);
  assert.equal(f.git("status", "--porcelain"), "");
  assert.equal(json(f.packagePath).version, "0.1.0");
  assert.ok(readFileSync(f.packagePath, "utf8").includes("\r\n"));
});

test("extra files staged by a commit hook are never pushed as a verified release", async (t) => {
  const f = fixture(t, {
    beforeCommit: ({ root, git }) => {
      writeFileSync(join(root, "source.txt"), "unverified hook change\n");
      git("add", "source.txt");
    },
  });
  await assert.rejects(f.publish(), /版本提交包含了额外文件/);
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "main"), f.remoteHead);
  assert.equal(
    f.commands.some((command) => command[1] === "push"),
    false,
  );
});

test("dirty worktrees and reused tags are not automatically committed or overwritten", async (t) => {
  const f = fixture(t);
  writeFileSync(join(f.root, "untracked.txt"), "owner work");
  await assert.rejects(f.publish(), /提交工作区/);
  rmSync(join(f.root, "untracked.txt"));
  f.git("tag", "v0.1.1");
  await assert.rejects(f.publish(), /标签 v0.1.1 已存在/);
  assert.equal(f.git("rev-parse", "v0.1.1"), f.head);
  assert.equal(json(f.packagePath).version, "0.1.0");
});

test("a remote-only tag blocks publication during the single fetch", async (t) => {
  const f = fixture(t);
  f.git("--git-dir", f.remote, "tag", "v0.1.1", f.remoteHead);
  assert.equal(f.git("tag", "--list", "v0.1.1"), "");
  await assert.rejects(f.publish(), /标签 v0.1.1 已存在/);
  assert.equal(
    f.commands.some(([program]) => program === "pnpm"),
    false,
  );
  assert.equal(f.git("rev-parse", "HEAD"), f.head);
});

test("a competing remote tag after preflight rejects the entire atomic push", async (t) => {
  const f = fixture(t);
  await assert.rejects(
    f.publish(async () => {
      f.git("--git-dir", f.remote, "tag", "v0.1.1", f.remoteHead);
      return true;
    }),
    /版本提交已保留/,
  );
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "main"), f.remoteHead);
  assert.equal(f.git("--git-dir", f.remote, "rev-parse", "v0.1.1"), f.remoteHead);
  assert.equal(
    f.commands.some(([program, cmd]) => program === "gh" && cmd === "release"),
    false,
  );
});

test("remote divergence stops publication instead of force-pushing", async (t) => {
  const f = fixture(t);
  f.git("checkout", "-b", "remote-change", "v0.1.0");
  writeFileSync(join(f.root, "source.txt"), "remote work");
  f.git("commit", "-am", "remote change");
  f.git("push", "origin", "HEAD:main");
  f.git("checkout", "main");
  await assert.rejects(f.publish(), /远端包含/);
  assert.equal(
    f.commands.some((command) => command[1] === "push"),
    false,
  );
  assert.equal(json(f.packagePath).version, "0.1.0");
});

test("concurrent edits are preserved and are never included in the release commit", async (t) => {
  const f = fixture(t, {
    duringCheck: ({ root }) => writeFileSync(join(root, "source.txt"), "owner edit\n"),
  });
  await assert.rejects(f.publish(), /额外改动/);
  assert.equal(readFileSync(join(f.root, "source.txt"), "utf8"), "owner edit\n");
  assert.equal(json(f.packagePath).version, "0.1.0");
  assert.equal(f.git("rev-parse", "HEAD"), f.head);
});

for (const failure of ["failUpload", "badDigest"]) {
  test(`${failure} preserves the release commit, tag, and recovery artifacts`, async (t) => {
    const f = fixture(t, { [failure]: true });
    await assert.rejects(f.publish(), /版本提交已保留/);
    assert.equal(json(f.packagePath).version, "0.1.1");
    assert.equal(f.git("status", "--porcelain"), "");
    assert.equal(
      f.git("--git-dir", f.remote, "rev-parse", "v0.1.1^{}"),
      f.git("rev-parse", "HEAD"),
    );
    const upload = f.commands.find((command) => command[0] === "gh" && command[1] === "release");
    assert.ok(existsSync(upload[4]));
    assert.ok(existsSync(upload[upload.indexOf("--notes-file") + 1]));
    assert.equal(
      f.commands.some((command) => command.includes("--force") || command[1] === "reset"),
      false,
    );
  });
}
