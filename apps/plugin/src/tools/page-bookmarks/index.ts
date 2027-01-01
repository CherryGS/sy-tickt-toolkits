import { t } from "../../locale";

export const attribute = "custom-tickt-bookmark";

export function encode(name: string) {
  return name.trim() ? "n:" + name.trim() : "1";
}

export function decode(value: string | null | undefined) {
  if (value === "1") return "";
  if (value?.startsWith("n:")) return value.slice(2).trim();
}

// SiYuan's plain child text includes Markdown link and image destinations.
export function plain({ content = "", markdown = "", type }: { content?: string; markdown?: string; type?: string }) {
  if (type === "tb") return t("分隔线", "Divider");
  let text = content;
  for (const match of markdown.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    text = text.replace(" " + match[1], "");
  }
  return !text.trim() && markdown.includes("![") ? t("图片", "Image") : text;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function label(name: string, content: string) {
  const text = content.replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim();
  let title = name;
  if (!name) {
    let count = 0;
    for (const { segment } of graphemes.segment(text)) {
      if (++count > 12) {
        title += "…";
        break;
      }
      title += segment;
    }
  }
  title ||= t("空白块", "Empty block");
  return { title, named: !!name, tooltip: name && text ? name + "\n" + text : text || title };
}

export function original(block: HTMLElement) {
  return block.isConnected && !!block.dataset.type?.startsWith("Node") &&
    !block.closest('[data-type="NodeBlockQueryEmbed"], [data-type="NodeAttributeView"], .protyle-wysiwyg__embed, ' +
      '.table__cell-rich, .mindmap-view, .block__popover, [role="dialog"]');
}
