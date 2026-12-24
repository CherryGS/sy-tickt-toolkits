# AVIF conversion on paste and from the image menu

See the [conversion contract](../../../../../project-doc/design/standard/automatic-avif/summary.md)
and [actions and feedback](../../../../../project-doc/design/webui/avif-actions/summary.md).
Paste selects supplied files before upload. The explicit command can add
an asset and change references across notebooks. It retains the original.

- One [workspace switch](../../integration/tool-switches.ts) connects both
  triggers through the [SiYuan adapter](../../integration/automatic-avif.ts)
  to the [public entry](index.ts). The adapter owns `before-upload-assets`,
  `open-menu-image`, editor checks, worker lifetimes, kernel calls, native
  notifications and teardown. It snapshots preferences on paste or manual
  invocation. Both use the selected quality. Only paste uses the small-file
  cutoff and minimum saving. Recheck the [upload coordinator](../../../../../project-doc/design/standard/automatic-avif/probes/host.md)
  and [relink behavior](../../../../../project-doc/design/standard/automatic-avif/topics/workflow.md#manual-conversion)
  when changing the supported SiYuan version.
- [Selection](selection.ts) identifies positions to consider, preserves
  originals and applies the byte threshold. [Format checks](formats.ts)
  restrict conversion to supported still containers and pixel modes.
  Both triggers accept RGB matrix/curve ICC profiles up to 1 MiB in JPEG
  APP2, PNG iCCP and WebP ICCP. Keep rejecting MPF, animations and ambiguous
  profiles. [Conversion](convert.ts) decodes the original bytes with browser
  color management and reads sRGB pixels, then checks oriented dimensions
  and alpha against the decoded AVIF. [Paste summaries](results.ts) include unchanged
  images when measuring paste savings. Notification preferences can shorten
  or silence ordinary successes. Keep partial results and warnings visible.
- [Manual conversion](manual.ts) guards asset identity and concurrent
  invocations, verifies upload and preflight results and counts confirmed
  references. SiYuan handles the global rewrite and editor reload. Avoid
  retries or deletion after an uncertain write.
- Vite emits the [worker](convert.worker.ts) as a plugin asset with the
  single-threaded [encoder](codec.ts) and WebAssembly bundled inside.
  `@jsquash/avif` in the [manifest](../../../package.json) and the
  [codec notices](../../../public/LICENSE-avif.txt) are private to this tool.
  Keep the worker asset with the distribution. Changing the codec or
  profile requires repeating the visual and chroma checks.

Run `pnpm --dir apps/plugin test automatic-avif` from the repository
root for [containers](formats.test.ts), [conversion](convert.test.ts),
[paste timing](../../integration/automatic-avif.test.ts) and
[image menu and relinking](../../integration/automatic-avif-menu.test.ts).
Run `pnpm check`, then follow the [host](../../../../../project-doc/design/standard/automatic-avif/probes/host.md#integration-check)
and [codec](../../../../../project-doc/design/standard/automatic-avif/probes/codec.md#implementation-check)
checks using the built plugin in an isolated workspace. Also convert an
asset referenced three times across two documents. Check the count,
reloaded references, original bytes and smaller AVIF. See the
[tool index](../../../TOOLS.md) for removal and maintenance.
