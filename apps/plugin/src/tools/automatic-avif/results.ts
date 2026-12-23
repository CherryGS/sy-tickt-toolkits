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
  const rate = percent < 0.1 ? "不足 0.1%" : Number(percent.toFixed(1)) + "%";
  const exact = size(before) === size(after);
  return (exact ? before + " B → " + after + " B" : size(before) + " → " + size(after)) + "，减少 " + rate;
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
    return { text: "粘贴图片：已选用 AVIF " + converted + " 张" };
  }
  const details = [];
  const count = (n: number) => total === 1 ? "" : n + " 张";
  if (reasons.skipped) details.push(count(reasons.skipped) + "小于 " + options.min + " KiB，已跳过");
  if (reasons.insufficient) details.push(count(reasons.insufficient) +
    (options.save === 0 ? "体积未减小" : "节省不足 " + options.save + "%"));
  if (reasons.unsupported) details.push(count(reasons.unsupported) + "不支持转换");
  if (reasons.timeout) details.push(count(reasons.timeout) + "超时");
  if (reasons.failed) details.push(count(reasons.failed) + "转换失败");
  let text = "粘贴图片：";
  if (converted) {
    text += "已选用 AVIF" + (total > 1 ? " " + converted + "/" + total + " 张" : "") + "，" + savings(before, after);
    if (details.length) text += "。";
  } else if (total > 1) text += "未转换 " + total + " 张图片。";
  if (details.length) text += details.join("，") + "，已保留原图";
  return { text, error: !!(reasons.failed || reasons.timeout) };
}
