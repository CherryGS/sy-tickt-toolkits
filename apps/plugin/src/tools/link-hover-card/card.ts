import { locale, t } from "../../locale";
import { selectedPart, type Candidate, type Facts } from "./sites";

export type Anchor = { address: string; title: string; rect: DOMRect; pointerX: number };

const muted = "color:var(--b3-theme-on-surface);font-size:12px";
const border = "1px solid var(--b3-border-color)";

function row(text: string, style = "") {
  const element = document.createElement("div");
  element.style.cssText = style;
  element.textContent = text;
  return element;
}

function duration(seconds: number | undefined) {
  if (seconds === undefined) return;
  const digits = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  return (hours ? hours + ":" : "") + digits(Math.floor(seconds / 60) % 60) + ":" + digits(seconds % 60);
}

function metadata(...items: (string | undefined)[]) {
  return row(items.filter(Boolean).join("  ·  "), muted + ";margin-top:4px");
}

export class Card {
  readonly element = row("");
  private content = row("");

  constructor(private target: Candidate, { address, title, rect, pointerX }: Anchor) {
    const card = this.element;
    card.className = "tickt-link-hover-card";
    card.setAttribute("role", "tooltip");
    card.style.cssText = [
      "position:fixed", "box-sizing:border-box", "z-index:1000", "width:min(372px, 100vw - 16px)",
      "overflow:auto", "overscroll-behavior:contain", "overflow-wrap:anywhere", "user-select:text",
      "font-size:14px", "line-height:1.55", "padding:14px 16px", "border-radius:var(--b3-border-radius-b, 8px)",
      "background:var(--b3-theme-background)", "color:var(--b3-theme-on-background)", "border:" + border,
      "box-shadow:var(--b3-dialog-shadow, 0 5px 20px #0002)",
    ].join(";");
    // Anchor the near edge as content grows, including for links at the bottom.
    const above = rect.top > innerHeight - rect.bottom;
    card.style[above ? "bottom" : "top"] = (above ? innerHeight - rect.top : rect.bottom) + 6 + "px";
    const start = Math.max(rect.left, pointerX - 300);
    card.style.left = Math.max(8, Math.min(start, innerWidth - 380)) + "px";
    card.style.maxHeight = Math.min(innerHeight * 0.68, Math.max(rect.top, innerHeight - rect.bottom) - 14) + "px";

    const label = target.site === "github" ? "GitHub" : t("哔哩哔哩", "Bilibili");
    card.append(row(label, "font-size:12px;font-weight:600;color:var(--b3-theme-primary);margin-bottom:5px"),
      this.content);
    this.content.append(row(t("正在加载预览…", "Loading preview…"), muted));
    const local = row("", "margin-top:12px;padding-top:9px;border-top:" + border);
    if (title) local.append(row(title, "font-size:13px;margin-bottom:2px"));
    local.append(row(address, muted + ";word-break:break-all"));
    card.append(local);
    document.body.append(card);
  }

  render(facts?: Facts) {
    if (!facts) {
      this.content.replaceChildren(row(t("暂时无法预览，请稍后重新悬停。", "Preview unavailable. Hover again later to retry."), muted));
      return;
    }
    const heading = row("", "display:flow-root");
    heading.append(row(facts.title, "font-size:16px;font-weight:600;line-height:1.4"));
    this.content.replaceChildren(heading);
    if (facts.site === "github") {
      heading.append(metadata(facts.language, facts.stars === undefined ? undefined :
        "★ " + facts.stars.toLocaleString(locale)));
    } else {
      const time = duration(facts.duration);
      heading.append(metadata(facts.uploader && t("UP主 ", "By ") + facts.uploader, time && t("总时长 ", "Duration ") + time));
      const number = this.target.site === "bilibili" ? this.target.part : undefined;
      const part = selectedPart(facts, number);
      if (part === null) heading.append(metadata(t("所选分P暂不可用", "Selected part unavailable")));
      if (part) {
        const line = metadata("P" + number, part.name, duration(part.duration));
        line.style.color = "var(--b3-theme-primary)";
        heading.append(line);
      }
    }
    if (facts.description) this.content.append(row(facts.description, "white-space:pre-wrap;margin-top:10px"));
  }

  showCover(source: string) {
    const image = document.createElement("img");
    image.alt = "";
    image.style.cssText = "float:right;width:36%;aspect-ratio:16/9;object-fit:cover;border-radius:5px;margin-left:12px";
    image.onerror = () => image.remove();
    image.src = source;
    this.content.firstElementChild?.prepend(image);
  }
}
