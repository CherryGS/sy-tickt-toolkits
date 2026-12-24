import { t } from "../../locale";
import type { ChildProcess } from "node:child_process";
import type { TrialName } from "../../tools/marked-block-move";

export type NodeHost = Pick<NodeJS.Process, "execPath" | "env" | "getBuiltinModule" | "platform" | "versions">;

export interface Request {
  run: string;
  version: string;
  key: string;
  resources: string;
}

// SiYuan 3.9 otherwise probes with listen(0) on all interfaces in the
// temporary executable. Pick the port on loopback and pass it via --port.
export function loopbackPort(node: NodeHost) {
  return new Promise<number>((resolve, reject) => {
    const server = node.getBuiltinModule("net").createServer(socket => socket.destroy());
    const failed = () => reject(Error(t("无法分配本机验证端口", "Could not allocate a local port for verification.")));
    server.once("error", failed);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      server.close(error => {
        if (error || !addr || typeof addr === "string" || addr.address !== "127.0.0.1" ||
            addr.port <= 1024 || addr.port === 6806) return failed();
        resolve(addr.port);
      });
    });
  });
}

export async function prepare(node: NodeHost, root: string, request: Request, bootstrap: string, fixture: string) {
  const fs = node.getBuiltinModule("fs").promises;
  const path = node.getBuiltinModule("path");
  const at = (...parts: string[]) => path.join(root, ...parts);
  const install = path.dirname(node.execPath);
  if (node.platform !== "win32" || path.basename(node.execPath) !== "SiYuan.exe" ||
      path.join(install, "resources") !== request.resources || await fs.realpath(root) !== root ||
      (await fs.readdir(root)).length) {
    throw Error(t("无法确认独立测试目录", "Could not confirm that the test folder is isolated."));
  }
  const manifest = JSON.parse(await fs.readFile(path.join(request.resources, "app/package.json"), "utf8"));
  if (manifest.version !== request.version) throw Error(t("桌面版本不匹配", "Desktop versions do not match."));
  const plugin = "sy-move-verifier";
  const folder = "workspace/data/plugins/" + plugin;
  for (const dir of ["home/.config/siyuan", "profile", "scratch", "appData", "runtime/resources/app", "workspace/conf",
    "workspace/data/storage/petal", folder]) await fs.mkdir(at(dir), { recursive: true });
  const json = (name: string, obj: unknown) => fs.writeFile(at(name), JSON.stringify(obj), { flag: "wx" });
  // Never copy a workspace or the user's installed plugins into the trust-enabled test instance.
  await json("home/.config/siyuan/workspace.json", [at("workspace")]);
  await json("runtime/resources/app/package.json", { name: plugin, version: request.version, main: "desktop.cjs" });
  await fs.writeFile(at("runtime/resources/app/desktop.cjs"), bootstrap);
  await json("workspace/conf/conf.json", { bazaar: { trust: true }, system: { networkServe: false } });
  await json("workspace/data/storage/petal/petals.json", [{ name: plugin, enabled: true }]);
  await json(folder + "/plugin.json", {
    name: plugin, author: "TickT", version: "0.1.0", minAppVersion: "3.9.0",
    backends: ["windows"], frontends: ["desktop"],
    displayName: { default: plugin }, description: { default: "Disposable block move verification" },
  });
  await fs.writeFile(at(folder, "index.js"), fixture);
  await fs.writeFile(at(folder, "README.md"), "Disposable check");
  for (const file of await fs.readdir(install, { withFileTypes: true })) {
    if (file.isFile() && /^(SiYuan\.exe|vk_swiftshader_icd\.json|.+\.(dll|pak|bin|dat))$/i.test(file.name)) {
      await fs.copyFile(path.join(install, file.name), at("runtime", file.name));
    }
  }
  await fs.mkdir(at("runtime/locales"));
  for (const name of await fs.readdir(path.join(install, "locales"))) {
    if (name.endsWith(".pak")) await fs.copyFile(path.join(install, "locales", name), at("runtime/locales", name));
  }
  await json("request.json", { ...request, port: await loopbackPort(node) });
}

