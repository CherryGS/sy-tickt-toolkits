import { t } from "../../locale";

export interface Environment {
  ui: string;
  kernel: string;
  frontend: string;
  backend: string;
  electron: string;
}

export function verificationKey(environment: Environment) {
  const { ui, kernel, frontend, backend, electron } = environment;
  if (!ui || ui !== kernel || frontend !== "desktop" || backend !== "windows" || !electron) return "";
  // Bump the corresponding revision for changes to drag behavior or check coverage.
  return JSON.stringify([ui, kernel, frontend, backend, electron, "drag-3", "suite-3"]);
}

export interface Receipt {
  key: string;
  attempt: string;
  status: "pending" | "passed" | "failed";
  reason?: string;
}

export interface Store {
  read(): Receipt | undefined;
  write(value: Receipt): void;
  exclusive<T>(action: () => Promise<T>): Promise<T>;
}

export function currentPass(store: Store, key: string) {
  try {
    const r = store.read();
    return key && r?.status === "passed" && r.key === key && typeof r.attempt === "string" ? r.attempt : "";
  } catch {
    return "";
  }
}

export async function verify(store: Store, getKey: () => string, run: (key: string) => Promise<void>,
  active: () => boolean, start: () => void) {
  return store.exclusive(async () => {
    if (!active()) throw Error(t("验证已中断", "Verification was interrupted."));
    const key = getKey();
    const attempt = crypto.randomUUID();
    const record = { key, attempt };
    store.write({ ...record, status: "pending" });
    start();
    const owns = () => {
      const r = store.read();
      return r?.attempt === attempt && r.status === "pending" && r.key === key;
    };
    try {
      if (!key || !owns()) {
        throw Error(t("无法确认当前桌面版本或验证状态", "Could not confirm the desktop version or verification status."));
      }
      await run(key);
      if (!active() || getKey() !== key || !owns()) {
        throw Error(t("验证已中断或版本已变化", "Verification was interrupted or the version changed."));
      }
      store.write({ ...record, status: "passed" });
      if (currentPass(store, key) !== attempt) throw Error(t("无法保存验证结果", "Could not save the verification result."));
    } catch (e) {
      const reason = e instanceof Error ? e.message : t("无法确认验证结果", "Could not confirm the verification result.");
      if (owns()) store.write({ ...record, status: "failed", reason });
      throw Error(reason);
    }
  });
}
