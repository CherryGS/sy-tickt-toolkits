# Tool maintenance

Match the requested effect first. When several tools share a keyword, use
the effect to disambiguate or ask for clarification. Follow the tool's
note for its design, code, data and checks.

| Search terms | Effect | Tool and note |
| --- | --- | --- |
| Night, dark mode, image, invert, dim, brightness, 降低亮度, 跟随默认 | Change how local images look while reading | [night-image-dimming](src/tools/night-image-dimming/README.md) |
| Paste, clipboard, image menu, screenshot, upload, AVIF, ICC, Display P3, sRGB, compress, asset, relink, toast, 粘贴, 压缩, 转换为 AVIF, 替换引用 | Choose smaller images on paste or convert an existing asset and relink its references | [automatic-avif](src/tools/automatic-avif/README.md) |
| Tags, code, hierarchy, classification, expand, collapse, fold, 标签, 编码, 逐层, 展开, 折叠 | Group coded tags and step each branch one level with the panel buttons | [coded-tag-display](src/tools/coded-tag-display/README.md) |
| Hover, tooltip, link, preview, Bilibili, BV, GitHub, 链接, 悬停, 预览, 分P | Read video or repository details in a note | [link-hover-card](src/tools/link-hover-card/README.md) |
| Mobile, shorthand, quick capture, daily note, settings, sync, 闪念速记, 日记路径, 插件设置 | Set the mobile shorthand destination on desktop | [shorthand-settings](src/tools/shorthand-settings/README.md) |
| Gutter, move, drag, references, compatibility, attribute view, nested lists, 数据库, 列表, 块移动, 标记为移动源, 追加到移动源, 从移动源移除, 取消标记 | Verify the Windows desktop and move marked blocks before or after a target | [marked-block-move](src/tools/marked-block-move/README.md) |
| Outline, headings, slider, navigation, 大纲, 标题, 悬浮, 分屏, 滑条 | Navigate headings in the hovered desktop editor | [hover-outline](src/tools/hover-outline/README.md) |

[Plugin lifecycle](src/index.ts) → [workspace switches](src/integration/tool-switches.ts)
→ host adapters in `src/integration/` → public entries in `src/tools/<id>/`.
The index and notes are for lookup only.

Use [t](src/locale.ts) with Chinese and English text where the tool or
adapter renders it. Keep page IDs, option values and storage keys stable
across languages. Leave user content and host diagnostics in their original language.

For settings, activation, sync, 工具开关 or 工作空间同步, see the
[switch contract](../../project-doc/design/webui/tool-switches/summary.md)
and [integration tests](src/integration/tool-switches.test.ts). The integration
maps tool IDs to booleans in `tool-switches.json` in workspace plugin data.
The optional `options` object groups preferences by page. See
[fields and validation](src/integration/settings/options.ts) and
[settings pages](src/integration/settings/view.ts) for controls and previews.
It owns the desktop Setting, fresh reads, save ordering and adapter lifetimes.
[Detail rows](src/integration/tool-details.ts) preserve drafts until the dialog closes.

- **Change** the owner and refresh its note and lookup terms. For a shared
  dependency trace its other consumers before changing it.
- **Add** a tool with its adapter, switch and lifecycle wiring, tests, note
  and row here. Account for existing preferences when changing the ID set.
- **Remove** those connections and files together. Keep other consumers'
  dependencies, user data and past results intact.

See the [maintenance contract](../../project-doc/design/standard/toolkit-architecture/summary.md)
and [directory decision](../../project-doc/implementation/adr/plugin-tool-directories.md).

## Package artwork and help

Keep [English](public/README.md) and [Chinese](public/README_zh_CN.md) help
in sync with the menu labels. SiYuan selects the file via [plugin.json](public/plugin.json).
To export the [icon source](artwork/icon.svg) from the repository root, run

```sh
magick -background none -density 192 apps/plugin/artwork/icon.svg -resize 160x160 -depth 8 -strip PNG32:apps/plugin/public/icon.png
```
