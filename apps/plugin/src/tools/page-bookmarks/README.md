# Page bookmarks

Use **Plugin → TickT Toolkits** in the desktop [block menu](../../integration/block-menu.ts)
or the caret command to keep one named or
unnamed mark per block. Start with the [interaction contract](../../../../../project-doc/design/ui/page-bookmarks/summary.md),
[data contract](../../../../../project-doc/design/backend/page-bookmarks/summary.md)
and [tool index](../../../TOOLS.md).

- [Workspace settings](../../integration/tool-switches.ts) gate the [editor adapter](../../integration/page-bookmarks/index.ts)
  and pass availability separately to the [outline adapter](../../integration/hover-outline/host.ts).
  The editor adapter owns menu, shortcut, confirmation, identity checks,
  cancellation and the lifetime of the [marker style](marker.css). Hide the
  marker while SiYuan uses the block’s `::after` for selection or a jump
  highlight. Check both paragraphs and headings when changing these styles.
- [Bookmark rules](index.ts) interpret only `custom-tickt-bookmark`.
  Use `1` for unnamed, `n:` followed by a trimmed name for named, and
  null for removal. SiYuan owns retention and sync. Ignore unrecognized
  values. Never set native bookmark or name fields.
- [Data adapter](../../integration/page-bookmarks/data.ts) combines paged
  index candidates with loaded marks, checks current attributes, reads
  physical children including nested containers, and verifies document
  membership before commands and jumps. The [hover outline](../hover-outline/README.md)
  owns merging, search, folds, flat mode and navigation.

Run `pnpm --dir apps/plugin test page-bookmarks hover-outline tool-switches`
for [editor](../../integration/page-bookmarks/index.test.ts), [projection](../../integration/page-bookmarks/data.test.ts),
panel, session and switch checks. Run `pnpm check` before acceptance. In an
isolated desktop workspace, check keyboard dispatch, dialog cancellation,
native attributes, two splits, folded and unloaded jumps, and pinned refresh.
