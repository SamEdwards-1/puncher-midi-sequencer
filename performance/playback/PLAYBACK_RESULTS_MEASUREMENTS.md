# Live binary egress: scoped production evidence (#341)

Throughput is essentially flat and timing tails are mixed. This local exploratory capture records ownership, health and costs; it is not a #343 rollout gate. The short phase shows cold snapshot framing overhead, not a measured snapshot compression win.

## Provenance

Control `ab1cebf79a74c16c579cc6829b1959883c4bce55`; implementation `18dd124586c2b0bac8b76303559e5af3a8d83f82` (normally merged control ancestry). The initially published ae3798048a05534043427c977ad80e5f0efa8d39 adds only docs and CI coverage to that measured source. Subsequent independent-review repairs impose a cumulative expanded-snapshot budget and admit TS snapshots before round retention, reusing their encoding. These tables predate those repairs and retain their original source/timing scope; TS worker render timing now includes snapshot admission encoding. Final #343 must capture the repaired integration afresh. Four minified Vite production variants use playback TS/WASM with batch held at TypeScript. Native WASM bytes are unchanged. Identical scratch read-only ingress/reply observers and an existing output-routing wrapper run in both variants; no production benchmark hooks were added.

Captured 2026-10-15T04:04:57.633Z; Windows 10.0.26200, Intel(R) Core(TM) i7-10750H CPU @ 2.60GHz,12 logical CPUs, Node v24.21.0, Edg/155.0.4283.45. Headless Edge: fresh profile, focus emulation,1440x900 DPR1, fake MIDI, background throttling disabled, no CPU/network throttle. Visibility is checked at both ends.

Five alternating pairs x two backends x two fixtures =40 cases, plus eight short functional cases. Fixture:64 stored steps, each with one CC1 step-shaped envelope with 2 or 256 points, seed 17. After startup and 500ms warmup,256 real store assignments edit the first CC breakpoint at requested 8ms cadence, then 250ms drain. Actual elapsed time/cadence are recorded. This app/store-reaction workload does not isolate styling, animation, hardware latency or every interaction in the original report.

Both active lanes explicitly held heavy checks/browser work during the final window. Unrelated background activity remains uncontrolled. Initial 48-case diagnostic artifacts and an aborted observer retry remain separate. The retry exposed a pre-reset in-flight reply counter mismatch, reproduced red and fixed by tracking only observed buffers. None of those earlier samples enter these tables; no slow valid final samples were discarded.

Final raw SHA256 `06dcbf963ea90eb9fd726369cf0c1364a19c0107c2fdfef2629164fc7be75a4c`. Observer SHA256 `36c0d571273bdf763fc61b14376a1904b033ec2460035c06aa21b88b23cf6a44`. Raw/build/probe/analyzer artifacts are local reviewer handoff evidence, not automatically portable public benchmark results.

## Results

Cells show control / candidate, each the median of five per-case summaries. P95 is computed within each case first. Arrival ends before the client handler; fully-decoded mean includes client decode before routing. Routing wraps the same existing method in both variants.

| Backend / points | Duration ms | Batches/s | Arrival p95 ms | Fully-decoded mean ms | Routing p95 ms | Scheduler p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| typescript / 2 | 2593.9 / 2536.9 | 38.23 / 39.02 | 14.7 / 12.3 | 3.29 / 2.67 | 0.1 / 0.1 | 18.4 / 15.3 |
| typescript / 256 | 2593.2 / 2474.6 | 39.02 / 38.79 | 12.5 / 12.4 | 2.68 / 2.67 | 0.1 / 0.1 | 14.5 / 16.1 |
| wasm / 2 | 2434.7 / 2469.2 | 38.84 / 39.01 | 14.0 / 14.1 | 2.69 / 2.57 | 0.1 / 0.1 | 16.1 / 16.1 |
| wasm / 256 | 2570.3 / 2561.7 | 38.62 / 38.65 | 15.5 / 15.9 | 3.22 / 3.39 | 0.1 / 0.1 | 19.2 / 18.5 |

