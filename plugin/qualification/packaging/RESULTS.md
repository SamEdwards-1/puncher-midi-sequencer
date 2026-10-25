# Clean-machine package results (#432)

Steps are in [CHECKLIST.md](CHECKLIST.md). A row passes only on evidence
from the user's pass; replace "awaiting user pass" with the result and a
short note.

## Versions

| Item | Value |
| --- | --- |
| Package file and SHA-256 | awaiting user pass |
| Windows edition and build | awaiting user pass |
| WebView2 Runtime version (or "none") | awaiting user pass |
| Live build (Help > About Live) | awaiting user pass |

## Results

| # | Check | Step | Result |
| --- | --- | --- | --- |
| P1 | Per-machine install; Live rescan lists it; editor shows offline | 1 | awaiting user pass |
| P2 | Upgrade keeps the saved set's pattern; `.previous` kept | 2 | awaiting user pass |
| P3 | Rollback restores the previous version; set still loads | 3 | awaiting user pass |
| P4 | Uninstall removes only the bundle; set and `%LOCALAPPDATA%\Puncher` kept | 4 | awaiting user pass |
| P5 | Per-user install found through Live's VST3 custom folder | 5 | awaiting user pass |
| P6 | WebView2 missing: install warns, plug-in plays, editor empty, no crash | 6 | awaiting user pass |
| P7 | Minimum Windows (1909, build 18363) install and load | 7 | awaiting user pass |

## Agent-run (CI and the lane), for reference

| Check | Where | Result |
| --- | --- | --- |
| Install, upgrade, rollback, uninstall into a temp folder; a user file beside it untouched | `vst3-windows.yml`, "Install script" step | pass in CI (see the PR) |
| Refuses a non-Puncher folder of the same name; refuses a DLL that fails its checksum; refuses per-machine without elevation | lane run, #432 PR | pass |
