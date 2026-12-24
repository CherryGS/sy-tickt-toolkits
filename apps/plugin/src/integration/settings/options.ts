import { t } from "../../locale";

export const tools = {
  avif: "automatic-avif", night: "night-image-dimming", tags: "coded-tag-display",
  links: "link-hover-card", memo: "shorthand-settings", move: "marked-block-move", outline: "hover-outline",
} as const;
export type Tool = keyof typeof tools;
export type Page = Tool | "general";
export const pages = Object.keys(tools) as Tool[];
export const titles = {
  general: t("通用", "General"),
  avif: t("图片转换", "Image conversion"),
  night: t("夜间图片滤镜", "Night image filter"),
  tags: t("编码标签", "Coded tags"),
  links: t("链接预览", "Link previews"),
  memo: t("闪念速记", "Quick notes"),
  move: t("块移动", "Block move"),
  outline: t("悬浮大纲", "Hover outline"),
};

export const defaults = {
  avif: { paste: true, manual: true, q: 50, save: 10, min: 0, notice: "detailed" as "detailed" | "compact" | "errors" },
  night: { mode: "invert" as "invert" | "dim", level: 70, zoom: true },
  tags: { code: true, step: true },
  links: { bili: true, git: true, trigger: "hover" as "hover" | "ctrl" | "alt", delay: 350, leave: 220, cover: true, ttl: 10 },
  outline: { delay: 300, leave: 500, width: 320, depth: 6, remember: true, locate: true, closeOnJump: false },
  memo: {},
  move: { mark: true, color: "#e69a26", alpha: 14, confirm: "none" as "none" | "cross" | "always", toast: true },
};
export type Options = typeof defaults;
export type Value = string | boolean | number;
export type Choices = Record<typeof tools[Tool], boolean> & {
  options?: Partial<Record<Tool, Record<string, unknown>>>;
};
export type Change = { page: Tool } & ({ checked: boolean } | { key: string; value: Value } | { reset: true });

