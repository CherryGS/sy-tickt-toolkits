# Implementation rules

## Commands

- From the repository root, install locked dependencies with `pnpm install --frozen-lockfile`.
- Run `pnpm check` for lint, type checking, tests, and the build. This command
  accepts an empty test suite.
- Run `pnpm build:artifacts` for just the plugin or `pnpm package` for a ZIP.
  Root `pnpm build` also installs into `E:/Data/Siyuan`.

## General rules

- Keep `rules/` limited to lasting constraints shared across features or modules.
  Keep feature behavior, component values, command catalogs, and verification or
  fix history in their owning code, configuration, or documentation.
- Consolidate overlapping rules and replace obsolete guidance. Promote a local
  fix to a rule only when it establishes a shared, enduring constraint.
- Limit entry points and module indexes to declarations, re-exports, and wiring.
  Keep each tool's behavior with the tool.

## SiYuan

- Use the host's `siyuan` module at runtime. Keep it external to the frontend bundle.
- Keep compilation, checks, packaging and publishing separate from deployment.
  Only the root build and explicit deployment commands install the plugin.
