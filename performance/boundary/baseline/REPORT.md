# Object/JSON production baseline (partial #343)

Production revision: `eaad16ea0d7692043e51f1d3ac50333726b89093`. Captured October 14, 2026 on Windows 11 (10.0.26200), Intel i7-10750H, 12 logical CPUs, 32 GiB RAM, Node 24.21.0, headless Edge 155.0.4283.45. The harness changes no production runtime/defaults. TypeScript remains the default; both WASM opt-ins remain independent. This baseline PR does not complete or close #343.

The raw [engine phase](engine-phase.json), [live phase](live-phase.json), [full-app stress](app-stress.json), [combined results](results.json), [derived summary](summary.json), and [frozen gates](gates.json) are committed. [Reproduction and measurement definitions](../README.md) explain fixtures, timing boundaries, visibility, extraction provenance and exclusions. No candidate binary implementation was evaluated when these gates were frozen.

## Engine/API work

All values are milliseconds, median of five independent workers' medians. Each worker did three warmups and eight measured jobs; backend order alternated. The resident render covers 128 fixed bounded windows, excluding construction. Preview is the actual cold-per-job API and includes its engine construction. Original canonical event/render/snapshot representations matched across both engines and every repetition; diagnostic canonical output also matched. Values below 0.1ms are timer-resolution limited. The original capture's JSON canonicalizer did not distinguish negative zero, explicit undefined fields or typed arrays from matching plain objects; the reviewer tightened future checks without rewriting timing evidence. Numeric/type edge parity remains open, so the stronger comparator is not retroactive proof for these edge cases.

| Fixture | TS resident render | WASM resident render | TS construction | WASM construction | TS preview | WASM preview |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sparse, 2,048 points | 5.45 | 14.15 | <0.1 | 2.70 | 0.30 | 3.20 |
| Dense, 65,536 points | 5.65 | 14.35 | <0.1 | 49.40 | 0.25 | 51.25 |
| Long step, 65,536 points | 4.15 | 12.05 | <0.1 | 51.15 | 14.25 | 84.95 |
| Overlap, 2,048 points | 4.85 | 16.45 | <0.1 | 2.90 | 0.20 | 3.15 |

MIDI step export and the production audio-event timeline were also measured with full output parity; their complete values are in the summary/raw files. The audio-event case does not measure synth/codec throughput or physical audio latency. Current round-preview workers retain a WASM engine; the equal-lifetime engine harness and real live worker path are intentionally reported separately.

## Eight patch calls before rendering

These are per-call averages within each job, summarized across workers; TS scalar calls were below timer resolution. Engine render after the edits is measured separately, so deferred TypeScript indexing work is not a pure zero-cost update claim.

| Fixture | WASM scalar/edit | WASM unchanged/edit | WASM drag/edit | Actual JSON ABI patch bytes/edit |
| --- | ---: | ---: | ---: | ---: |
| Sparse | 2.69 | 2.52 | 2.49 | 107,445 |
| Dense | 55.16 | 52.06 | 50.51 | 2,663,060 |
| Long | 54.69 | 52.89 | 49.88 | 2,533,266 |
| Overlap | 2.23 | 2.34 | 2.36 | 106,862 |

A scalar edit still encodes/copies the full patch into the current JSON WASM ABI. Separate instrumented diagnostics record JSON/UTF-8 encode/decode, allocation, input copy, actual input/output bytes and invocation. Invocation includes Rust serde plus engine work; it is not pure compute. Native worker object wire bytes are not exposed: JSON shape-size surrogates are labeled separately from actual ABI bytes. The historical roughly 116ms dense update is not a controlled before/after comparison with these different fixtures/browser/protocol.

## Actual playback worker path

Five independent runs per backend/scenario; eight fixed 250ms ticks and a 250ms drain. Worker/API and request/reply values are per-run averages summarized across runs; scheduler p95 is each run's descriptive statistic, then summarized. Request/reply includes execution, queueing, cloning and delivery.

| Scenario | TS worker/API per batch | WASM worker/API per batch | TS request/reply | WASM request/reply | TS scheduler p95 | WASM scheduler p95 | TS/WASM median stalls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal | 0.29 | 0.67 | 0.69 | 1.05 | 1.4 | 2.2 | 0 / 0 |
| Dense | 0.28 | 0.57 | 0.63 | 0.86 | 1.2 | 1.7 | 0 / 0 |
| Scalar edits | 0.33 | 0.75 | 3.01 | 10.49 | 22.7 | 80.3 | 0 / 3 |
| Drag edits | 0.33 | 0.80 | 2.65 | 9.94 | 20.2 | 77.7 | 0 / 3 |
| Controlled UI contention | 0.38 | 1.04 | 0.85 | 1.64 | 2.8 | 5.1 | 8 / 8 |

