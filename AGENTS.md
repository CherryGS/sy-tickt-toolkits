## Routed rules

- Read `rules/implementation.md` before changing production code, tests, manifests,
  dependencies, generated layout, or source ownership.

## Git conventions

- Use emoji-prefixed conventional commits in the form `<emoji> <type>(<scope>): <subject>`.
  - ✨ feat · 🩹 fix · ♻️ refactor · 🔧 chore · 🎨 style · ⚡ perf · ✅ test · 🏗️ build · 🚦 ci · ⏪ revert · 📝 docs
- Commit when a task goal is achieved, then verify a clean `git status --short`.
- Keep `project-doc/` in its own local Git repository without remotes. Commit
  documentation changes there and never stage it from the containing repository.

## Project authority

- Read `project-doc/INTENT.md` for the confirmed purpose and scope.
- Look in `project-doc/design/` for logical design contracts and
  `project-doc/implementation/` for implementation discussions and decisions.
- Verify actual behavior against code, tests, manifests, and generated artifacts.