export type Field = {
  title: string;
  note?: string;
  range?: [min: number, max: number, step: number, unit: string];
  items?: Record<string, string>;
};
export const fields: { [P in Tool]: Record<keyof Options[P], Field> } = {
  avif: {
    paste: {
      title: t("粘贴时自动转换", "Convert on paste"),
      note: t("尝试压缩粘贴的 PNG、JPEG 和 WebP 图片。", "Try to compress pasted PNG, JPEG and WebP images."),
    },
    manual: {
      title: t("在图片菜单显示「转换为 AVIF」", "Show “Convert to AVIF” in the image menu"),
      note: t("手动转换会保留原图，替换符合条件的引用。", "Manual conversion keeps the original file and updates eligible references."),
    },
    q: {
      title: t("压缩质量", "Compression quality"),
      note: t("粘贴和手动转换共用。质量过低会丢失小字和细线等细节。", "Applies to both modes. Low quality can blur small text and fine lines."),
      range: [1, 100, 1, ""],
    },
    save: {
      title: t("自动转换的最低节省比例", "Minimum savings on paste"),
      note: t("只影响粘贴。未达标或文件没有变小就保留原图。", "Keep the original if the file is no smaller or savings fall below this threshold."),
      range: [0, 80, 5, "%"],
    },
    min: {
      title: t("跳过小图片", "Skip small images"),
      note: t("粘贴时跳过小于指定大小的图片。", "Skip images below this size on paste."),
      items: {
        0: t("不限制", "No limit"), 50: "50 KiB", 100: "100 KiB", 200: "200 KiB", 500: "500 KiB",
      },
    },
    notice: {
      title: t("转换结果通知", "Conversion notifications"),
      note: t("详细通知包含数量、体积变化和原因。", "Detailed notifications include counts, size changes and reasons."),
      items: {
        detailed: t("详细", "Detailed"), compact: t("精简", "Brief"), errors: t("仅异常", "Issues only"),
      },
    },
  },
  night: {
    mode: {
      title: t("默认显示效果", "Default filter"),
      note: t("仅影响暗色模式下的本地图片。", "Applies to local images in dark mode only."),
      items: { invert: t("反色", "Invert"), dim: t("降低亮度", "Dim") },
    },
    level: {
      title: t("图片亮度", "Brightness"),
      note: t("对使用「降低亮度」的图片生效。", "Applies to dimmed images."),
      range: [10, 100, 5, "%"],
    },
    zoom: {
      title: t("放大时沿用滤镜", "Keep filter when zooming"),
      note: t("查看大图时保留当前图片的显示效果。", "Use the same filter in the image viewer."),
    },
  },
  tags: {
    code: {
      title: t("按编码构建层级", "Group tags by code"),
      note: t("自动排序时，按编码将标签放入上级分支。", "When sorting automatically, nest tags under their parent codes."),
    },
    step: {
      title: t("逐层展开和折叠", "Expand and collapse one level at a time"),
      note: t("每次点击工具栏按钮只展开或折叠一层。", "Each click of a toolbar button expands or collapses one level."),
    },
  },
  links: {
    bili: { title: "Bilibili", note: t("视频详情页和分 P 链接", "Video pages and links to individual parts") },
    git: { title: "GitHub", note: t("公开仓库首页", "Public repository home pages") },
    trigger: {
      title: t("触发方式", "Trigger"),
      items: { hover: t("鼠标悬停", "Hover"), ctrl: t("按住 Ctrl 悬停", "Ctrl + hover"), alt: t("按住 Alt 悬停", "Alt + hover") },
    },
    delay: { title: t("悬停多久后显示", "Hover delay"), range: [100, 1200, 50, " ms"] },
    leave: { title: t("移开多久后关闭", "Close delay"), range: [0, 1000, 10, " ms"] },
    cover: { title: t("显示视频封面", "Show video thumbnails") },
    ttl: {
      title: t("缓存时长", "Cache duration"),
      note: t("两站共用。设为 0 时不缓存，仍遵守网站请求限制。", "Applies to both sites. Set to 0 to disable caching. Rate limits still apply."),
      range: [0, 60, 1, t(" 分钟", " min")],
    },
  },
  memo: {},
  outline: {
    delay: {
      title: t("悬停多久后显示", "Hover delay"),
      note: t("鼠标停在文档右侧的块滑条或上下箭头时显示。", "Hover over the block slider or arrows on the right to open the outline."),
      range: [0, 1500, 50, " ms"],
    },
    leave: {
      title: t("移开多久后关闭", "Close delay"),
      note: t("离开导航条和大纲后计时。按 Esc 立即关闭。", "Starts when you leave both the controls and the outline. Press Esc to close immediately."),
      range: [0, 1500, 50, " ms"],
    },
    width: {
      title: t("大纲宽度", "Outline width"),
      note: t("分屏时会根据可用空间自动缩窄。", "Shrinks to fit in split view."),
      range: [220, 560, 10, " px"],
    },
    depth: {
      title: t("默认展开层级", "Default heading depth"),
      items: {
        1: t("一级标题", "H1 only"), 2: t("至二级标题", "Through H2"), 3: t("至三级标题", "Through H3"),
        4: t("至四级标题", "Through H4"), 5: t("至五级标题", "Through H5"), 6: t("全部展开", "Expand all"),
      },
    },
    remember: {
      title: t("记忆折叠状态", "Remember collapsed headings"),
      note: t("仅在当前窗口记忆，关闭文档后清除。", "Only in this window, until you close the document."),
    },
    locate: {
      title: t("自动定位当前章节", "Find the current section"),
      note: t("打开时展开并居中当前章节，浏览时仅更新高亮。", "Expand and center the current section on open. As you browse, only the highlight changes."),
    },
    closeOnJump: {
      title: t("点击标题后收起", "Close after selecting a heading"),
      note: t("固定时保持打开，再点图钉或按 Esc 关闭。", "Stays open when pinned. Unpin or press Esc to close."),
    },
  },
  move: {
    mark: { title: t("高亮移动源", "Highlight source blocks") },
    color: { title: t("高亮颜色", "Highlight color") },
    alpha: {
      title: t("高亮底色不透明度", "Highlight opacity"),
      note: t("数值越大，底色越明显。", "Higher values make the background more visible."),
      range: [0, 50, 1, "%"],
    },
    confirm: {
      title: t("移动前确认", "Confirm before moving"),
      items: { none: t("无需确认", "Never"), cross: t("仅跨文档时确认", "Between documents"), always: t("每次移动前确认", "Always") },
    },
    toast: {
      title: t("移动结果通知", "Move notifications"),
      note: t("异常或结果不明时始终提示。", "Always report errors and uncertain results."),
    },
  },
};

function valid(value: unknown, initial: Value, field: Field) {
  if (typeof value !== typeof initial) return false;
  if (field.items) return Object.hasOwn(field.items, String(value));
  if (field.range) {
    const [min, max, step] = field.range;
    return typeof value === "number" && value >= min && value <= max && (value - min) % step === 0;
  }
  return typeof value === "boolean" || (typeof value === "string" && /^#[\da-f]{6}$/i.test(value));
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Materialize known fields only. Keep the original record for edits so a
// newer client's unrecognized properties survive an older client's save.
export function resolveOptions(data: Choices): Options {
  if (!record(data) || (data.options !== undefined && !record(data.options))) throw Error("Invalid settings");
  const result = structuredClone(defaults);
  for (const page of pages) {
    const values = data.options?.[page];
    if (typeof data[tools[page]] !== "boolean" || (values !== undefined && !record(values))) throw Error("Invalid tool");
    if (!values) continue;
    const target: Record<string, Value> = result[page];
    for (const [key, field] of Object.entries<Field>(fields[page])) {
      if (!Object.hasOwn(values, key)) continue;
      if (!valid(values[key], target[key]!, field)) throw Error("Invalid " + key);
      target[key] = values[key] as Value;
    }
  }
  return result;
}

export function edit(current: Choices, change: Change): Choices {
  const page = change.page;
  if ("checked" in change) return { ...current, [tools[page]]: change.checked };
  const patch = "reset" in change ? defaults[page] : { [change.key]: change.value };
  const options = { ...current.options, [page]: { ...current.options?.[page], ...patch } };
  return { ...current, options };
}
