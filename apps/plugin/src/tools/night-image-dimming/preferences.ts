import { t } from "../../locale";
import { markerDirectory } from "./address";

export type Treatment = "invert" | "dim";
export type Choice = Treatment | "default";
export type Records = Map<string, "regular" | "blocked">;

export interface Storage {
  list(directory: string): Promise<Records>;
  read(path: string): Promise<Treatment>;
  write(path: string, choice: Choice): Promise<void>;
  report(message: string): void;
}

export class Preferences {
  private stored?: Records;
  private readonly choices = new Map<string, Treatment>();
  private readonly uncertain = new Set<string>();
  private readonly pending = new Set<string>();
  private listing = false;
  private closed = false;

  constructor(private readonly storage: Storage, private readonly refresh: () => void) {}

  choice(marker: string): Choice {
    // Read only records encountered in this window. A failed read or save
    // may be retried by a menu opening, never by a routine repaint.
    if (this.stored?.get(marker) === "regular" && !this.choices.has(marker) && !this.uncertain.has(marker)) {
      void this.resolve(marker);
    }
    return this.choices.get(marker) ?? "default";
  }

  available(marker: string) {
    return !this.closed && !!this.stored && (!this.stored.has(marker) || this.choices.has(marker)) &&
      !this.uncertain.has(marker) && !this.pending.has(marker);
  }

  private remember(marker: string, choice: Choice) {
    if (choice === "default") {
      this.stored?.delete(marker);
      this.choices.delete(marker);
    } else {
      this.stored?.set(marker, "regular");
      this.choices.set(marker, choice);
    }
    this.uncertain.delete(marker);
  }

  private readError() {
    if (!this.closed) this.storage.report(t(
      "无法读取夜间图片偏好。请重新打开图片菜单重试。",
      "Couldn’t read the night image filter setting. Reopen the image menu to retry.",
    ));
  }

  async readIfNeeded(marker?: string) {
    if (this.closed || this.listing) return;
    if (this.stored) {
      if (marker && (this.uncertain.has(marker) || this.stored.get(marker) === "blocked")) {
        await this.resolve(marker, true);
      }
      return;
    }
    this.listing = true;
    try {
      this.stored = await this.storage.list(markerDirectory);
      if (!this.closed) this.refresh();
    } catch {
      this.readError();
    } finally {
      this.listing = false;
    }
  }

  private async resolve(marker: string, retry = false) {
    if (this.closed || this.pending.has(marker)) return;
    this.pending.add(marker);
    try {
      // A retry can overlap changes to other addresses. Only use the
      // fresh listing for this address, including a confirmed removal.
      const records = retry ? await this.storage.list(markerDirectory) : this.stored;
      if (this.closed) return;
      const record = records?.get(marker);
      if (record === "blocked") return;
      const choice = record ? await this.storage.read(`${markerDirectory}/${marker}`) : "default";
      if (this.closed) return;
      this.remember(marker, choice);
    } catch {
      this.uncertain.add(marker);
      this.readError();
      return;
    } finally {
      this.pending.delete(marker);
    }
    this.refresh();
  }

  async set(marker: string, choice: Choice) {
    if (!this.available(marker) || this.choice(marker) === choice) return;
    this.pending.add(marker);
    try {
      await this.storage.write(`${markerDirectory}/${marker}`, choice);
      if (this.closed) return;
      this.remember(marker, choice);
    } catch {
      if (this.closed) return;
      this.uncertain.add(marker);
      this.storage.report(t(
        "无法确认夜间图片偏好是否已保存。请重新打开图片菜单检查。",
        "Couldn’t confirm whether the night image filter setting was saved. Reopen the image menu to check.",
      ));
      return;
    } finally {
      this.pending.delete(marker);
    }
    this.refresh();
  }

  close() {
    this.closed = true;
  }
}
