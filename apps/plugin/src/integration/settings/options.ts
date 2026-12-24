export const tools = {
  avif: "automatic-avif", night: "night-image-dimming", tags: "coded-tag-display",
  links: "link-hover-card", memo: "shorthand-settings", move: "marked-block-move", outline: "hover-outline",
} as const;
export type Tool = keyof typeof tools;
export type Page = Tool | "general";
export const pages = Object.keys(tools) as Tool[];
export const titles = {
  general: "通用", avif: "图片转换", night: "夜间图片滤镜", tags: "编码标签",
  links: "链接预览", memo: "闪念速记", move: "块移动", outline: "悬浮大纲",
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
    paste: { title: "粘贴时自动转换", note: "尝试压缩粘贴的 PNG、JPEG 和 WebP 图片。" },
    manual: { title: "在图片菜单显示「转换为 AVIF」", note: "手动转换会保留原图，替换符合条件的引用。" },
    q: { title: "压缩质量", note: "粘贴和手动转换共用。质量过低会丢失小字和细线等细节。", range: [1, 100, 1, ""] },
    save: { title: "自动转换的最低节省比例", note: "只影响粘贴。未达标或文件没有变小就保留原图。", range: [0, 80, 5, "%"] },
    min: { title: "跳过小图片", note: "粘贴时跳过小于指定大小的图片。", items: {
      0: "不限制", 50: "50 KiB", 100: "100 KiB", 200: "200 KiB", 500: "500 KiB",
    } },
    notice: { title: "转换结果通知", note: "详细通知包含数量、体积变化和原因。", items: {
      detailed: "详细", compact: "精简", errors: "仅异常",
    } },
  },
  night: {
    mode: { title: "默认显示效果", note: "仅影响暗色模式下的本地图片。", items: { invert: "反色", dim: "降低亮度" } },
    level: { title: "图片亮度", note: "对使用「降低亮度」的图片生效。", range: [10, 100, 5, "%"] },
    zoom: { title: "放大时沿用滤镜", note: "查看大图时保留当前图片的显示效果。" },
  },
  tags: {
    code: { title: "按编码构建层级", note: "自动排序时，按编码将标签放入上级分支。" },
    step: { title: "逐层展开和折叠", note: "每次点击工具栏按钮只展开或折叠一层。" },
  },
  links: {
    bili: { title: "Bilibili", note: "视频详情页和分 P 链接" },
    git: { title: "GitHub", note: "公开仓库首页" },
    trigger: { title: "触发方式", items: { hover: "鼠标悬停", ctrl: "按住 Ctrl 悬停", alt: "按住 Alt 悬停" } },
    delay: { title: "悬停多久后显示", range: [100, 1200, 50, " ms"] },
    leave: { title: "移开多久后关闭", range: [0, 1000, 10, " ms"] },
    cover: { title: "显示视频封面" },
    ttl: { title: "缓存时长", note: "两站共用。设为 0 时不缓存，仍遵守网站请求限制。", range: [0, 60, 1, " 分钟"] },
  },
  memo: {},
  outline: {
    delay: { title: "悬停多久后显示", note: "鼠标停在文档右侧的块滑条或上下箭头时显示。", range: [0, 1500, 50, " ms"] },
    leave: { title: "移开多久后关闭", note: "离开导航条和大纲后计时。按 Esc 立即关闭。", range: [0, 1500, 50, " ms"] },
    width: { title: "大纲宽度", note: "分屏时会根据可用空间自动缩窄。", range: [220, 560, 10, " px"] },
    depth: { title: "默认展开层级", items: {
      1: "一级标题", 2: "至二级标题", 3: "至三级标题", 4: "至四级标题", 5: "至五级标题", 6: "全部展开",
    } },
    remember: { title: "记忆折叠状态", note: "仅在当前窗口记忆，关闭文档后清除。" },
    locate: { title: "自动定位当前章节", note: "打开时展开并居中当前章节，浏览时仅更新高亮。" },
    closeOnJump: { title: "点击标题后收起", note: "固定时保持打开，再点图钉或按 Esc 关闭。" },
  },
  move: {
    mark: { title: "高亮移动源" },
    color: { title: "高亮颜色" },
    alpha: { title: "高亮底色不透明度", note: "数值越大，底色越明显。", range: [0, 50, 1, "%"] },
    confirm: { title: "移动前确认", items: { none: "无需确认", cross: "仅跨文档时确认", always: "每次移动前确认" } },
    toast: { title: "移动结果通知", note: "异常或结果不明时始终提示。" },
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
