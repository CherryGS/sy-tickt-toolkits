<img src="apps/plugin/public/icon.png" width="72" alt="">

# TickT Toolkits

[中文使用说明](apps/plugin/public/README_zh_CN.md) · [English guide](apps/plugin/public/README.md) · [Download package.zip](https://github.com/CherryGS/sy-tickt-toolkits/releases/latest/download/package.zip)

Five tools for SiYuan 3.9.0 or later. Hover over the block slider to browse
headings, move marked blocks across documents, keep a tab open with Ctrl+S,
group coded tags and preview Bilibili and GitHub links.

## Install

Download `package.zip` from the latest release. In SiYuan, open the
marketplace's downloaded packages, install the local ZIP and enable
**TickT Toolkits**. Open the plugin settings to choose which tools to use.
English and Chinese follow SiYuan's interface language.

- **Block move** requires Windows desktop and a successful manual check.
  The check runs a temporary copy of the local SiYuan desktop and kernel
  in an isolated workspace. Run it again after a version change.
- **Link previews** request public metadata from supported services on hover.
  You can disable each service separately.

## Build from source

The release was built with Node.js 26 and the pnpm version pinned in `package.json`. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm check
```

| Command | Result |
| --- | --- |
| `pnpm build` | Test deployment, build, validate and install in `E:/Data/Siyuan` on Windows. |
| `pnpm build:artifacts` | Compile both entry points into `apps/plugin/dist` without installing. |
| `pnpm check` | Run script tests, lint, type checks, plugin tests, compilation and artifact validation. |
| `pnpm package` | Build and verify `apps/plugin/dist/package.zip`, including the license. |
| `pnpm package:artifacts --tag vX.Y.Z` | Package the existing build after verifying its version and contents. |
| `pnpm deploy:test "E:/Test Workspace"` | Validate and install the existing build in an explicit workspace. |
| `pnpm deploy:release` | Validate and install the existing build in `E:/Data/Siyuan`. |

Reload SiYuan after installing. The first deployment moves an unmarked
copy of this plugin into a unique directory under the workspace's
`.tickt-plugin-backups/` and prints the path. Later builds update managed
files in place and leave unrelated files alone. Deployment stops on
unexpected links or a marker belonging to another checkout. To restore
a backup, close SiYuan, move the current plugin out of `data/plugins`,
then move the saved `sy-tickt-toolkits` directory back there.

## Publish a release

Sign in with GitHub CLI (`gh auth login`) and configure Git push access.
Run `pnpm release` from a clean, up-to-date `main`. Choose patch, minor,
major, an explicit higher stable version or the current committed version
if it has no tag yet. The script checks the remote, branch, permissions,
existing tags and Latest Release. It runs `pnpm check` and packages the
candidate locally without installing it.

```sh
pnpm release --bump patch --dry-run
pnpm release --current --dry-run
pnpm release --bump minor --notes temp/release-notes.md
```

`--dry-run` previews the plan offline without modifying files. Positional
versions such as `pnpm release patch` and `pnpm release 1.2.3` also work.
Review the version, repository, commits, notes and ZIP hash before confirming.
The default notes use commit subjects since the previous Latest Release.
Press Enter at the final prompt to cancel. For unattended publication,
specify a version choice and pass `--yes` to skip that confirmation.

On confirmation, a version bump commits only the two plugin manifests.
`--current` tags the checked commit directly. Both modes create an annotated
tag, push the branch (including earlier local commits) and tag atomically,
then use `gh` to publish and verify the Latest Release and its ZIP.
The [manual marketplace check](.github/workflows/release.yml) is available
in Actions. Pushing a tag alone no longer publishes a release.

Cancellation or a failed check restores unchanged edits made by the script.
Rebuild to refresh the candidate in `dist`. If publication fails after
committing or tagging, keep the version and inspect the printed recovery
directory under Git's `plugin-releases/`. Verify the commit, tag and remote
before retrying any missing step. Replace `vX.Y.Z` and `RECOVERY` below.

```sh
git show --stat vX.Y.Z
git ls-remote origin refs/heads/main refs/tags/vX.Y.Z "refs/tags/vX.Y.Z^{}"
gh release view vX.Y.Z --repo CherryGS/sy-tickt-toolkits
```

Only retry the push for a verified local tag if the remote refs are missing.
If the tag is on GitHub and there is no release or draft yet, use the saved files.

```sh
git push --atomic --no-follow-tags origin "vX.Y.Z^{}:refs/heads/main" refs/tags/vX.Y.Z
gh release create vX.Y.Z "RECOVERY/package.zip" --repo CherryGS/sy-tickt-toolkits --verify-tag --title "vX.Y.Z · TickT Toolkits" --notes-file "RECOVERY/release-notes.md" --latest
```

## License

[MIT](LICENSE) © TickT.
Release tooling and tests adapted from sy-another-graph retain their
[MIT notice](scripts/LICENSE-sy-another-graph.txt).
