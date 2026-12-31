## Routed rules

- Use `designing-project` for project intent, requirements, feasibility and
  design decisions, including architecture and technical choices. Start when
  a feature or behavior change is proposed, even in a small coding request.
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
- Find the owning cluster in `project-doc/design/<category>/CLUSTERS.md`.
  Read its converged `summary.md` and sources for the contract. Keep technical
  decisions and their rationale in the owner's `working.md` or linked `topics/`,
  and experimental evidence in `probes/`.
- Verify actual behavior against code, tests, manifests, and generated artifacts.
