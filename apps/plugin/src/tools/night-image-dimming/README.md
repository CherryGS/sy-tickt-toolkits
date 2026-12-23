# Night image filters

Read the [behavior contract](../../../../../project-doc/design/webui/night-image-dimming/summary.md)
for the **降低亮度** and **恢复反色** actions, default inversion, and recovery
after an uncertain save.

- The [workspace switch](../../integration/tool-switches.ts) connects the [SiYuan adapter](../../integration/night-image-dimming.ts)
  to the [public entry](index.ts). The adapter owns `open-menu-image`, DOM
  observation, storage calls, timeouts, notifications and teardown. The
  lifecycle override keeps another window's writes from restarting the plugin.
- [Display](display.ts) scopes screen filters to live note images, rendered
  previews and the enlarged gallery. It reads the document's effective
  theme. Images and note markup stay unchanged.
- [Preferences](preferences.ts) owns this window's display choices, pending
  writes and retries. [Address matching](address.ts) uses `@noble/hashes`
  ([license](../../../public/LICENSE-noble-hashes.txt)) to identify workspace
  exceptions. Preserve the [marker format](../../../../../project-doc/implementation/adr/night-image-markers.md)
  and existing plugin data when removing or changing the tool.

Run `pnpm --dir apps/plugin test night-image-dimming` from the repository
root for [address](address.test.ts), [concurrency](preferences.test.ts) and
[host interaction](../../integration/night-image-dimming.test.ts) tests.
Use `pnpm check` for the full plugin, then follow the
[real-app checks](../../../../../project-doc/design/webui/night-image-dimming/probes/display.md#implementation-check)
in an isolated workspace. See also the [tool index](../../../TOOLS.md).
