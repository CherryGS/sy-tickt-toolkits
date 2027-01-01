# Move marked blocks

See the [move contract](../../../../../project-doc/design/backend/marked-block-move/summary.md)
and [interaction contract](../../../../../project-doc/design/ui/marked-block-actions/summary.md).
The tool accepts top-level paragraphs and headings in document order,
whole database blocks, ordinary lists and sublists, and item selections
across parents and depths. A folded heading carries its section.
Database rows and rendered cells are outside the carrier block's saved
identity. Check its binding through placement, undo and redo. Reject
mixed item and non-item sets and list targets that flatten a selected
container. Adding a list ancestor or descendant retires overlapping marks
only after full validation. Embedded results, multi-column layouts and
ambiguous selections are excluded.

- The [adapter](../../integration/marked-block/index.ts) mounts compatibility
  verification in the block move settings page. The native block menu can
  open that page directly. The adapter groups editing commands under
  **插件 → TickT Toolkits → 块移动** with `iconMove`. Verification and busy
  entries replace the move submenu inside the [shared menu](../../integration/block-menu.ts). It also binds SiYuan confirmation and
  toasts. A temporary screen stylesheet highlights selected IDs in editor
  tabs without adding attributes to serialized block HTML. Call `refresh()`
  on a preference change to repaint or hide the highlight while retaining
  the selection.
  Turning off the [workspace switch](../../integration/tool-switches.ts)
  clears the mark, retires old menus and interrupts verification. Keep
  the session alive for submitted move checks and notifications.
  See [adapter tests](../../integration/marked-block/index.test.ts)
  and [action tests](actions.test.ts).
- [actions.ts](actions.ts) owns the window-local mark, menu states and
  submission boundary. Optional confirmation precedes taking the device
  lock and checking the source and target. Cancellation keeps the mark.
  Choose success feedback at dispatch and always report uncertain outcomes
  in the live session. Never retry an unconfirmed native drop.
- [engine.ts](engine.ts) combines [saved and live checks](evidence.ts)
  with [SiYuan gutter gestures](drag.ts). Revisions check the original
  signature before updating a same-document set. Use one saved tree for
  both checks. The native selection is restored immediately after capturing
  the revised drag. The engine keeps the host transfer
  payload in memory, including the editor HTML. No personal content is
  written to the verification record.
- [eligibility.ts](eligibility.ts) defines the version key. Bump the
  move or suite revision when changing the corresponding behavior.
  [device.ts](../../integration/marked-block/device.ts) serializes
  operations across windows and stores the local result under
  `%LOCALAPPDATA%/sy-tickt-toolkits/block-move.json`.
- [runtime.ts](../../integration/marked-block/runtime.ts) copies the
  desktop runtime to a fresh temporary tree on manual verification only.
  It probes a free port on `127.0.0.1` and supplies `--port` to avoid the
  all-interface probe in SiYuan 3.9's `getAvailablePort`. Check that the
  temporary executable creates no new Windows Firewall prompt on upgrade.
  [desktop.cjs](../../integration/marked-block/desktop.cjs) redirects
  desktop startup, constrains kernel arguments and controls shutdown.
  [fixture.ts](../../integration/marked-block/fixture.ts) is the separate
  `move-check.js` entry for this temporary workspace. It runs
  [suite.ts](suite.ts) against generated documents through the same engine.
  The temporary `stage` file reports the current trial for settings only.
  Progress never counts as proof of completion.
  Package both JavaScript entries and assets together. No verifier plugin
  is installed in the user's workspace.

Run `pnpm check` and the [Windows interaction checks](../../../../../project-doc/design/ui/marked-block-actions/probes/host.md#pending-interaction-checks)
in a disposable desktop. Check the actual build, startup without a kernel
launch by this tool, the native menus, fresh and interrupted verification,
cleanup and restart. An unrecognized link or locked file can leave a
temporary directory. Investigate its ownership before manual cleanup.
Removing the tool also requires removing its verifier build mode.
