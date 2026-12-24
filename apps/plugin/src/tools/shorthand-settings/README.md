# Mobile shorthand settings

[Contract](../../../../../project-doc/design/webui/shorthand-settings/summary.md)
· [Host observations](../../../../../project-doc/design/webui/shorthand-settings/probes/host.md)
· [Maintenance index](../../../TOOLS.md)

The [workspace switch](../../integration/tool-switches.ts) gates the
[adapter](../../integration/shorthand-settings.ts) in desktop settings and
on native mobile layout readiness and plugin data changes. Disabling it
preserves the open draft and the mobile receipt. Reactivation checks the
latest delivered revision. See the [delivery tests](../../integration/tool-switches.test.ts).

- [Form](settings.ts) creates a fresh draft on each open. Page reset uses
  `form.reset()` to restore the last confirmed pair known to this draft.
  Only an explicit save publishes a change. The daily path shortcut copies
  text only. Structured targets need manual entry. The illustrative preview
  uses the local date for simple `{{now | date "2006/01/02"}}` layouts.
  Other template expressions stay unevaluated.
- [Destination](destination.ts) checks notebooks and records. Recheck
  guide IDs and path normalization against SiYuan on upgrades.
- A desktop save replaces `shorthand.json` in workspace plugin data.
  Optional `savedAt` records Unix milliseconds for display. Older records
  remain valid. A retry of the same unconfirmed draft reuses its revision
  and timestamp. Only the revision determines mobile delivery identity.
  The mobile adapter patches only `shorthandSaveBox` and `shorthandSavePath`,
  then records the successful revision under `sy-tickt-toolkits.shorthand.applied`
  in device-local kernel storage. Losing that receipt or restoring an older
  shared file can reapply settings. Removing the tool leaves native settings,
  stored data and documents intact.

Run `pnpm check` for the [integration tests](../../integration/shorthand-settings.test.ts).
In a disposable workspace save a daily path, reopen, sync to an enabled
phone and check its native document settings. Edit the phone locally and
sync again. Confirm it keeps the override until a new desktop save.
