# Automatic AVIF conversion on paste

Start with the [selection contract](../../../../../project-doc/design/standard/automatic-avif/summary.md).
This tool chooses files before upload. It owns no saved data and never
opens paths or changes existing assets.

- [Plugin lifecycle](../../index.ts) connects the [SiYuan adapter](../../integration/automatic-avif.ts)
  to the [public entry](index.ts). The adapter owns `before-upload-assets`,
  SiYuan's `accept` matching, one clock and worker per request, cancellation
  and teardown. Recheck the [upload coordinator](../../../../../project-doc/design/standard/automatic-avif/probes/host.md)
  when changing the supported SiYuan version.
- [Selection](selection.ts) identifies positions to consider, preserves
  originals and applies the byte threshold. [Format checks](formats.ts)
  restrict conversion to supported still containers and pixel modes.
  [Conversion](convert.ts) checks oriented dimensions and alpha by decoding
  both versions in the browser.
- Vite emits the [worker](convert.worker.ts) as a plugin asset with the
  single-threaded [encoder](codec.ts) and WebAssembly bundled inside.
  `@jsquash/avif` in the [manifest](../../../package.json) and the
  [codec notices](../../../public/LICENSE-avif.txt) are private to this tool.
  Keep the worker asset with the distribution. Changing the codec or
  profile requires repeating the visual and chroma checks.

Run `pnpm --dir apps/plugin test automatic-avif` from the repository
root for [containers](formats.test.ts), [conversion](convert.test.ts)
and [host timing](../../integration/automatic-avif.test.ts).
Run `pnpm check`, then follow the [host](../../../../../project-doc/design/standard/automatic-avif/probes/host.md#integration-check)
and [codec](../../../../../project-doc/design/standard/automatic-avif/probes/codec.md#implementation-check)
checks using the built plugin in an isolated workspace. See the
[tool index](../../../TOOLS.md) for removal and maintenance.
