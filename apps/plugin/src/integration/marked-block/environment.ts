import { t } from "../../locale";
import type * as SiYuan from "siyuan";
import { verificationKey, type Post } from "../../tools/marked-block-move";

export function environment(sy: typeof SiYuan) {
  // SiYuan exposes the version in the desktop module, outside the SDK declarations.
  const ui = (sy as typeof SiYuan & { Constants?: { SIYUAN_VERSION?: string } }).Constants?.SIYUAN_VERSION ?? "";
  const system = window.siyuan.config!.system;
  return {
    version: ui,
    key: verificationKey({ ui, kernel: system.kernelVersion, frontend: sy.getFrontend(), backend: sy.getBackend(),
      electron: process.versions.electron ?? "" }),
    workspace: system.workspaceDir,
  };
}

export function api(sy: typeof SiYuan, active: () => boolean): Post {
  return async (path, body) => {
    if (!active()) throw Error(t("工作空间已切换或操作已中断", "The workspace changed or the operation was interrupted."));
    const post = sy.fetchSyncPost as (url: string, data: object, headers: Record<string, string>, process: boolean) =>
      Promise<{ code: number; data: unknown; msg: string }>;
    const answer = await post(path, body, {}, false);
    if (!active() || answer?.code !== 0) {
      throw Error(t("思源未确认请求 ", "SiYuan did not confirm the request ") + path + " " + (answer?.msg || ""));
    }
    return answer.data;
  };
}