| Backend / points | Reply packets C / T | Events C / T | Baseline JSON-shape estimate bytes | Candidate actual binary bytes |
|---|---:|---:|---:|---:|
| typescript / 2 | 346 / 348 | 120 / 120 | 37748 | 33768 |
| typescript / 256 | 345 / 347 | 104 / 101 | 35882 | 33176 |
| wasm / 2 | 346 / 346 | 114 / 114 | 37792 | 33656 |
| wasm / 256 | 345 / 346 | 102 / 102 | 36756 | 33464 |

Object JSON-shape sizes are computed after sampling stops; native structured-clone wire bytes are unavailable. Binary byteLength is read before client ownership transfer/detachment. Different byte provenance means these columns are not a wire-reduction ratio. Replies already in flight at reset are excluded from tracked packet/arrival totals; client/routing metrics can include that boundary reply.

All 40 cases pass health, visibility and final main edit value 0 checks. Focused ingress tests check final receiver state separately. Every 32-edit interval delivers at least 10 render batches. Pending packet/render high water 1; queued-command high water 6 including startup; zero drops/resyncs. Scheduler samples span 93-116 per case. Median actual gaps span 8.0-8.2ms and full edit durations 2377.9-3751.3ms.

Candidate active decode group medians are 6.5-7.6ms total/case; median maximum chunk 0.7ms, worst observed chunk including startup 2.6ms. Ordinary playback replies never need a yield here; dense 6144-event/cancellation regressions exercise that path separately. Baseline explicit decode time is unavailable, not zero. Roughly 0.1ms clock resolution and the bounded initial shared-codec scan/cold snapshot decode prevent an absolute task-time guarantee.

The initial null-to-active envelope transition changes snapshot record length. Most cases contain just one timed round: snapshot framing is 1.027 times full binary snapshot bytes (2.7% overhead). Sparse changed-byte runs preserve continuation and a dispersed-change regression requires below 50% full-record size, but longer steady-state #343 capture must establish practical savings. Snapshot frequency is preserved; no selective warmer capture replaces this result.

Header inspection alone costs median 0.9-1.1ms total/control case and 1.8-2.3ms/candidate case. The maximum single inspection is 0.2ms. Array/map bookkeeping, clocks, routing wrapper and frame probe also perturb execution; complete overhead is not separately subtracted. Retaining baseline replies until post-sampling JSON estimation may affect GC. No browser allocation count or native deserialization duration is claimed.

Worst arrival latency is 76.5ms control versus 40.0ms candidate across the matrix; individual p95 groups regress (dense WASM15.5 to 15.9ms), and one candidate routing sample reaches 5.2ms. Shared-machine limits and these tails prevent a universal speedup or styling/animation claim.

## Copies and reproduction

See [PLAYBACK_RESULTS.md](PLAYBACK_RESULTS.md) for ownership/frame/limits and remaining copies. Native input/output copies, raw aggregation, one temporary native snapshot validation graph and main snapshot reconstruction remain. Native worker events avoid object decode/re-encode; main objects still support routing and pause retention. Full portable snapshots feed the separate round-preview worker.

Recreate by archiving the exact control SHA into an isolated installed workspace, copying/fetching SoundFont, building WASM and both playback variants with the same scratch RootStore exposure/shallow probe. Use the owned Edge/fake-MIDI fixture, warmup/edit/drain sequence and alternating order above. Capture actual pre-detachment bytes, packets versus commands, active decode versus wait, routing, roundtrip, scheduler sample counts, preview health and final edits. Keep the probe identical and report its overhead. Local scripts/tests/raw artifacts are linked in the reviewer handoff; canonical #343 adaptation/full-suite gates remain separately owned.

TypeScript remains default and playback/batch opt-ins stay independent. The required performance report/handoff informed bounded credit, stale/run rejection, portable snapshots and separation of delivery from visual costs.
