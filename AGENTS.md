# AGENTS.md

## Ending a task

When a task changes anything visible in the app, finish by running it in the
preview (the `midiseq-app` configuration in `.Codex/launch.json`) and give the
preview URL (e.g. `http://localhost:<port>`) at the end of the summary, so the
change can be checked straight away. Skip it for changes the app can't show,
such as tests, tooling or docs.

## Agent lanes

Rules for any agent (Claude, Codex, ...) implementing or reviewing a task in this repo.

### Setup

- Work in your own git worktree, on a branch cut from the base you were given
  (usually `pattern-presets` for presets work, else `main`). Never name a branch `claude/...`.
- Run `pnpm install` in the worktree first. Without it, `@midiseq/core` resolves to the
  main checkout's copy and you test the wrong code.
- Never work or commit in the main checkout; it is for pulling and merging only.

### Spec

- The GitHub issue text is the spec. Mockups are loose visual references: report
  differences, don't "fix" the app towards them.
- Reviewers decide ambiguities the issue leaves open. Reviewers review and fix defects;
  they don't build new features (new requirements become a follow-up task).

### Model and effort

Choose available models and effort to match the change rather than using high
effort for every agent. For Codex subagents:

| Change | Implementation | Review |
| --- | --- | --- |
| Feature or worker migration | Sol 6.1, medium effort | Sol 6.1, high effort |
| Any Rust work, including ports, kernels, parity, and integration | Sol 6.1, high effort | Sol 6.1, high effort |
| Bug fix with logic changes | Sol 6.1, medium effort | Sol 6.1, medium effort |
| Small UI/CSS change or mechanical rename | Luna, low effort | Quick low-effort review |

Keep an already-running agent through its current task rather than restarting
completed work just to change effort. Apply the selected setting on the next spawn.

### Checks (run these, nothing more)

- `pnpm typecheck`
- `pnpm check` (Biome). Read its exit code; never pipe it through `tail`.
- Only the Vitest files relevant to the change. The site content test runs from `site/`.
- Never run `test:all`; the orchestrator runs it.
- `next-env.d.ts` is generated: never format or commit it.
- Every new test must be seen failing without the fix, and named for the bug it prevents.

### Visual checks

- Use your own dev server on a free port, or headless Edge.
- Never act in another session's browser tab or stop another session's server.

### Finish

- Commit, push, open a PR into the base you were given. Don't merge.
- Final report, short: PR link, verdict (reviewers), up to five bullet changes, open items.

The orchestrator handles authorized merges and scheduled full-suite checks. For the
worker/Rust migration in #261, run `pnpm test:all` after the fourth issue (#265) is
merged, and fix regressions before continuing to #266.
