<img src="apps/plugin/public/icon.png" width="72" alt="">

# TickT Toolkits

[中文使用说明](apps/plugin/public/README_zh_CN.md) · [English guide](apps/plugin/public/README.md) · [Releases](https://github.com/CherryGS/sy-tickt-toolkits/releases)

TickT Toolkits adds seven tools to SiYuan 3.9.0 or later. Keep a project
plan open while you browse reference notes, jump to a heading and move
related blocks into the plan. Each tool has its own switch.

## What you can do

| Task | How to try it | Where it works |
| --- | --- | --- |
| [Browse headings](apps/plugin/public/README.md#hover-outline) | Hover over the block slider and click a heading to jump in the same pane. | Desktop |
| [Bookmark a block](apps/plugin/public/README.md#page-bookmarks) | Press **Ctrl+Alt+Shift+B** at the caret or name a bookmark in the block menu. Find it in the hover outline. | Editable desktop documents |
| [Keep a tab open](apps/plugin/public/README.md#keep-tab-open) | Press **Ctrl+S** (**⌘S** on macOS) to keep a document open without editing or pinning it. | Desktop with **Open in the current tab** enabled |
| [Group coded tags](apps/plugin/public/README.md#coded-tags) | See `C1 - Programming` under `C - Computing` without renaming either tag. | Desktop and mobile, with automatic sorting |
| [Preview links](apps/plugin/public/README.md#link-previews) | Hover over a Bilibili video or GitHub repository link to read its details. | Text links in the editor and preview |
| [Move blocks](apps/plugin/public/README.md#block-move) | Mark blocks in one note and place them before or after a block in another. | Windows desktop after a local compatibility check |
| [Fit table columns](apps/plugin/public/README.md#fit-table-columns) | Use the block menu to size columns to their contents once. | Editable text tables |

Open a block’s menu and choose **Plugin → TickT Toolkits** to see the
available bookmark, table and block move commands for your selection.

> [!NOTE]
> Link previews are on by default. Hovering can send the video ID or
> repository owner and name to the respective service. In **Link previews**,
> disable either site or require Ctrl or Alt while hovering.

## Quick start

1. [Download the release ZIP](https://github.com/CherryGS/sy-tickt-toolkits/releases/latest/download/package.zip) or [build from source](#build-from-source).
2. In SiYuan, open **Marketplace → Downloaded → Install local package**.
   Select `package.zip` and enable **TickT Toolkits**.
3. On desktop, open a long document with headings and a scrollbar.
   Hover over the slider on the right for 300 ms. Click a heading to jump
   there, then press **Esc** to close the outline.

## Keep just the tabs you need

Enable **Open in the current tab** in SiYuan settings. Open your project
plan and press **Ctrl+S**. Now open two reference notes in succession.
The second replaces the first if you didn’t edit or keep it. Your plan stays
open, and the shortcut leaves its contents and undo history untouched.

## Settings and limits

Open **TickT Toolkits → General** in desktop plugin settings. All seven
switches start on. SiYuan syncs your choices with workspace plugin data.
Turning a tool off keeps its preferences and completed changes.

**Block move** needs a successful check on each Windows desktop. Choose
**Verify block moves** to run a temporary copy of the local SiYuan desktop
and kernel with test notes in an isolated workspace. Repeat after a SiYuan
version change. By default, choosing a destination moves the blocks immediately.

## Build from source

Use Node.js 26 and the pnpm version pinned in [package.json](package.json).
From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm package:artifacts
```

Install `apps/plugin/dist/package.zip` as described above. These commands
leave workspaces untouched. **`pnpm build` installs into `E:/Data/Siyuan`.**
See the [build and deployment guide](scripts/README.md#build-from-source)
or [find a tool’s source and tests](apps/plugin/TOOLS.md).

## Publish a release

Maintainers can [prepare and publish a release](scripts/README.md#publish-a-release)
or [recover an interrupted release](scripts/README.md#recover-an-interrupted-release)
using the saved tag and package.

## License

[MIT](LICENSE) © TickT. The release tooling and tests adapted from
sy-another-graph retain their [MIT notice](scripts/LICENSE-sy-another-graph.txt).
