# Link hover card

This tool shows the note's own link details alongside verified public
Bilibili or GitHub information. Start with the [reading interaction](../../../../../project-doc/design/webui/link-hover-card/summary.md)
and [site rules](../../../../../project-doc/design/standard/link-preview-data/summary.md).

- [Workspace switch](../../integration/tool-switches.ts) → [SiYuan adapter](../../integration/link-hover-card.ts)
  → [public entry](index.ts). SiYuan 3.9.0 uses inline marks in the editable
  and disabled WYSIWYG tree and anchors in rendered preview. Recheck the
  selectors, native address span in `before-show-tooltip` and temporary
  removal and restoration of preview titles on host changes. No note edits.
- [Hover](hover.ts) checks the enabled site and held modifier on entry
  before suppressing a hint. Releasing the modifier during dwell cancels
  the attempt. Dwell and exit delays use milliseconds. The adapter's
  `refresh()` retires an attempt when preferences change. Disabled covers
  skip both image requests and display. [Card](card.ts) renders plain text
  and image data in a scrollable panel outside the note.
- [Sites](sites.ts) owns literal paths, endpoint construction, response
  verification, cover restrictions and part selection. [Lookup](lookup.ts)
  owns per-window memory, deadlines and bounded waits. Changing the cache
  lifetime in minutes drops successes, including covers. Zero skips reuse.
  Service waits survive either change until expiry or disposal. The adapter calls
  the kernel's `/api/network/forwardProxy` through `fetchSyncPost` for both
  text and image bytes. Keep redirects disabled and forward no note data
  or credentials. Aborting stops frontend work. The kernel has its own timeout.

Run `pnpm --dir apps/plugin test link-hover-card` for [sites](sites.test.ts),
[lookup](lookup.test.ts) and [host interaction](../../integration/link-hover-card.test.ts).
Run `pnpm check`, then check [host behavior](../../../../../project-doc/design/webui/link-hover-card/probes/host.md)
and [public responses](../../../../../project-doc/design/standard/link-preview-data/probes/sites.md)
in a disposable workspace. See the [tool index](../../../TOOLS.md) for removal.
