# Keep a document tab open

[Contract](../../../../../project-doc/design/webui/keep-tab/summary.md)
· [Maintenance index](../../../TOOLS.md)

The [adapter](../../integration/keep-tab.ts) registers one SiYuan command
with default hotkey `⌘S`. The [workspace switch](../../integration/tool-switches.ts)
gates execution. SiYuan handles remapping and command removal at unload.
The active document tab owns the header. If there is no active pane, require
focus inside the editor before using its model.

[Tab behavior](index.ts) depends on SiYuan's internal `item--unupdate`
class. On Windows 3.9.1 both the native keep-open double click and a real
edit remove that class. Keep the editor's `updated` flag, undo stack,
pin status and file tree preferences untouched. No plugin tab state persists.

Run `pnpm check` for [targeting](../../integration/keep-tab.test.ts) and
[switch lifecycle](../../integration/tool-switches.test.ts). On host upgrades,
enable **Open in the current tab**, open A and press Ctrl+S. Open B then C
in the same pane. A and C should remain, with A unpinned. Repeat without
the shortcut and check that A is replaced. Check the other pane in split
view and confirm the command leaves it alone.
