# Cold binary writer partial mitigation (#343)

Control runtime:8be1726e4ff4a124b62c49d3e39b1af1a604aacd; candidate runtime:8537ece1b985b6d60807bccc65fe741273db47e1. The control overrides the main-thread encoder only; both variants retain identical candidate worker bundles and the same native artifact. This isolates main admission and does not compare full old/new worker runtimes. Only binary/values.ts changes production behavior: already ordered object keys avoid sorting, numeric tag+canonical float reserve capacity together, and prototype is read once. No schema/parser/domain/ABI/default-backend/export ownership changes.

## Diagnosis and result

Initial same-parent original versus phase-instrumented production builds identified recursive value writing and PatchSchema allocation/canonical checking as comparable costs. Dense traced encode median 12.9ms comprises writeValue 6.0ms/checkCold6.2ms/finalcopy0.1ms; uninstrumented encode 10.9ms demonstrates trace/measurement overhead, so do not add or subtract these as exact attribution. A separate 60-encode CPU profile recorded roughly 275ms in recursive writing and 219ms in schema checking out of 504ms prepare work. Full buffer copying was not dominant. All 20 diagnostic pages had matching bytes/job hashes and clean health. Initialraw andprofile remain task scratchcold-encoder-343 (paired-1792039359856.json/baseline.cpuprofile).

Then five matched independent pages per variant/fixture alternated original/candidate order. Each page measures 3 fresh preview owners and 3 fresh MIDI owners; additive phases have 2 warmups + 5 samples with a fresh sender/full patch per encode. Values below are median of five page medians, milliseconds. Ratios are medians of five paired ratios, **not** ratios of displayed medians. Sequential samples inside a page are correlated; no tails/confidence/gate claims.

| Fixture | Metric | Before | After | Median paired ratio |
| --- | --- | ---: | ---: | ---: |
| 64x2 points | Encode |0.90|0.90|1.000|
| 64x2 points | Preview synchronous request |1.80|1.70|0.900|
| 64x2 points | MIDI synchronous request |1.90|1.70|0.889|
| 64x256 points | Encode |11.60|8.70|0.869|
| 64x256 points | Preview synchronous request |20.50|15.90|0.729|
| 64x256 points | MIDI synchronous request |19.80|16.10|0.864|

This is a useful **partial** reduction of roughly 3-5ms in the displayed dense medians. Pair noise is material: two dense encode pairs regress; snapshot/object-post control timings also vary. The candidate remains much slower synchronously than the same-run object post (~4-5ms). Cold admission **does not clear final#343 performance acceptance/default rollout**. Strict PatchSchema clone/comparison and exact mutable-export ownership snapshots remain costs; they were preserved. The unchanged export snapshot cold/warm phase varies 3.5->3.8/4.0->5.2ms in these pages, not a snapshot optimization claim.

## Contract and checks

Two deterministic algorithm tests were observed failing against the old writer:512 numeric atoms required 1026 capacity checks versus <=514;16,385 ordered leaves triggered 16,385 sorts versus 0. They also check independently assembled exact numeric bytes (canonical NaN, infinities, -0) and accessor read order/undefined preservation. Full protocol/golden/limits tests remain unchanged and pass. Complete bounded writing and schema checks still precede output; no cached input trust, mutable snapshot precondition or cold object fallback.

248 Rust-backed parity tests, 55 codec/ABI tests, 133 focused batch tests, typecheck and Biome pass (three unrelated existing warnings). Nativeartifact SHA256d1bf17a7b02770f589cd3aae9a92c5f87295f4217dc32ce4633f74792f4cd0db. Golden fixtures/dictionary/wireversion untouched. No rootfullsuite or broadfinalcapture.

## Reproduction

From a clean committed candidate checkout with pnpm install, SoundFont and matching release WASM, set an external scratch directory. Build uses the normal appVite config and adds scratch hooks in memory. The main build pipeline replaces only values.ts from the exact baseline git object; script rejects unrelated TS/TSX runtime differences. Vite compiles workers separately, so worker bundles remain identical candidate artifacts in both variants. The synchronous encoder/admission comparison is the target; recorded total times are inclusive diagnostic data with candidate workers held constant, not full-runtime baseline/candidate results. No production sources are rewritten. Node 24/pnpm/git and Edge/Chromium CDP required. COLD_BENCH_BROWSER optionally overrides the standard WindowsEdge executable. Stop owned watchers, obtain fresh explicit peer quietACKs and announce/release a bounded window before timing.

```powershell
$env:COLD_BENCH_OUT='C:/scratch/cold-writer-343'
node packages/core/bench/encoderBench/build.mjs 8be1726e4ff4a124b62c49d3e39b1af1a604aacd
node packages/core/bench/encoderBench/capture.mjs --pairs 5
node packages/core/bench/encoderBench/analyze.mjs "$env:COLD_BENCH_OUT/paired-<timestamp>.json" "$env:COLD_BENCH_OUT/summary.json"
# Audit committed evidence:
node packages/core/bench/encoderBench/analyze.mjs packages/core/bench/encoderBench/results.json
```

Five-page comparisons use the same minified production app apart from the main writer override, static foreground headless Edge 155 at 1440x900 DPR 1, fakeMIDI and no CPU/network throttle. Both pages use TS batch/default because this main encoder is shared; Rust parity verifies native compatibility, not a WASM latency claim. Fixture 64 steps/fournotes/fourenabledvoices(one seededrandom),triplet 32nd pace,gate.5,tempo 400,CC74 envelopes 2/256 points comes from existing batchBench/probe.mjs. Stepseed 1/MIDIseed17. Actualjob hashes use tagged canonical values; packet hashes compare full bytes. Fingerprinting is after timing. The object-post phase measures a scratch echo worker's synchronous structured clone, not the historical live transport or native input latency. CPUprofile is separately collected after all timed samples in the final dense candidate page; not mixed into reported timings.

results.json preserves every paired sample/environment/source/hash, with the machine-local source.lane removed and an explicit main-only comparison qualification added; the original raw SHA256 is recorded. The original source.controlMethod text predates this qualification; the qualification is authoritative. Fresh build/capture metadata labels the main-only comparison directly, and the analyzer preserves this qualification (missing legacy metadata remains null). summary.json retains each page median and paired ratio. Originalruntime capture predates docs/reproduction formatting commits. Curated scripts retain timing/fixture semantics; later runs get freshhead/environment pins. Initial and afterCPUprofiles stay scratch, not claimed as statistical data. Fresh peer quietACKs were observed, owned watchers stopped; unrelated chats/processes unobservable. Visible UI/static jobs do not prove live scheduler progress, continuous 8ms edits, device latency or sustained memory boundedness. Original performance-review.md and handoff remain applied; historical tables are not same-run controls. #333/#334 remain separate. Final #343 schema2 integrated comparisons, mitigations/justified outcomes and orchestratorfullsuite remain open.