export async function cleanup(node: NodeHost, root: string) {
  const fs = node.getBuiltinModule("fs").promises;
  const path = node.getBuiltinModule("path");
  if (await fs.realpath(root) !== root || !/^sy-block-check-[a-zA-Z0-9]+$/.test(path.basename(root))) {
    throw Error(t("无法确认临时目录归属", "Could not verify ownership of the temporary folder."));
  }
  async function inspect(dir: string) {
    for (const file of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, file.name);
      if (file.isSymbolicLink()) {
        if (full !== path.join(root, "workspace/temp/install-shared") ||
          await fs.realpath(full) !== path.join(root, "home/.config/siyuan/install")) {
          throw Error(t("临时目录存在未知链接", "The temporary folder contains an unknown link."));
        }
        await fs.unlink(full);
      } else if (file.isDirectory()) await inspect(full);
    }
  }
  await inspect(root);
  await fs.rm(root, { recursive: true, maxRetries: 6, retryDelay: 200 });
  try { await fs.lstat(root); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
    throw e;
  }
  throw Error(t("测试目录仍存在", "The test folder still exists."));
}

function waitForExit(child: ChildProcess, cancel: () => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (timer) return;
      cancel();
      timer = setTimeout(() => child.kill(), 15000);
    };
    const limit = setTimeout(stop, 100000);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    const end = (code: number | null) => {
      clearTimeout(limit);
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      if (timer) reject(Error(t("验证已中断或超时", "Verification was interrupted or timed out.")));
      else if (code !== 0) reject(Error(t("隔离桌面启动或退出失败", "The isolated desktop failed to start or shut down.")));
      else resolve();
    };
    child.once("error", () => end(null));
    child.once("exit", end);
  });
}

export type Stage = "prepare" | "launch" | TrialName | "finish";

export async function runDesktop(node: NodeHost, version: string, key: string, pluginDir: string, bootstrap: string,
  signal: AbortSignal, progress: (stage: Stage) => void) {
  const fs = node.getBuiltinModule("fs");
  const path = node.getBuiltinModule("path");
  const fixture = await fs.promises.readFile(path.join(pluginDir, "move-check.js"), "utf8");
  const run = node.getBuiltinModule("crypto").randomUUID();
  const resources = path.join(path.dirname(node.execPath), "resources");
  const temp = await fs.promises.realpath(node.getBuiltinModule("os").tmpdir());
  const root = await fs.promises.mkdtemp(path.join(temp, "sy-block-check-"));
  try {
    await prepare(node, root, { run, version, key, resources }, bootstrap, fixture);
    signal.throwIfAborted();
    progress("launch");
    const child = node.getBuiltinModule("child_process").spawn(path.join(root, "runtime/SiYuan.exe"),
      ["--user-data-dir=" + path.join(root, "profile")], { cwd: root, windowsHide: true, stdio: "ignore" });
    // Stage updates are advisory. Only the final report and clean exit can qualify a run.
    const timer = setInterval(() => {
      if (signal.aborted) return;
      try {
        if (fs.existsSync(path.join(root, "done"))) progress("finish");
        else if (fs.existsSync(path.join(root, "stage"))) progress(fs.readFileSync(path.join(root, "stage"), "utf8") as TrialName);
      } catch { /* The next poll can pick up a concurrent update. */ }
    }, 250);
    try {
      await waitForExit(child, () => {
        try { fs.writeFileSync(path.join(root, "abort"), run); } catch { /* The independent desktop deadline still applies. */ }
      }, signal);
    } finally {
      clearInterval(timer);
    }
    progress("finish");
    const result = JSON.parse(await fs.promises.readFile(path.join(root, "done"), "utf8"));
    if (result.run !== run || result.key !== key || result.ok !== true) {
      throw Error(typeof result.reason === "string" ? result.reason.slice(0, 150)
        : t("验证证据不足", "Insufficient evidence to verify block moves."));
    }
  } finally {
    await cleanup(node, root).catch(() => {
      throw Error(t("测试目录清理失败，块移动仍停用", "Could not remove the test folder. Block moves remain disabled."));
    });
  }
}
