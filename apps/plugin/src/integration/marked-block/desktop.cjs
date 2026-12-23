// Runs only as the entry of the temporary copy of the installed Windows runtime.
const { app, globalShortcut, shell, webContents } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const cp = require("node:child_process");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../../..");
const local = name => path.join(root, name);
const home = local("home");
const workspace = local("workspace");
let kernel;
let port;
let closing = false;

function fail(error) {
  fs.writeFileSync(local("failure"), String(error));
  if (kernel?.exitCode === null) kernel.kill();
  app.exit(1);
}

async function finish() {
  // A live editor can keep HTTP/2 requests pending after the database closes.
  const views = webContents.getAllWebContents().filter(view => {
    const url = new URL(view.getURL() || "about:blank");
    return url.hostname === "127.0.0.1" && url.port === String(port);
  });
  assert.ok(views.length > 0);
  await Promise.all(views.map(view => view.loadURL("about:blank")));
  await views[0].session.closeAllConnections();
  assert.equal(kernel.exitCode, null);
  const response = await fetch(`http://127.0.0.1:${port}/api/system/exit`, {
    method: "POST", redirect: "error", headers: {"content-type": "application/json", connection: "close"},
    body: JSON.stringify({ force: false, setCurrentWorkspace: false, execInstallPkg: 0 }),
  });
  assert.equal((await response.json()).code, 0);
  const code = kernel.exitCode ?? await new Promise(resolve => kernel.once("exit", resolve));
  assert.equal(code, 0);
  const log = fs.readFileSync(local("workspace/temp/siyuan.log"), "utf8");
  assert.ok(log.includes("exited kernel") && !/^E |graceful HTTP server shutdown failed/m.test(log));
  app.exit(0);
}

try {
  assert.ok(app.isPackaged && process.platform === "win32");
  assert.equal(process.cwd(), root);
  assert.equal(process.execPath, local("runtime/SiYuan.exe"));
  const { resources, version, run, port: requestedPort } = JSON.parse(fs.readFileSync(local("request.json"), "utf8"));
  assert.ok(Number.isInteger(requestedPort) && requestedPort > 1024 && requestedPort <= 65535 && requestedPort !== 6806);
  assert.equal(app.getVersion(), version);
  const pkg = JSON.parse(fs.readFileSync(path.join(resources, "app/package.json"), "utf8"));
  assert.equal(pkg.version, version);
  const profile = local("profile");
  const data = local("appData");
  const temp = local("scratch");
  for (const dir of [root, workspace, home, data, profile, temp]) assert.equal(fs.realpathSync(dir), dir);
  for (const [key, dir] of Object.entries({ home, appData: data, userData: profile, sessionData: profile, temp, crashDumps: temp })) {
    app.setPath(key, dir);
    assert.equal(app.getPath(key), dir);
  }
  // Do not redirect USERPROFILE for system input-method helpers.
  Object.assign(process.env, { TEMP: temp, TMP: temp, NODE_ENV: "production" });
  app.disableHardwareAcceleration();
  app.setAsDefaultProtocolClient = app.removeAsDefaultProtocolClient = () => false;
  app.setLoginItemSettings = () => {};
  globalShortcut.register = () => false;
  shell.openExternal = async () => { throw Error("Unexpected external launch"); };
  app.getAppPath = () => path.join(resources, "app");
  const spawn = cp.spawn;
  cp.spawn = (file, args, options) => {
    assert.ok(!kernel);
    assert.equal(path.resolve(file), path.join(resources, "kernel/SiYuan-Kernel.exe"));
    assert.equal(args[0], "serve");
    assert.ok(args.includes("--workspace") && args[args.indexOf("--workspace") + 1] === workspace);
    assert.ok(!args.some(arg => /^--(home-dir|fixed-port|workspace=)/.test(arg)));
    port = Number(args[args.indexOf("--port") + 1]);
    assert.equal(port, requestedPort);
    kernel = spawn(file, [...args, "--home-dir", home, "--fixed-port=false"], { ...options, windowsHide: true });
    kernel.on("error", fail);
    kernel.on("exit", () => { if (!closing) fail("Unexpected kernel exit"); });
    fs.writeFileSync(local("owned.json"), JSON.stringify({ run, port, pid: kernel.pid }));
    return kernel;
  };
  process.argv = [process.execPath, "--workspace=" + workspace, "--port=" + requestedPort, "--lang=zh-CN", "--openAsHidden"];
  app.on("browser-window-created", (_, win) => {
    win.setSkipTaskbar(true);
    win.on("show", () => win.hide());
  });
  require(path.join(resources, "app", pkg.main));
  assert.ok(app.getPath("userData").startsWith(data + path.sep));
  const poll = setInterval(() => {
    if (!fs.existsSync(local("done")) && !fs.existsSync(local("abort"))) return;
    clearInterval(poll);
    closing = true;
    finish().catch(fail);
  }, 200);
  setTimeout(() => fail("Desktop timeout"), 110000);
} catch (error) {
  fail(error);
}
