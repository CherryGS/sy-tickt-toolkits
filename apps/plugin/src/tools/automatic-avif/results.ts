import { t } from "../../locale";
import { defaults, type Outcome } from "./selection";

export interface Notice {
  text: string;
  error?: boolean;
}

function size(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + " KiB";
  return (bytes / 1024 ** 2).toFixed(1) + " MiB";
}

export function savings(before: number, after: number) {
  const percent = (before - after) * 100 / before;
  const rate = percent < 0.1 ? t("不足 0.1%", "less than 0.1%") : Number(percent.toFixed(1)) + "%";
  const exact = size(before) === size(after);
  const sizes = exact ? before + " B → " + after + " B" : size(before) + " → " + size(after);
  return t(`${sizes}，减少 ${rate}`, `${sizes}, down ${rate}`);
}

// Count even unstarted images using the host's suffix list. A confirmed
// source counts independently of the name and MIME type.
const imageSuffix = /\.(?:apng|ico|cur|jpe?g|jpe|jfif|pjp|pjpeg|png|gif|webp|bmp|svg|avif|tiff?|heic|heif)$/i;

export function pasteNotice(files: File[], results: (Outcome | undefined)[], options = defaults): Notice | undefined {
  let before = 0, after = 0, total = 0, converted = 0;
  const reasons = { unsupported: 0, skipped: 0, insufficient: 0, timeout: 0, failed: 0 };
  files.forEach((file, i) => {
    const result = results[i];
    if ((!result || result === "unknown" || result === "skipped" || result === "timeout" || result === "unavailable") &&
        !file.type.startsWith("image/") && !imageSuffix.test(file.name)) return;
    total++;
    before += file.size;
    if (result instanceof File) {
      converted++;
      after += result.size;
    } else {
      after += file.size;
      const reason = !result || result === "unknown" ? "unsupported" : result === "unavailable" ? "failed" : result;
      reasons[reason]++;
    }
  });
  if (!total) return;
  if (options.notice === "errors" && (converted === total || reasons.skipped === total)) return;
  if (converted === total && options.notice === "compact") {
    return { text: t(
      `粘贴图片：已选用 AVIF ${converted} 张`,
      `Selected AVIF for ${converted} ${converted === 1 ? "image" : "images"} on paste.`,
    ) };
  }
  const details = [];
  const count = (n: number) => total === 1 ? "" : t(`${n} 张`, `${n} `);
  if (reasons.skipped) details.push(count(reasons.skipped) +
    t(`小于 ${options.min} KiB，已跳过`, `skipped for being under ${options.min} KiB`));
  if (reasons.insufficient) details.push(count(reasons.insufficient) + (options.save === 0
    ? t("体积未减小", "didn’t shrink")
    : t(`节省不足 ${options.save}%`, `saved less than ${options.save}%`)));
  if (reasons.unsupported) details.push(count(reasons.unsupported) + t("不支持转换", "unsupported"));
  if (reasons.timeout) details.push(count(reasons.timeout) + t("超时", "timed out"));
  if (reasons.failed) details.push(count(reasons.failed) + t("转换失败", "failed to convert"));
  let text = t("粘贴图片：", "");
  if (converted) {
    const selected = total === 1
      ? t("已选用 AVIF", "Selected AVIF for paste")
      : t(`已选用 AVIF ${converted}/${total} 张`, `Selected AVIF for ${converted} of ${total} images on paste`);
    const reduction = savings(before, after);
    text += t(`${selected}，${reduction}${details.length ? "。" : ""}`, `${selected} (${reduction}).`);
  }
  if (details.length) {
    const retained = total - converted;
    const originals = retained === 1 ? "the original" : `${retained} originals`;
    const kept = converted ? ` Kept ${originals}` : `Kept ${originals} for paste`;
    text += t(
      (!converted && total > 1 ? `未转换 ${total} 张图片。` : "") + details.join("，") + "，已保留原图",
      `${kept} (${details.join(", ")}).`,
    );
  }
  return { text, error: !!(reasons.failed || reasons.timeout) };
}
