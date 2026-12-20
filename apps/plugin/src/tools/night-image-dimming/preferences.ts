import { markerDirectory } from "./address";

export interface Storage {
  list(directory: string): Promise<Set<string>>;
  write(path: string, present: boolean): Promise<void>;
  report(message: string): void;
}

export class Preferences {
  private dimmed = new Set<string>();
  private readonly uncertain = new Set<string>();
  private readonly pending = new Set<string>();
  private loaded = false;
  private reading = false;
  private closed = false;

  constructor(private readonly storage: Storage, private readonly refresh: () => void) {}

  isDimmed(marker: string) {
    return this.dimmed.has(marker);
  }

  available(marker: string) {
    return !this.closed && this.loaded && !this.uncertain.has(marker) && !this.pending.has(marker);
  }

  private remember(marker: string, dimmed: boolean) {
    if (dimmed) this.dimmed.add(marker);
    else this.dimmed.delete(marker);
  }

  async readIfNeeded() {
    if (this.closed || this.reading || (this.loaded && !this.uncertain.size)) return;
    this.reading = true;
    const recheck = [...this.uncertain];
    try {
      const stored = await this.storage.list(markerDirectory);
      if (this.closed) return;
      // A retry can overlap other writes. Resolve only addresses that were
      // uncertain when this read started, preserving every newer result.
      if (!this.loaded) {
        this.dimmed = stored;
        this.loaded = true;
      } else {
        for (const marker of recheck) {
          this.remember(marker, stored.has(marker));
          this.uncertain.delete(marker);
        }
      }
    } catch {
      if (!this.closed) this.storage.report("无法读取夜间图片偏好。请重新打开图片菜单重试。");
      return;
    } finally {
      this.reading = false;
    }
    this.refresh();
  }

  async set(marker: string, dimmed: boolean) {
    if (!this.available(marker)) return;
    this.pending.add(marker);
    try {
      await this.storage.write(`${markerDirectory}/${marker}`, dimmed);
      if (this.closed) return;
      this.remember(marker, dimmed);
    } catch {
      if (this.closed) return;
      this.uncertain.add(marker);
      this.storage.report("无法确认夜间图片偏好是否已保存。请重新打开图片菜单检查。");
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
