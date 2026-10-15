# Binary batch previews and exports (#342)

Scoped production evidence; **not final #343 gates or rollout approval**. Control: reviewed integration `ef5424663181a4d7a164abea0039fc42f6e16bda`. Candidate runtime: `37ffbe0` (full pins/hash in evidence.json). Identical native23 artifact/core sources and recent main. This compares the existing binary ABI with resident binary batch jobs, not the historical JSON ABI. Original performance-review.md and performance-review-handoff.md informed the fixture and interpretation; their timings are not compared here.

## Measured results

Milliseconds, control -> candidate; median of five independent owner medians, eight warm jobs each after one cold and three warmups. Backend and version order alternate. The 40 cases contain 2,880 real application jobs and 1,440 separate phase-worker jobs. Paired ratios and full timing/byte fields are in evidence.json.

| Backend / points per step | Warm step preview | Warm audition | Warm full MIDI | Warm round |
| --- | ---: | ---: | ---: | ---: |
| TypeScript / 2 | 1.10 -> 1.05 | 0.60 -> 0.50 | 23.75 -> 3.15 | 0.40 -> 0.65 |
| WASM / 2 | 4.85 -> 2.40 | 2.70 -> 0.95 | 54.90 -> 8.75 | 0.70 -> 0.95 |
| TypeScript / 256 | 10.50 -> 0.95 | 10.30 -> 0.50 | 41.70 -> 3.05 | 0.40 -> 0.65 |
| WASM / 256 | 26.45 -> 2.55 | 32.30 -> 0.95 | 108.25 -> 8.40 | 0.80 -> 1.15 |

**Cold dense admission regresses materially.** First preview: TypeScript 25.8 -> 87.3ms total, 3.1 -> 36.6ms synchronous request; WASM 79.6 -> 136.6ms total, 3.5 -> 35.2ms synchronous request. First full MIDI: TS 49.4 -> 79.8ms, WASM 116.9 -> 144.4ms total. The generic saved-patch codec traverses all 16,384 points on the main thread before posting. Deltas/reuse avoid that cost later. No duplicate codec/core fast path was added. A reviewer must assess this cold cost before acceptance/default rollout. Already-resident round preview gains about 0.25-0.35ms overhead. Warm gains do not clear those regressions.

Warm candidate requests transfer 128 bytes (preview), 136 (audition), 168 (scalar edit), 4,264 (256-point envelope replacement), 1,952 (round continuation) or 232 (full MIDI with cached patch). All packet inputs detach. Object transport's actual serialized bytes are unknown (`objectWireBytes: null`), not estimated by JSON. Message counts/binary byteLength are measured directly. Final MIDI/audio buffers retain their original transfers.

Dense warm native step-preview input: 461,896 -> 1,928 bytes, six -> five calls, total 16.10 -> 0.75ms; encode 4.60 -> 0.10ms, invoke 10.50 -> 0.10ms, candidate formatter decode 0.25ms. Invoke includes native protocol decoding/encoding and engine work: **not pure compute speedup**. Small copy times round to zero and are not free. Warm unchanged jobs build zero TS reset snapshots. Two-pass audio event generation: dense 48.50 -> 16.25ms, sparse 14.90 -> 14.60ms; no universal audio speedup claim.

## Fixture, lifetime and phases

64 stored steps, four notes each, four enabled voices (one seeded random), 32nd-triplet pace, gate 0.5, tempo 400, one CC74 envelope per step with 2/256 deterministic points. Step API seed 1; MIDI/round/audio seed 17. Scalar/point edits replace immutable branches. Preview changes step to avoid UI cache hits; round repeats an identical portable continuation. Each task creates a fresh client owner. Control MIDI creates a new worker every export; candidate reuses it. Cold owners have equal lifetime; later MIDI differences include worker lifecycle changes, not engine compute alone.

Separate phase workers call real preview/step-MIDI formatters and collect the full audio event timeline twice with exact seeded parity. Phase timings exclude WASM fetch/instantiate; cold application jobs include them. ABI instrumentation records encode/allocation/copy-in/invoke/copy-out/decode/free, bytes/calls and extra candidate formatter decode. Main requestSyncMs includes client admission/encoding; postMs measures actual post; replyHandlerMs includes consumer decoding/admission, not isolated decode. Tagged lossless fingerprints run after timing (-0 and typed arrays preserved).

Functional smoke also rendered tiny real normalized stereo 44.1kHz/16-bit WAVs with the existing synth/SoundFont/encoder to an in-memory writer, twice per variant/backend: all eight were 13,276 bytes, identical hashes; original SoundFont inputs detached. These single smoke timings are not performance estimates. Paired capture covers full-song MIDI and full audio events, not dense sample rendering or MP3 throughput. Native save dialogs/download waits are excluded.

## Reproduce

Use a clean committed candidate checkout with its own pnpm install, SoundFont and release WASM. Control/candidate core sources must match. Node with import.meta.dirname, pnpm, git/tar and Chromium CDP are required. Windows Edge is default; BATCH_BENCH_BROWSER can select another Chromium executable. Scratch outputs must stay outside the repository.

