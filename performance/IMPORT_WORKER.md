# MIDI import worker (#263)

The picker and file read remain on the page. A fresh module worker receives the
file buffer by transfer once, parses/prepares it, and owns that preparation
until cancel, completion, replacement, unmount, or root-store disposal. There
is no synchronous production fallback if worker startup fails.

The page caches copies of four preview columns (start/end/key/source) transferred
once. MIDI notes, velocities, CC events, and preparation lookup tables stay in
the worker. Each plan transfers its fate buffer and clones counts, scale guesses,
and chunk start/end metadata; chunk notes are omitted. Final apply clones the
current patch into the worker and returns the completed patch. These clones,
preview rendering, and immutable history still require page work.

Planning allows one active request and one latest queued request. Superseded
callers settle without publishing stale results. Dialog effects also check
their current options/patch before accepting a reply. Closing terminates the
worker and rejects pending work. A new session has its own worker and request
namespace. Apply captures a monotonically increasing patch revision after
stopping recording. An intervening edit, including an edit undone back to the
same patch identity, prevents the returned patch being committed. Accepted
imports use the existing single history push.

## Reproduce and interpret

Use the current pnpm lockfile and the [baseline procedure](BASELINE.md). Run
`pnpm --dir app dev --host 0.0.0.0`, open `/performance.html` in a foreground tab,
then call `await performanceBaseline.runImportWorker()` in the browser console.
It appends seven alternating main/worker pairs to the report. Save the JSON.
Avoid concurrent checks/builds. Each worker is a fresh session; initialization,
preview transfer, response delivery and structured clone remain in its timings.

The fixture is baseline-v1's 786,690-byte MIDI: 65,536 notes plus 65,536 CC74
events. Each pair parses/prepares, plans, replans 20 ranges and 20 option sets,
then transforms a complete patch. Both modes also compute pitch weights and
scale guesses on every plan, matching the migrated dialog. Original baseline
`midi.*Plan` spans excluded scale analysis, so these totals are **not** a direct
speed ratio against the original committed JSON. This matched main-thread arm
provides the comparison under the current dependencies.

[Raw exploratory capture](import-worker-v1-windows-chromium.json) records the
same Windows host as baseline-v1, headless Chromium 151, eight logical processors,
Node 24.21.0, pnpm 12.11.2 and Vite 8.3.3 development. A Biome check overlapped
part of this capture; no tests or builds overlapped. Treat results as exploratory,
not a release performance gate. Seven pairs are insufficient for tail-percentile
claims. The table rounds medians of pairs 1–6 (first pair excluded); each worker
still starts fresh, so these are not warmed-worker measurements.

| Metric | Matched main thread | Worker |
| --- | ---: | ---: |
| Complete workload | 495 ms | 1,935 ms |
| Maximum 4 ms timer-probe gap per pair | 496 ms | 69 ms |
| Largest synchronous call/dispatch per pair | 181 ms | 0.35 ms |
| Initial planning incl. scale analysis | 9 ms | 62 ms round trip |
| 20 range replans | 96 ms | 232 ms round trip |
| 20 option replans | 181 ms | 894 ms round trip |
| Final transformation | 5 ms | 11 ms round trip |

Worker open/startup/preview transfer has a 650 ms median; main parse and prepare
are separate 66 ms and 136 ms medians. This migration improves observed page
responsiveness while making this sequential throughput workload slower. It
does not establish a compute speedup. Timer gaps include reply delivery, clone,
GC and host contention; they are not pure worker CPU durations. The fixture
generation, file I/O, picker, canvas, React rendering, physical MIDI/audio
latency, allocation traces and peak memory are outside this measurement.
Rapid edit coalescing is tested separately rather than presented as 20 completed
plans in this sequential throughput comparison. Release-build profiling and
further payload/startup optimization remain measurable follow-up work.

The real app smoke check used this same large file through an injected local
picker callback, the real worker, settled canvas counts, a notes-per-step change,
and final Import. Focused integration tests cover sources/filter/range/CCs,
settings, cancel/reopen and one-step undo. The worker/revision tests were each
observed failing with deliberate local regression mutations (transfer removed,
obsolete result published, cancellation type lost, malformed-open state retained,
revision check removed), then passing after restoration. No mutation is committed.
