# Merged dependency and regression evidence

These implementations are merged into rust-threads; the corresponding issue records can remain administratively open. Counts describe their original focused checkpoints, not a substitute for the current integration suite. Full review/RED receipts remain locally retained under the names below; no historical timing is relabelled as the final comparison.

| Issue | Reviewed PR/head → merge | Meaningful pre-fix regression evidence | Checks and retained review |
|---|---|---|---|
| #338 | [PR344](https://github.com/SamEdwards-1/puncher-midi-sequencer/pull/344) bd7b446→e847632 | Derived consumed-extension validation and absent dense golden both failed before repair. | 38 focused tests/types/Biome; `review-protocol-338.md`; postmerge CI38665850323. |
| #339 | [PR346](https://github.com/SamEdwards-1/puncher-midi-sequencer/pull/346) 8ec5f33→09f20cc | Nonfinite stop input violated atomic native rollback before repair. | 8native/147focused/248parity, fmt/Clippy/types/Biome/defaultWASM builds; `review-abi-339.md`; CI38666047707. |
| #340 | [PR348](https://github.com/SamEdwards-1/puncher-midi-sequencer/pull/348) 0ba3dd8→ef54246 | Four actual REDs for revision barriers and horizon overflow. | 108app/153binary/248parity/11native plus focused checks; `review-playback-340.md`; CI38672375428. |
| #341 | [PR351](https://github.com/SamEdwards-1/puncher-midi-sequencer/pull/351) 17721d4→6fc5d25 | Three actual REDs for cumulative portable-snapshot expansion. | 115live/133batch/248app/154core/248parity/11native; `review-playback-341.md`; CI38684606196. |
| #342 | [PR350](https://github.com/SamEdwards-1/puncher-midi-sequencer/pull/350) 45b9a37→8be1726 | Six actual RED fixes plus owned-snapshot regression. | 133focused/types/Biome, four current-head functional288-job cases; `review-batch-342.md`; CI38682014275. |

The full-value and hostile-input coverage includes revision/run/job identity, stale replies, command ordering, render budgets, rollback, RNG, numeric/ID edges, cancellation/restart and ownership/lifetime behavior. The cold-performance limitation of #342 remains documented. Passing regression/functional checks does not turn the128 canonical performance failures into passes or certify a zero-allocation native callback.
