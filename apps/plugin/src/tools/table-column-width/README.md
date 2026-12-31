# Fit table columns · 舒展列宽

The [adapter](../../integration/table-column-width.ts) listens only to
`click-blockicon` while the [workspace switch](../../integration/tool-switches.ts)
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
Use the [desktop checks](../../../../../project-doc/implementation/active/webui/table-column-width.md)
for real layout, persistence and undo. The DOM tests mock browser measurements.
