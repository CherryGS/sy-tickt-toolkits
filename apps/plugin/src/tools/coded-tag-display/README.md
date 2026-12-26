# Coded tag display

[Contract](../../../../../project-doc/design/webui/coded-tag-display/summary.md)
· [Host evidence and live checks](../../../../../project-doc/design/webui/coded-tag-display/probes/panel.md)
· [Maintenance index](../../../TOOLS.md)

The [workspace switch](../../integration/tool-switches.ts) waits for layout
readiness before connecting the desktop or mobile tag
dock through [the adapter](../../integration/coded-tag-display.ts) and
[public entry](index.ts). [Classification](classify.ts) projects the complete
ordered tag array before filtering. It validates v2 labels before stripping
periods from codes, sorts formal tags by ASCII code and tracks unique
prefixes to assign the nearest parent. Native rows keep their positions
among the remaining roots. [Panel folds](folds.ts) separates coded
folds from native folds across updates and steps each branch one level
per toolbar click, including in manual mode and in panels with only native
tags. Fold state is local to this panel. There are no tag or order writes
or other tool dependencies.

The adapter's `refresh()` applies the two workspace preferences independently.
Turning off grouping suspends coded browsing folds while complete updates
continue to discard obsolete parents. Toolbar-only changes preserve the
current rows and both fold sets. With stepping off the adapter delegates
both commands to SiYuan on the displayed hierarchy.

## Host assumptions

SiYuan 3.9.0 exposes the model with `getModelByDockType("tag")`. Its private
`tree` and synchronous `rebuild` are version-sensitive. The adapter polls for
replacement and sort changes, wrapping only the current instance. Check
these assumptions on upgrades.

- Accepted loads replace `data` and `sort` before rebuilding. Root depth is
  zero. `Lute.UnEscapeHTMLStr` decodes each label. The native filter and
  renderer use the temporary tree during rebuild and retain the row index.
- `collapsed` and `filterCollapsed` contain decoded labels. A changed
  `filterValue` clears the second set. `byLabel` includes folded descendants.
- The toolbar calls `expandAll` and `collapseAll`. Use `rows` for one
  snapshot of reachable rows, including those outside the viewport.
  Collect all changes before updating the active fold set and rebuilding.
  Opening a parent this way folds any newly exposed child branches.
  Row arrows keep their native behavior. Restore both methods on detach.
- Manual moves require both loaded and configured sort to be 6. The adapter
  leaves both the native array and native sibling references in place for
  manual moves. Incompatible updates use the native rebuild.

Run `pnpm check` at the repository root. See [classification tests](classify.test.ts)
and [adapter tests](../../integration/coded-tag-display.test.ts). Repeat the
linked live checks in a disposable workspace for host integration changes.