These are actual SequencerPlayer/worker/router runs with a timestamp MIDI sink. Late/stall/recovery and observed message/post/dispatch metrics are retained. Re-anchoring can change output counts; this does not establish glitch-free device playback.

## Continuous edits in the full React app

The additional fixture uses one stepped CC envelope on each of 64 stored steps: 2 versus 256 points. Five fresh page/worker pairs per fixture alternate backend order. Every run requests exactly 256 edits at an 8ms interval (2,048ms nominal), with actual elapsed/cadence recorded. The table's post p95 describes 256 dependent sends within each run, summarized across independent runs. Active-stream scheduler metrics are frozen before editing ends; a separate 250ms drain snapshot is retained.

| Points/step | Backend | Actual active duration | Post p50/p95 | Total synchronous post time | Scheduler ticks (range) | Scheduler p95 | Median stalls | Median maximum scheduler gap |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | TS | 3,384.9 | 0.2 / 0.4 | 67.2 | 99–139 | 36.2 | 2 | 152.4 |
| 2 | WASM | 3,345.0 | 0.3 / 0.5 | 75.5 | 102–136 | 33.2 | 3 | 149.0 |
| 256 | TS | 4,013.1 | 4.4 / 5.9 | 1,130.4 | 45–113 | 216.5 | 9 | 325.8 |
| 256 | WASM | 5,690.0 | 4.8 / 6.4 | 1,236.2 | 9–11 | N/A | 6 | 1,178.8 |

Actual median edit intervals were 8.1/8.2ms for sparse TS/WASM, 8.3/14.6ms for dense TS/WASM. Long gaps account for active durations exceeding the nominal stream. Dense WASM had only 9–11 scheduler samples/run, so no scheduler p95 is reported. Its median accepted-batch rate was 1.73/s versus TS 17.30/s, with revision-distance high-water proxies of 133 versus 56. Those proxies are not exact queue size; pending-render occupancy was observed separately. Replies older than the latest posted patch can still be valid for their pending request; production dropped counters are distinct.

The dense WASM runs had a descriptive median frame p95 of about 40.3ms while their maximum scheduler gaps were around 1.18s. Smooth-looking frames therefore do not prove audio scheduling health. Headless frame sample counts vary (some other groups have fewer than 20 frame samples); all counts/raw gaps are retained and unsupported tails are omitted. Synthetic updates are not native pointer latency or field INP, and this environment is not assumed to run at 60Hz.

Whole-job CDP style/script measurements include setup, warmup and drain: dense TS median style/script time was 1.87/2.11s; WASM 2.31/3.59s. Native styling remains material. These measurements neither reproduce the original report's roughly 30-second stress duration nor attribute styling/expansion improvements to binary transport. Longer sustained same-environment before/after, queue/memory boundedness, actual WAV/MP3 output and physical device verification remain open.

## Gates and remaining limits

Five independent workers support p50 and observed max, not cross-worker p95/p99 claims. Frozen upper bounds use `max(1.5×median, 1.2×observed worker maximum, median+floor)` (0.5ms timing floor, one-unit other floor). Scheduler counter bounds use the observed maximum. Accepted-batch throughput has a conservative lower bound from half the baseline median and 80% of the observed minimum; zero-throughput baselines cannot establish a positive floor. Candidate plan, matrix, phase conditions, CPU/browser and independent-worker counts must match; missing metrics/parity or failures reject comparison. These are operational guardrails, not confidence intervals or rollout approval.

Engine workers were measured hidden with background throttling disabled; live/service and app stress used focus-emulated visible pages. Failed setup/visibility attempts remain scratch-only; no slow samples were removed. Other chats' dev servers/OS/thermal activity were not completely controlled. WASM memory is allocated linear-memory capacity only; no peak/process/retained-heap advantage is established. Binary ABI/worker adapters, full numeric/ID/RNG/order/cancellation/restart parity and sustained boundedness are still required after #339–#342. The main-thread native styling (#334) and pattern-expansion pipeline (#333) remain independent work.

Capture-health limitation found in review: caught round-preview worker failures were not retained in the original service phase or app startup/warmup. The recorded app active/drain counters are zero. Uncaught errors and primary playback failures were checked; complete preview-worker health for omitted phases remains unverified. Future harness runs now retain these counters and reject failures, without rewriting this baseline or claiming the missing evidence exists.

The immutable capture and frozen gate format are harness schema 1. Reviewed future capture plans use harness schema 2 and new freezes use gate schema 2 with an explicit harnessSchema. Schema 1 gates can only self-check schema 1 evidence; they reject schema 2 captures. A final controlled candidate comparison requires a retained, paired pre-binary schema 2 capture frozen before candidate evaluation. This PR does not supply or claim that final comparison.
