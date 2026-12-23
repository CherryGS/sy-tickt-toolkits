import * as sy from "siyuan";
import { runSuite } from "../../tools/marked-block-move";
import { environment, api } from "./environment";
import type { Request } from "./runtime";

// Separate bundle, never loaded by the ordinary tool. No command can enter test mode.
export default class Verifier extends sy.Plugin {
  async onLayoutReady() {
    const fs = process.getBuiltinModule("fs");
    const path = process.getBuiltinModule("path");
    const root = path.dirname(path.dirname(process.execPath));
    const at = (name: string) => path.join(root, name);
    if (this.name !== "sy-move-verifier" || !/^sy-block-check-[a-zA-Z0-9]+$/.test(path.basename(root)) ||
      process.execPath !== at("runtime/SiYuan.exe") || fs.realpathSync(root) !== root) return;
    const request: Request = JSON.parse(fs.readFileSync(at("request.json"), "utf8"));
    const owned = JSON.parse(fs.readFileSync(at("owned.json"), "utf8"));
    const { run, key } = request;
    const valid = () => {
      const system = window.siyuan.config?.system;
      return !!system && !!key && key === environment(sy).key && !!run && run === owned.run &&
        location.hostname === "127.0.0.1" && location.port === String(owned.port) &&
        system.workspaceDir === at("workspace") && system.homeDir === at("home") &&
        !system.networkServe && !fs.existsSync(at("abort"));
    };
    if (!valid()) return;
    const report = { run, key, ok: false, reason: "" };
    try {
      const history = JSON.parse(fs.readFileSync(at("home/.config/siyuan/workspace.json"), "utf8"));
      if (history.length !== 1 || history[0] !== at("workspace")) throw Error("工作空间未隔离");
      // Let the first desktop layout finish creating its default notebook.
      await new Promise(resolve => setTimeout(resolve, 1000));
      await runSuite(sy, this.app, api(sy, valid), name => {
        try { fs.writeFileSync(at("stage"), name); } catch { /* Progress is optional. */ }
      });
      report.ok = valid();
    } catch (e) {
      report.reason = e instanceof Error ? e.message : "测试未通过";
    }
    fs.writeFileSync(at("report"), JSON.stringify(report), { flag: "wx" });
    fs.renameSync(at("report"), at("done"));
  }
}
