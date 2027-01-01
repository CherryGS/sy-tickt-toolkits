# Tool maintenance

Match the requested effect first. When several tools share a keyword, use
the effect to disambiguate or ask for clarification. Follow the tool's
note for its design, code, data and checks.

| Search terms | Effect | Tool and note |
| --- | --- | --- |
| Tags, code, hierarchy, classification, expand, collapse, fold, 标签, 编码, 逐层, 展开, 折叠 | Group coded tags and step each branch one level with the panel buttons | [coded-tag-display](src/tools/coded-tag-display/README.md) |
| Hover, tooltip, link, preview, Bilibili, BV, GitHub, 链接, 悬停, 预览, 分P | Read video or repository details in a note | [link-hover-card](src/tools/link-hover-card/README.md) |
| Tab, preview, keep open, Ctrl+S, Cmd+S, 页签, 标签页, 窗口, 编辑过, 替换 | Keep the active preview document open | [keep-tab](src/tools/keep-tab/README.md) |
| Gutter, move, drag, references, compatibility, attribute view, nested lists, 数据库, 列表, 块移动, 标记为移动源, 追加到移动源, 从移动源移除, 取消标记 | Verify the Windows desktop and move marked blocks before or after a target | [marked-block-move](src/tools/marked-block-move/README.md) |
| Outline, headings, slider, navigation, pin, drag, 大纲, 标题, 悬浮, 分屏, 滑条, 固定, 拖动 | Navigate headings and page bookmarks in the hovered desktop editor | [hover-outline](src/tools/hover-outline/README.md) |
| Page bookmarks, block menu, shortcut, excerpt, 页内书签, 命名, 摘要, 块浮标 | Mark a block for later navigation in this document | [page-bookmarks](src/tools/page-bookmarks/README.md) |
| Table, column width, gutter, fit, 表格, 舒展列宽, 块浮标, 留白 | Save content-based column widths once for an editable table | [table-column-width](src/tools/table-column-width/README.md) |

[Plugin lifecycle](src/index.ts) → [workspace switches](src/integration/tool-switches.ts)
→ host adapters in `src/integration/` → public entries in `src/tools/<id>/`.
The index and notes are for lookup only.

The [shared block menu](src/integration/block-menu.ts) collects applicable
page bookmark, table sizing and move actions in **Plugin → TickT Toolkits**.
Keep the order stable across activations. See the [menu contract](../../project-doc/design/ui/block-menu/summary.md)
and [integration tests](src/integration/tool-switches.test.ts).

Use [t](src/locale.ts) with Chinese and English text where the tool or
adapter renders it. Keep page IDs, option values and storage keys stable
across languages. Leave user content and host diagnostics in their original language.

For settings, activation, sync, 工具开关 or 工作空间同步, see the
[switch contract](../../project-doc/design/ui/tool-switches/summary.md)
and [integration tests](src/integration/tool-switches.test.ts). The integration
maps tool IDs to booleans in `tool-switches.json` in workspace plugin data.
The optional `options` object groups preferences by page. See
[fields and validation](src/integration/settings/options.ts) and
[settings pages](src/integration/settings/view.ts) for controls and previews.
It owns the desktop Setting, fresh reads, save ordering and adapter lifetimes.
[Detail rows](src/integration/tool-details.ts) mount the block move verification panel.

- **Change** the owner and refresh its note and lookup terms. For a shared
  dependency trace its other consumers before changing it.
- **Add** a tool with its adapter, switch and lifecycle wiring, tests, note
  and row here. Account for existing preferences when changing the ID set.
- **Remove** those connections and files together. Keep other consumers'
  dependencies, user data and past results intact.

See the [maintenance contract](../../project-doc/design/backend/toolkit-architecture/summary.md)
and [directory decision](../../project-doc/design/backend/toolkit-architecture/topics/plugin-tool-directories.md).

## Package artwork and help

Keep [English](public/README.md) and [Chinese](public/README_zh_CN.md) help
in sync with the menu labels. SiYuan selects the file via [plugin.json](public/plugin.json).
To export the [icon source](artwork/icon.svg) from the repository root, run

```sh
magick -background none -density 192 apps/plugin/artwork/icon.svg -resize 160x160 -depth 8 -strip PNG32:apps/plugin/public/icon.png
```
