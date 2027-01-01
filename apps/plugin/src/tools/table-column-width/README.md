# Fit table columns · 舒展列宽

[Command contract](../../../../../project-doc/design/ui/table-column-width/summary.md)
· [Sizing policy](../../../../../project-doc/design/backend/table-column-sizing/summary.md)
· [Host integration](../../../../../project-doc/design/ui/table-column-width/topics/host-integration.md)

The [adapter](../../integration/table-column-width.ts) contributes to the
[shared block menu](../../integration/block-menu.ts) under **Plugin → TickT Toolkits**
while the [workspace switch](../../integration/tool-switches.ts)
is on. One original editable NodeTable is checked again on click. No resize,
edit or document listener recalculates widths. Disabling retires open menu items.

[Table handling](index.ts) rejects merged, virtualized, embedded, rich/media
and fit-width tables. A temporary table with unconstrained columns measures
natural text widths with the editor's styles. [Allocation](widths.ts) budgets
short-column space, reading room and weighted shares for longer columns.
Only native column widths and conflicting width declarations change. The
adapter submits the resulting and previous block HTML as one editor update
with undo. A synchronous submission error restores the original styles.

Run `pnpm check` for [allocation](widths.test.ts),
[menu, measurement and transaction](../../integration/table-column-width.test.ts)
and [switch lifecycle](../../integration/tool-switches.test.ts) tests.
Use the [desktop checks](../../../../../project-doc/design/ui/table-column-width/probes/desktop.md)
for real layout, persistence and undo. The DOM tests mock browser measurements.
