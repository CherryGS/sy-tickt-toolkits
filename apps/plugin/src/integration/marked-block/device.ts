import { t } from "../../locale";
import type { Receipt, Store } from "../../tools/marked-block-move";
import type { NodeHost } from "./runtime";

// Device evidence lives outside synced plugin and notebook data. A named pipe
// gives all desktop windows a common exclusive lock released on process exit.
export function deviceStore(node: NodeHost): Store {
  const fs = node.getBuiltinModule("fs");
  const path = node.getBuiltinModule("path");
  const data = node.env.LOCALAPPDATA;
  if (!data || !path.isAbsolute(data)) throw Error(t("无法定位本机配置目录", "Could not locate the local configuration folder."));
  const directory = path.join(data, "sy-tickt-toolkits");
  const file = path.join(directory, "block-move.json");
  const name = node.getBuiltinModule("crypto").createHash("sha256").update(file.toLowerCase()).digest("hex");
  return {
    read() {
      if (!fs.existsSync(file)) return;
      const record = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!record || typeof record.attempt !== "string" || !record.attempt ||
          typeof record.key !== "string" || !["pending", "passed", "failed"].includes(record.status) ||
          (record.reason !== undefined && typeof record.reason !== "string")) throw Error(t("验证记录不可读", "Could not read the verification record."));
      return record as Receipt;
    },
    write(record) {
      fs.mkdirSync(directory, { recursive: true });
      const next = file + "." + node.getBuiltinModule("crypto").randomUUID();
      fs.writeFileSync(next, JSON.stringify(record), { flag: "wx", flush: true });
      try { fs.renameSync(next, file); } catch (error) {
        fs.unlinkSync(next);
        throw error;
      }
    },
    async exclusive(action) {
      const server = node.getBuiltinModule("net").createServer(socket => socket.destroy());
      await new Promise<void>((resolve, reject) => {
        server.once("error", () => reject(Error(t("另一个窗口正在操作或无法取得独占访问，请稍后重试",
          "Another window may be busy, or exclusive access is unavailable. Try again later."))));
        server.listen("\\\\.\\pipe\\sy-tickt-" + name, resolve);
      });
      try { return await action(); }
      finally { await new Promise<void>(done => server.close(() => done())); }
    },
  };
}
