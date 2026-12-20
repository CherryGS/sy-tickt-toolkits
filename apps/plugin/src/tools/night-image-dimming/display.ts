import { markerName } from "./address";
import { Preferences, type Storage } from "./preferences";

const note = ".protyle-wysiwyg .img img, .protyle-wysiwyg img.av__cellassetimg, " +
  ".protyle-wysiwyg .av__celltext--rich img, .protyle-preview .b3-typography img";
const viewer = ".viewer-container :is(.viewer-canvas, .viewer-list, .viewer-player) img";
const exclude = ":not(.emoji, .emoji *, [data-type=emoji] *, .protyle-icon *, " +
  ".protyle-background *, .av__gallery-cover *, picture img, [srcset])";
const noteImage = `:is(${note})${exclude}`;

export class NightImages {
  private readonly preferences: Preferences;
  private readonly style = document.createElement("style");
  private markers = new Map<string, string | undefined>();
  private includeViewer = true;

  constructor(storage: Storage, private readonly writable: () => boolean) {
    this.preferences = new Preferences(storage, () => this.render());
    // SiYuan serializes editor HTML and includes plugin stylesheets in
    // exports. Keep this window's rules in a separate screen-only sheet.
    this.style.media = "screen";
    document.head.append(this.style);
    this.render();
    void this.preferences.readIfNeeded();
  }

  private get dark() {
    return document.documentElement.dataset.themeMode === "dark";
  }

  // SiYuan reuses Viewer.js for covers and images outside the editor.
  // Remember the origin while navigating between slides in that viewer.
  trackViewer(target: EventTarget | null) {
    if (target instanceof HTMLImageElement && !target.closest(".viewer-container")) {
      this.includeViewer = target.matches(noteImage);
    }
  }

  render() {
    const sources = new Map<string, string | undefined>();
    const rules: string[] = [];
    if (this.dark) {
      const scope = this.includeViewer ? `${note}, ${viewer}` : note;
      for (const image of document.images) {
        const src = image.getAttribute("src");
        if (!src || sources.has(src)) continue;
        const marker = this.markers.has(src) ? this.markers.get(src) : markerName(src, location.origin);
        sources.set(src, marker);
        if (!marker) continue;
        const filter = this.preferences.isDimmed(marker) ? "brightness(70%)" : "invert(100%)";
        rules.push(`:is(${scope})${exclude}[src="${CSS.escape(src)}"] { filter: ${filter} !important; }`);
      }
    }
    this.markers = sources;
    const css = rules.join("\n");
    if (this.style.textContent !== css) this.style.textContent = css;
  }

  action(image: HTMLImageElement | null) {
    void this.preferences.readIfNeeded();
    if (!image) return;
    const src = image.getAttribute("src");
    const marker = src && markerName(src, location.origin);
    if (!marker || !this.preferences.available(marker)) return;
    const dim = !this.preferences.isDimmed(marker);
    const current = () => this.dark && this.writable() && image.isConnected && image.matches(noteImage)
      && src === image.getAttribute("src");
    if (!current()) return;
    return {
      label: dim ? "降低亮度" : "恢复反色",
      current,
      apply: () => {
        if (current()) void this.preferences.set(marker, dim);
      },
    };
  }

  close() {
    this.preferences.close();
    this.style.remove();
  }
}
