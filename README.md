<img src="apps/plugin/public/icon.png" width="72" alt="">

# TickT Toolkits

[中文使用说明](apps/plugin/public/README_zh_CN.md) · [English guide](apps/plugin/public/README.md) · [Download package.zip](https://github.com/CherryGS/sy-tickt-toolkits/releases/latest/download/package.zip)

Seven tools for SiYuan 3.9.0 or later. Hover over the block slider to browse
headings, move marked blocks across documents, route mobile quick notes,
adjust images in dark mode, compress images to AVIF, group coded tags and
preview Bilibili and GitHub links.

## Install

Download `package.zip` from the latest release. In SiYuan, open the
marketplace's downloaded packages, install the local ZIP and enable
**TickT Toolkits**. Open the plugin settings to choose which tools to use.
English and Chinese follow SiYuan's interface language.

- **Block move** requires Windows desktop and a successful manual check.
  The check runs a temporary copy of the local SiYuan desktop and kernel
  in an isolated workspace. Run it again after a version change.
- **Image conversion** can replace references across notebooks when you
  convert an existing asset. The original file remains in storage. On paste
  only the chosen version is uploaded.
- **Link previews** request public metadata from supported services on hover.
  You can disable each service separately.

## Build from source

The release was built with Node.js 26 and the pnpm version pinned in `package.json`. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm check
```

The checks lint the source, check types, run the tests and build both
entry points into `apps/plugin/dist`. To package the build in PowerShell,
run the following from the repository root with no existing `package.zip`.

```powershell
Copy-Item -LiteralPath LICENSE -Destination apps/plugin/dist/LICENSE
[IO.Compression.ZipFile]::CreateFromDirectory((Resolve-Path apps/plugin/dist).Path, (Join-Path $PWD 'package.zip'))
```

The archive should contain `plugin.json`, `index.js` and `move-check.js`
at its root. Use a separate SiYuan workspace for testing.

## Publish a release

A normal `git push` to `main` does not build a release. To publish, start
from a clean, up-to-date `main` and run `pnpm release`. Choose a patch,
minor, major or custom stable version. Confirm the push or press Enter to
cancel. Passing a version directly skips the prompt, for example
`pnpm release patch` or `pnpm release 1.2.3`.

The command updates `apps/plugin/package.json` and
`apps/plugin/public/plugin.json`, commits both and pushes `main` and
`vX.Y.Z` together to `origin`. This includes earlier unpushed commits.
If the push fails, check the remote before retrying the printed push command.
The local release commit and tag are retained.

The [release workflow](.github/workflows/release.yml) runs on matching
tag pushes, including manually pushed tags. It checks the tag against both
manifests, runs `pnpm check`, packages the build with its licenses and
validates it with the SiYuan marketplace rules. Once those checks pass,
GitHub publishes a release with generated notes and `package.zip`.
For a transient failure, retry the run in Actions. For a code fix, commit
the fix and release a higher version.

## License

[MIT](LICENSE) © TickT. The release includes separate notices for the
[AVIF encoder](apps/plugin/public/LICENSE-avif.txt) and
[@noble/hashes](apps/plugin/public/LICENSE-noble-hashes.txt).
