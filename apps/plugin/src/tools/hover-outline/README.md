# Hover outline

Use the desktop editor's native block slider or arrows to browse and jump
to headings and optional page bookmarks in that editor. The panel overlays text without changing the
note or dock. Start with the [interaction contract](../../../../../project-doc/design/ui/hover-outline/summary.md)
and [tool index](../../../TOOLS.md).

- [Workspace switches](../../integration/tool-switches.ts) connect the
  [SiYuan adapter](../../integration/hover-outline/index.ts) through the [public entry](index.ts).
  Check the adapter for editor eligibility, ownership, live heading and
  location requests, initial panel placement and native navigation.
- [Session](session.ts) coordinates hover timing, dismissal, temporary
  pinning, cancellation and per-document memory in the current window.
  Unpinning resumes the leave timer only when already outside both surfaces.
  The adapter handles Escape anywhere for an unpinned panel. When pinned,
  only handle Escape with focus inside the panel and offer a close button
  beside the pin. Preserve editor Escape handling while writing.
  [Header dragging](drag.ts) captures the pointer and keeps the panel
  inside the window for this opening, independent of pinning.
  [Panel](panel.ts) uses SiYuan's list and focused row classes for heading
  highlights. Keep [scoped styles](panel.css) for the overlay and controls.
  Short and blank documents use the same controls. Keep watching for
  heading edits even when the tree is empty, skipping location lookups
  until any row appears. A pinned refresh failure hides stale entries
  and offers a retry in place.
  The session mounts and positions the panel before requesting initial
  location. Later location changes update the highlight without scrolling.
- [Tree operations](tree.ts) use heading levels for bulk expansion and
  hierarchy for context. The session supplies browsing folds by ID. A missing
  entry uses the initial depth. Search has its own temporary folds and
  restores the previous browsing position when cleared. Merge the optional
  [projection](../../integration/page-bookmarks/data.ts) in document order
  and flatten marked rows for bookmark browsing. Keep the original heading
  title searchable. A bookmark failure leaves the native tree available.
  Consult the [bookmark note](../page-bookmarks/README.md) for storage,
  editor eligibility and pre-jump verification.

Run `pnpm --dir apps/plugin test hover-outline` for [panel](panel.test.ts),
[session](session.test.ts) and [host](../../integration/hover-outline/)
checks, then `pnpm check`. In a disposable desktop workspace, verify split
views of one document, unloaded headings, native navigation controls,
focus, search, dragging across splits, resizing, unpinning and Escape.
