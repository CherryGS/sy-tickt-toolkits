import type { AssetReferencesData, AssetUploadData } from "siyuan";
import { t } from "../../locale";
import { savings, type Notice } from "./results";
import { defaults, type AvifOptions, type Outcome } from "./selection";

export const manualDuration = 30_000;

function assetPath(raw: string) {
  // Check each component before any URL parser can collapse traversal.
  const parts = raw.replace(/^\//, "").split("/");
  if (parts.shift() !== "assets" || !parts.length) return;
  try {
    const decoded = parts.map(part => decodeURIComponent(part));
    if (decoded.some(part => !part || part === "." || part === ".." || /[\\/:%?#\p{Cc}]/u.test(part))) return;
    return "assets/" + decoded.join("/");
  } catch {
    return;
  }
}

export function imagePath(source: string) {
  const [path, ...query] = source.split("#", 1)[0]!.split("?");
  if (new URLSearchParams(query.join("?").replaceAll("&amp;", "&")).has("box")) return;
  const asset = assetPath(path!);
  if (asset && /\.(?:png|jpe?g|jpe|jfif|pjp|pjpeg|webp)$/i.test(asset)) return asset;
}

export function assetURL(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

interface Target {
  path: string;
  notebook: string;
  rootID: string;
  blockID: string;
  current(): boolean;
}

interface Operations {
  convert(): Promise<{ file: File; candidate: File } | Exclude<Outcome, File>>;
  upload(file: File): Promise<AssetUploadData>;
  matches(path: string, file: File): Promise<boolean>;
  relink(destination: string, dryRun: boolean): Promise<AssetReferencesData>;
}

function destination(data: AssetUploadData, name: string) {
  const upload = data.succFiles?.[0];
  if (data.errFiles?.length || data.failedFiles?.length || data.succFiles?.length !== 1 ||
      upload?.index !== 0 || upload.name !== name || !data.succMap ||
      Object.keys(data.succMap).length !== 1 || data.succMap[name] !== upload.path) return;
  const path = assetPath(upload.path);
  if (path && /\.avif$/i.test(path)) return path;
}

function references(data: AssetReferencesData, target: Target, path: string, dryRun: boolean) {
  // The batch form reports per-mapping preflight failures. Updated counts
  // file writes, including bookkeeping, rather than reference locations.
  const item = data.items?.[0];
  if (data.dryRun !== dryRun || data.items?.length !== 1 || item?.ok !== true || item.reason ||
      item.oldPath !== assetURL(target.path) || item.newPath !== assetURL(path) ||
      !Array.isArray(item.references) || item.references.some(ref =>
        ref.oldPath !== target.path || ref.relinkable !== true || !ref.type) ||
      (!dryRun && (!Number.isSafeInteger(item.updated) || item.updated < 1))) return;
  const selected = item.references.some(ref => ref.type === "link" && ref.notebook === target.notebook &&
    ref.rootID === target.rootID && ref.blockID === target.blockID && imagePath(ref.reference) === target.path);
  if (!selected) return 0;
  return item.references.filter(ref => ref.type !== "ocr" && ref.type !== "annotation-file").length;
}

const unused = t("，可能留有未使用的 AVIF", " An unused AVIF file may remain.");
const stale = t("图片或编辑状态已变化，未替换引用", "The image or editor state changed. No references were updated.");
const uncertain = t(
  "无法确认引用替换结果，可能已部分替换。请先检查引用再重试",
  "Couldn’t confirm the update. Some references may have changed. Check them before retrying.",
) + unused;

export class ManualConversions {
  private readonly running = new Set<string>();

  start(target: Target, operations: Operations, notice = defaults.notice) {
    if (this.running.has(target.path)) return;
    this.running.add(target.path);
    return replace(target, operations, notice).finally(() => this.running.delete(target.path));
  }
}

async function replace(target: Target, operations: Operations, notice: AvifOptions["notice"]): Promise<Notice | undefined> {
  let failure = t("读取或转换图片失败，未替换引用", "Couldn’t read or convert the image. No references were updated.");
  try {
    if (!target.current()) return { text: stale, error: true };
    const result = await operations.convert();
    if (result === "insufficient") return { text: t("AVIF 体积未减小，保留原图", "The AVIF wasn’t smaller. Kept the original.") };
    if (result === "unsupported" || result === "unknown") {
      return { text: t("不支持此图片，保留原图", "Unsupported image. Kept the original.") };
    }
    if (result === "timeout") {
      return { text: t("转换 AVIF 超时，未替换引用", "AVIF conversion timed out. No references were updated."), error: true };
    }
    if (typeof result === "string") return { text: failure, error: true };
    const { file, candidate } = result;
    if (!target.current()) return { text: stale, error: true };

    failure = t("无法确认 AVIF 上传结果，未替换引用", "Couldn’t confirm the AVIF upload. No references were updated.") + unused;
    const path = destination(await operations.upload(candidate), candidate.name);
    if (!path || path === target.path) return { text: failure, error: true };
    failure = t("引用检查失败，未替换引用", "Reference check failed. No references were updated.") + unused;
    if (!target.current()) return { text: stale + unused, error: true };
    const count = references(await operations.relink(path, true), target, path, true);
    if (count === undefined) return { text: failure, error: true };
    if (!count || !target.current() || !await operations.matches(path, candidate) ||
        !await operations.matches(target.path, file) || !target.current()) return { text: stale + unused, error: true };

    // After submission the kernel can finish writes even if the response is lost.
    failure = uncertain;
    const data = await operations.relink(path, false);
    const updated = references(data, target, path, false);
    if (!updated) return { text: failure, error: true };
    const skipped = data.skippedNotebooks?.length;
    const unavailable = data.unavailableAttributeViews?.length;
    if (!skipped && !unavailable && notice === "errors") return;
    const compact = !skipped && !unavailable && notice === "compact";
    const reduction = compact ? "" : savings(file.size, candidate.size);
    const refs = updated === 1 ? "reference" : "references";
    let text = t(
      `AVIF 图片：${compact ? "" : reduction + "，"}已替换 ${updated} 处引用，保留原图`,
      `Updated ${updated} ${refs} to use AVIF${compact ? "" : " (" + reduction + ")"}. Kept the original.`,
    );
    if (skipped) text += t(`。已跳过 ${skipped} 个笔记本`, ` Skipped ${skipped} ${skipped === 1 ? "notebook" : "notebooks"}.`);
    if (unavailable) text += t(
      `。${unavailable} 个数据库不可用`,
      ` ${unavailable} ${unavailable === 1 ? "database was" : "databases were"} unavailable.`,
    );
    return { text };
  } catch {
    return { text: failure, error: true };
  }
}
