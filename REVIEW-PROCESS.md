# PR reviews and epic audits

Use one review per standalone or child PR. For a multi-PR epic, also audit the
assembled branch before promotion. The audit can cover the promotion PR when
both use the same target, head and diff.

This pilot supplements [AGENTS.md](AGENTS.md). Keep setup, checks, model choices
and merge authority there. To pause the pilot, remove the single instruction
linking here from AGENTS.md. Delete this file as well to retire it.

Decide after two epics: keep the pilot if an audit found a defect the PR
reviews missed, and note what each review cost.

This file is deliberately not named `REVIEW.md`. Claude's code review reads a
root file of that name as its rules for what to flag, and would take this
process text as those rules.

## Before parallel work

The orchestrator records the integration branch, dependencies, one writer per
shared path and the handoff commit (the commit the lanes branch from) in the
epic. Route changes to shared files through their owner. Use the Model and
effort table in AGENTS.md. Size review work by the change being examined,
even for a read-only audit: an epic audit runs at the highest row among the
epic's children. Keep the orchestrator's direct diff review for small changes
covered by that table.

## Review a PR before integration

1. Read the issue and agreed changes to scope. For work without an issue,
   use the request and PR description. Record the actual target and head
   SHAs. Run `git merge-base <target> <head>` and inspect
   `git diff <merge-base> <head>`, including deletions and tests. Check
   overlapping changes on the target since the fork.
2. Match requirements to code and evidence. For feature and Rust rows of the
   table, trace callers and shared contracts; review a logic bug fix from
   the diff and the implementer's report.
   Independently exercise the riskiest boundary or failure case. Check for
   regressions, missing tests and changes outside the agreed scope. Record
   decisions on ambiguities.
3. Verify the applicable AGENTS.md checks and CI for this revision. For UI
   changes, inspect current renders against the latest UI at relevant sizes
   and explain departures from mockups. Name missing or skipped evidence.
4. Report findings first. Reviewers may fix scoped defects under the existing
   regression-test rules. A different reviewer or the orchestrator verifies
   the corrective diff before it passes. Keep new features out of the fix.

## Audit an epic before promotion

1. Use an auditor who did not implement the changes and a clean worktree at
   the integrated head. For an agent, that is a new session that starts from
   the code and the issues and treats earlier reports as claims to check. Follow Setup in AGENTS.md. Repeat the diff and overlap
   checks against the intended destination, usually `main`.
2. Reconcile the epic checklist with the code that landed. Trace each child
   through merges, squashes or nested branches. Inspect direct commits,
   conflict resolutions, superseded work and unrelated changes. Record
   deferred scope. A partial audit cannot clear an unfinished epic.
3. Run focused checks for workflows crossing ownership boundaries. Include
   failure recovery and regressions in existing behavior. Look for conflicting
   assumptions and duplicated logic. Check persistence, playback, performance,
   accessibility, localization and web/plug-in parity where affected.
4. Keep the audit read-only. Assign each blocker to one owner for a reviewed
   fix PR into the epic. Verify the fix and affected workflows on the new
   integrated head. Record remaining risk and coverage gaps.

## Decide and recheck

Use one verdict for the recorded revision. Separate optional suggestions.

- **CHANGES REQUESTED** — A defect, unmet requirement or material test gap
  needs a change. Give each blocker an owner and a condition for passing.
- **BLOCKED** — Required evidence or the revision is unavailable, or a check
  is inconclusive. Say what would allow verification to resume.
- **PASS** — Required review evidence is present and no blockers remain.

Refresh the verdict after a new head. If the target moves, inspect new overlap
and the merge result. Recheck affected paths and workflows, widening to the
whole audit if scope or shared contracts change. Say which evidence still holds.

A verdict never authorizes a merge. The orchestrator verifies the actual
candidate, required CI and full-suite checkpoint under AGENTS.md. The full
suite runs on the SHA the audit passed; a later commit needs the verdict
refreshed and the suite rerun. CI's
`pnpm --dir app test:ci` covers a subset of the app tests.

## Report templates

Post a PR review as a comment on the PR and an epic audit as a comment on the
epic issue. Use commit links or unambiguous SHAs. Link evidence and keep
summaries short.
For a rehearsal, label the report as a trial and keep it local.

### PR review

```md
PR #… · issue or request … · reviewer … · model/effort and tools …
Target … @ … · merge base … · head …
Findings — [blocking/optional] file and line, expected vs actual, impact,
reproduction, owner and passing condition. Or “None found.”
Evidence — requirement → check/result, independent case, CI, gaps and risks.
Verdict — … · next action or rechecked revision …
```

### Epic audit

```md
Epic #… · auditor … · model/effort and tools …
Destination … @ … · merge base … · integrated branch … @ …
Findings — workflow, reproduction, impact, paths, owner and fix or “None found.”
Coverage — issue → PR → integrated commit → review and acceptance evidence.
Scope — direct changes, merge resolutions, superseded and deferred work.
Evidence — cross-feature scenarios, regression checks, CI, gaps and risks.
Verdict — … · fix PRs and rechecked revision …
Orchestrator handoff — candidate SHA, full-suite status and authorization.
```
