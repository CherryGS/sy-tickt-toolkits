import { t } from "../../locale";

export const tools = {
  tags: "coded-tag-display",
  links: "link-hover-card", keep: "keep-tab", move: "marked-block-move", outline: "hover-outline",
  columns: "table-column-width", bookmarks: "page-bookmarks",
} as const;
export type Tool = keyof typeof tools;
export type Page = Tool | "general";
export const pages = Object.keys(tools) as Tool[];
export const titles = {
  general: t("通用", "General"),
  tags: t("编码标签", "Coded tags"),
  links: t("链接预览", "Link previews"),
  keep: t("保留页签", "Keep tab open"),
  move: t("块移动", "Block move"),
  outline: t("悬浮大纲", "Hover outline"),
  bookmarks: t("页内书签", "Page bookmarks"),
  columns: t("舒展列宽", "Fit table columns"),
};

export const defaults = {
  tags: { code: true, step: true },
  links: { bili: true, git: true, trigger: "hover" as "hover" | "ctrl" | "alt", delay: 350, leave: 220, cover: true, ttl: 10 },
  outline: { delay: 300, leave: 500, width: 320, depth: 6, remember: true, locate: true, closeOnJump: false },
  keep: {},
  columns: {},
  bookmarks: {},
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
  tags: {
    code: {
      title: t("按编码构建层级", "Group tags by code"),
      note: t("自动排序时，按编码分组，同级编码按 ASCII 字典序排列。", "In automatic sort modes, group tags by code and sort sibling codes in ASCII order."),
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
  keep: {},
  columns: {},
  bookmarks: {},
  outline: {
    delay: {
      title: t("悬停多久后显示", "Hover delay"),
      note: t("鼠标停在文档右侧的块滑条或上下箭头时显示。", "Hover over the block slider or arrows on the right to open the outline."),
      range: [0, 1500, 50, " ms"],
    },
    leave: {
      title: t("移开多久后关闭", "Close delay"),
      note: t("未固定时，离开导航条和大纲后计时。固定后可点 × 关闭，Esc 仅在大纲内生效。", "Starts when you leave the controls and outline. If pinned, click × or press Esc with focus inside the outline."),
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
      title: t("跳转后收起", "Close after jumping"),
      note: t("固定时跳转后保持打开，取消固定后恢复此设置。", "The outline stays open after a jump while pinned. Unpin to restore this setting."),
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
