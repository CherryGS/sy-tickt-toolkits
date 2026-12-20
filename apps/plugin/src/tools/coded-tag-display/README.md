# Coded tag display

[Contract](../../../../../project-doc/design/webui/coded-tag-display/summary.md)
· [Host evidence and live checks](../../../../../project-doc/design/webui/coded-tag-display/probes/panel.md)
· [Maintenance index](../../../TOOLS.md)

[Plugin layout readiness](../../index.ts) connects the desktop or mobile tag
dock through [the adapter](../../integration/coded-tag-display.ts) and
[public entry](index.ts). [Classification](classify.ts) projects the complete
ordered tag array before filtering. [Panel folds](folds.ts) separates coded
folds from native folds across updates. All state is local to this panel.
There are no data writes or other tool dependencies.

## Host assumptions

SiYuan 3.9.0 exposes the model with `getModelByDockType("tag")`. Its private
`tree` and synchronous `rebuild` are version-sensitive. The adapter polls for
replacement and sort changes, wrapping only the current instance. Check
these assumptions on upgrades.

- Accepted loads replace `data` and `sort` before rebuilding. Root depth is
  zero. `Lute.UnEscapeHTMLStr` decodes each label. The native filter and
  renderer use the temporary tree during rebuild and retain the row index.
- `collapsed` and `filterCollapsed` contain decoded labels. A changed
  `filterValue` clears the second set. `byLabel` includes all filtered rows,
  even folded and offscreen descendants.
- Manual moves require both loaded and configured sort to be 6. The adapter
  leaves both the native array and native sibling references in place for
  manual moves. Incompatible updates use the native rebuild.

Run `pnpm check` at the repository root. See [classification tests](classify.test.ts)
and [adapter tests](../../integration/coded-tag-display.test.ts). Repeat the
linked live checks in a disposable workspace for host integration changes.