```powershell
$env:BATCH_BENCH_OUT = 'C:/scratch/batch-342-repro'
node app/src/services/batchBench/prepare.mjs (Get-Location).Path ef5424663181a4d7a164abea0039fc42f6e16bda
node app/src/services/batchBench/build.mjs
# Fresh peer quiet ACKs, stopped watchers, announced bounded window:
node app/src/services/batchBench/capture.mjs --smoke
node app/src/services/batchBench/analyze.mjs "$env:BATCH_BENCH_OUT/smoke-<timestamp>.json"
# Validate smoke; obtain another explicit quiet window:
node app/src/services/batchBench/capture.mjs --pairs 5
node app/src/services/batchBench/analyze.mjs "$env:BATCH_BENCH_OUT/paired-<timestamp>.json" "$env:BATCH_BENCH_OUT/summary.json"
```

Builder imports normal Vite config, adds hooks in memory, creates four production variants: live TS/default, batch TS/default or WASM opt-in. No production source rewrite. Hooks verify production/current document/startup preview readiness; analyzer rejects matrix/lifetime/parity/health/backend/ownership failures. Fresh isolated headless Edge155 profile, synthetic MIDI output, 1440x900 DPR1 static visible UI, external network blocked. Probe bundles are larger than normal production; no load/bundle-speed claim. Curated scripts add output/browser arguments and formatting to original scratch instrumentation; timing regions and fixtures are unchanged. Browser profiles/outputs stay outside repo.

## Lifecycle and API handoff

- BatchPatchSender executes after admission, consumes canonical diffPatch/deltaCommands, commits identity only when dispatched. Receiver validates before core applyBinaryPatchCommand. Cold missing patch, stale base/replay fail without selecting old state; unsafe/derived-rhythm changes fall back to full patch. No duplicate shared algorithm.
- ResidentBatchEngines.factory has at most two native handles per worker. Lease disposal retains compiled state; next job restores full caller continuation or immutable reset snapshot keyed by patch/seed, plus actions/selection/accent. Owner disposal frees handles. Raw WasmRuntime.batchBuffer yields owned bytes. No live engine sharing or dependence on unreviewed #341 API.
- Preview retains admission/coalescing/stale guards. Replies credit at most256 metadata records plus one status record/chunk; reader caps total records/bytes. Cancel/dispose interrupts synchronous compute by terminating worker; chunks do not imply cooperative native cancellation. MIDI/audio idle owners expire after30s; audio max2 concurrent owners/max4 unwritten pieces and waits writer drain. Malformed async packets reach Worker.onerror. StepWork restarts on later demand with backoff.

Focused regressions cover RNG/actions/continuation reset, sparse/dense/derived rhythms, full MIDI layouts/bytes, normalized timeline passes, immutable scalar/points, stale job/base/restart, cancellation, bounded credits/ordered writes, audio idle eviction and early iterator cleanup. TypeScript remains default; WASM batch/live flags independent. SoundFont, synthesis kernels and encoders are unchanged.

## Limits and retained evidence

Five owners support descriptive medians only, no p99/confidence claims. Repeated warm samples are correlated. Fresh peer quiet ACKs and stopped owned watchers reduce contention; unrelated chats/processes were not observable. WASM capacity was 1,441,792 or 8,126,464 bytes; capacity is not heap/RSS/leak evidence. Limits have focused tests, not long memory/device soaks. No physical device validation claimed.

Smooth frames can coexist with severe audio scheduling stalls. Static batch captures do not measure continuous edits/live scheduler progress, native input/field INP, #334 styling or #333 expansion. Full #343 remains: corrected schema2 same-environment baseline/candidate matrix at final integrated runtime, longer sustained edit/queue/scheduler support, restart/error coverage and explicit measured gates. Never compare schema2 candidate silently with legacy schema1 gates.

Review repairs after the captured runtime remove outgoing full-packet validation scans used only for identity, preserve pending mutable controls in resident snapshots, validate result domains before exposing any metadata, evict idle failed audio workers and reconcile owned MIDI/audio export snapshots at admission. Export reconciliation reads caller values once per admission and shares only with a prior owned snapshot; preview/round model patches remain immutable. This preserves same-reference mutable export inputs without making their later edits invisible to a resident worker. These repairs change measured paths: the tables above remain historical pre-repair observations, not repaired-head timing. Final #343 must capture the integrated repaired runtime afresh. The separate bounded review attribution/smoke is linked in the task review record.

Raw local artifacts: task scratch batch-342/paired-1792034913640.json and smoke-1792034741388.json. Paired SHA256, exact source pins, environment, per-metric aggregate and paired ratios are in evidence.json; full per-owner summaries remain beside raw data. Failed setup artifacts are outside curated evidence. Capture runtime predates documentation/tooling commits; recapture if runtime changes.
