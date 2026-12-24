import { t } from "../../locale";

export interface Notebook {
  id: string;
  name: string;
  closed: boolean;
  encrypted: boolean;
}

export interface Destination {
  notebook: string;
  path: string;
  revision: string;
  savedAt?: number;
}

// SiYuan 3.9.0 kernel/model/mount.go userGuideIDs. The notebook list
// exposes no guide flag, but the shorthand importer rejects these IDs.
const guides = new Set([
  "20210808180117-6v0mkxr", "20210808180117-czj9bvb", "20211226090932-5lcq56f",
  "20240530133126-axarxgx", "20261122113000-kt3e4wz",
]);
const id = /^\d{14}-[a-z0-9]{7}$/;

export function selectNotebooks(rows: (Notebook | null)[]) {
  return rows.filter((row): row is Notebook => row !== null && row.closed === false &&
    row.encrypted === false && id.test(row.id) && !guides.has(row.id));
}

// Mirror FileTree normalization so an unchanged draft never republishes.
export function normalize(path: string) {
  const trimmed = path.split("/").map(part => part.trim()).join("/");
  return !trimmed || trimmed.startsWith("/") ? trimmed : "/" + trimmed;
}

export function readDestination(value: unknown): Destination {
  const data = value as Partial<Destination> | null;
  if (!data || typeof data.notebook !== "string" || !id.test(data.notebook) ||
      typeof data.path !== "string" || /[\r\n]/.test(data.path) || normalize(data.path) !== data.path ||
      (data.savedAt !== undefined && (!Number.isSafeInteger(data.savedAt) || data.savedAt < 0 || data.savedAt > 8.64e15)) ||
      typeof data.revision !== "string" || !/^[0-9a-f]{32}$/.test(data.revision)) {
    throw new Error("Invalid shorthand settings");
  }
  const { notebook, path, revision, savedAt } = data;
  return savedAt === undefined ? { notebook, path, revision } : { notebook, path, revision, savedAt };
}

export interface Store {
  read(): Promise<Destination | undefined>;
  notebooks(): Promise<Notebook[]>;
}

interface Mobile extends Store {
  lastApplied(): Promise<string | null>;
  apply(destination: Destination): Promise<void>;
  remember(revision: string): Promise<void>;
  report(message: string, error: boolean): void;
}

export async function applyDestination(host: Mobile) {
  try {
    const next = await host.read();
    if (!next || next.revision === await host.lastApplied()) return;
    const notebook = (await host.notebooks()).find(item => item.id === next.notebook);
    if (!notebook) {
      host.report(t("闪念速记的笔记本不可用。请同步并打开笔记本后重启思源，或在电脑上重新选择。", "Quick note notebook unavailable. Sync and open the notebook, then restart SiYuan or choose another notebook on desktop."), true);
      return;
    }
    await host.apply(next);
    try {
      await host.remember(next.revision);
    } catch {
      host.report(t("已更新闪念速记设置，但未能记录同步状态。重启后可能再次应用。", "Quick note settings updated, but the sync status could not be saved. Settings may apply again after restart."), true);
      return;
    }
    host.report(t(`已更新闪念速记设置，存入「${notebook.name}」。`, `Quick notes will now be saved to “${notebook.name}”.`), false);
  } catch {
    host.report(t("未能确认闪念速记设置，请检查插件数据同步后重启思源重试。", "Could not verify quick note settings. Check plugin data sync, then restart SiYuan to try again."), true);
  }
}
