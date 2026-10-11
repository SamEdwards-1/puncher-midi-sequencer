# Rust sequencer engine: parity and rollout evidence

Issue #266 ports the complete numerical sequencer runtime to Rust. The app keeps
TypeScript as the batch default because the measured end-to-end Rust path still
regresses. Enable the full Rust implementation explicitly with
`VITE_BATCH_ENGINE=wasm` for development or production builds. This is a validated
port with a gated rollout, not a claim of a default speedup. Live playback now runs
in a separate playback worker, defaulting to TypeScript. Its independent opt-in is
`VITE_PLAYBACK_ENGINE=wasm`; see [live playback evidence](playback-worker.md).

## Reproduce the build and checks

Install Rust through rustup, then run `pnpm install` in the checkout. The crate's
`rust-toolchain.toml` pins Rust 1.90.0 and the wasm32-unknown-unknown target; its
committed Cargo.lock pins dependencies. `pnpm build:wasm` compiles a locked release
build into a fixed crate-local target directory and copies its generated asset to
`packages/core/src/wasm/engine.wasm`. The binary is ignored, not checked in.
App dev/build/test, core test/build and the screenshot helper build it automatically.
The first build requires access to rustup and crates.io; missing tooling or a
failed build exits with an error rather than using a stale asset.

PowerShell development opt-in:

```powershell
$env:VITE_BATCH_ENGINE="wasm"
pnpm --dir app dev
```

For a production opt-in, set the same environment variable before
`pnpm --dir app build` or `pnpm build`. Vite replaces the flag at build time;
Turbo hashes it for build caching. Unset it to build the TypeScript default.
Both production variants pass on base `e72d788`, which includes the independently
reviewed main bundle-budget repair (#289), and are built in the new WASM CI job.
The final first-download code is 777.4 kB raw / 232.5 kB gzip, within the unchanged
780 / 236 kB budget. Rust numerical sources are unchanged by that rebase.

Validation commands:

```text
pnpm test:wasm
cargo fmt --check                         # packages/engine-wasm
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
pnpm typecheck
pnpm check
pnpm --dir app exec vitest run src/services/wasmWorkers.test.ts src/services/StepWork.test.ts src/services/MidiExporter.test.ts src/services/RoundPreviewer.test.ts src/audio/renderAudio.test.ts
```

`test:wasm` runs 247 established engine/MIDI tests with the compiled Rust engine
substituted, then 94 direct differential/initialization cases. Fixtures cover all
directions, voice rules, pace choices and modulation targets; exact ordered events,
RNG states, equal-beat budget continuation, dormant empty envelopes, queued steps,
live patch/action changes, snapshot restore, ties/ratchets, duplicate notes/CCs and
envelope timestamps. Budget fixtures include NaN, negative infinity, negative,
zero, fractional and positive infinity using TypeScript's accepted comparison
semantics. Snapshot tests preserve nonfinite runtime values and absent optional
fields. Two native tests pin JS rounding boundaries and u32 Mulberry32 vectors.
Imported envelope IDs preserve JavaScript string-key identity, including negative
integers, values beyond u32 and exponential notation, through rendering, snapshots,
restore and live edits. These four regressions failed before the review repair.
The rebased port also matches the merged voice `gate` field and modulation, and
Flip's loop-bounded order and stored-step start/queue/jump mapping. All 16 affected
upstream Flip cases failed before the integration repair and passed afterward.
The explicit Infinity budget, rounding boundary and default-rollout regressions
were observed failing before their fixes. The 69 focused app tests cover prepared
preview results, exact MIDI bytes and deduplicated synth input, round residency and
all four workers' initialization failure paths. The orchestrator owns full-suite
checks; this lane did not rerun the full workspace suite.

## Runtime boundary and failures

The Rust crate owns patch data, precomputed modulation/envelope indexes, complete
engine state, candidates, RNG, beat/voice/jump/envelope rules and event generation.
There are no per-note JS numerical callbacks. A raw versioned WASM ABI exposes
create/dispose, patch/actions/queue, start/stop, render, snapshot/restore and status
through coarse handle calls. Typed serde messages avoid building intermediate
generic JSON trees. The TS facade caches status and sends controls only when they
change. Patch/index/runtime state stays resident until disposal; the round worker
reuses its handle and restores each incoming live snapshot.

The four production consumers use the same factory selector: step preview/events
and step MIDI, full MIDI export, background round preview, and audio event
generation. Existing file codecs, synth rendering, audio chunk backpressure and
worker protocols remain in place. Short-lived generators dispose their handles
even on early iteration exit. The round handle dies with its worker.

Envelope IDs are marshaled as `String(id)`, matching the TypeScript runtime's
snapshot keys without restricting the file schema's integer range.
Undefined object fields retain JSON omission semantics. Runtime Infinity,
-Infinity and NaN use explicit sentinels at the boundary rather than JSON null;
finite event batches avoid a recursive JS reviver. Input patch objects remain the
existing typed PatchJSON contract. No arbitrary malformed-patch compatibility is
claimed.

Module loading is lazy and shared once per worker. A failed fetch/compile is a
retained rejection. With the opt-in flag, step and round failures enter their
existing worker error/restart paths, while MIDI/audio exports report their existing
structured errors. No silent TS fallback disguises an opted-in initialization
failure. The default factory does not initialize or fetch WASM.

## Bounded end-to-end measurement

Raw final samples: [engine-wasm-v1-windows-edge.json](engine-wasm-v1-windows-edge.json).
These samples were captured at implementation head `b1abe08`, before the review
repairs and rebase. They remain the rollout baseline; the three-repeat timing and
memory comparison was not repeated after those correctness repairs. A one-repeat
post-rebase smoke run matched all 20 consumer payloads, with a clean console;
its timings do not replace the rollout baseline.
The harness is `app/src/performance/rustEngine.ts` and its dedicated worker.
With this lane's dev server running, the reproducible local command is:

```text
pnpm verify:shot --url http://localhost:3116 --open-voice 1 --out <scratch>/rust-engine-preview.png --eval "import('/src/performance/rustEngine.ts').then(m => m.measureRustEngine(3))"
```

This bounded run compares actual consumer payloads outside timed regions, using
the Demo patch and the existing long-256 fixture, five tasks, two engines and three
jobs each. All 60 payload comparisons passed. `elapsedMs` includes postMessage
clone/dispatch, worker computation, Rust JSON/UTF-8/memory marshalling and result
delivery. First-job `coldTotalMs` also includes worker construction, module loading
and initialization; `computeMs` includes the complete consumer operation in the
worker, not just its Rust loop. Round and snapshot warm jobs omit the patch and
reuse resident state. Preview/MIDI/audio jobs include patch setup per request.
Audio measurements stop at the deduplicated event timeline, before synthesis or
encoding. They do not claim an improvement in complete audio export time.

Mean of the two warm end-to-end observations, in milliseconds:

| Fixture | Task | TypeScript | Rust/WASM | Rust / TS |
| --- | --- | ---: | ---: | ---: |
| Demo | Step preview | 1.45 | 2.55 | 1.76 |
| Demo | Round preview | 1.55 | 2.90 | 1.87 |
| Demo | MIDI export | 5.10 | 5.35 | 1.05 |
| Demo | Audio events | 3.20 | 5.25 | 1.64 |
| Long 256 | Step preview | 81.80 | 135.90 | 1.66 |
| Long 256 | Round preview | 47.85 | 69.05 | 1.44 |
| Long 256 | MIDI export | 94.70 | 185.90 | 1.96 |
| Long 256 | Audio events | 233.70 | 318.45 | 1.36 |

The long-fixture Rust warm worker compute times are 87.70, 65.80, 142.05 and
202.90 ms respectively, against TS 25.95, 43.75, 56.50 and 91.75 ms. The numerical
port plus JSON boundary does not yet beat the complete TS operation. Warm page
postMessage dispatch alone averages 14.10-19.70 ms for long nonresident Rust jobs;
resident round dispatch is 0.10 ms. Worker ownership protects the page from the
engine loop, but cannot eliminate patch clone or result delivery costs.

Cold totals TS / Rust, in ms: Demo preview 206.90 / 186.70, round 149.50 / 158.40,
MIDI 183.30 / 161.40, audio events 132.10 / 139.90; long preview 248.70 / 321.70,
round 245.10 / 362.90, MIDI 309.70 / 369.10, audio events 382.40 / 727.20. Rust
fetch/arrayBuffer/compile/instantiate takes 6.50-26.00 ms in these first jobs.
These dev-server cold totals are not an unbiased production download benchmark.

Resident snapshot warm round trips TS / Rust are 0.35 / 0.35 ms for Demo and
5.25 / 0.50 ms for long. Snapshot worker compute is 0.05 / 0.15 and 1.90 / 0.10 ms.
These tiny samples are near timer resolution, with a substantial TS outlier, so
they are not evidence of a snapshot speedup. Long cold snapshot jobs are
885.70 / 783.60 ms; their page timer gaps reach 658.30 / 711.10 ms. Large initial
patch posting and development loading/GC can stall the page even for a resident
API. The non-snapshot jobs' maximum observed page timer gap is 27.50 ms.

The measured baseline WASM was 464,683 bytes (about 164.51 kB gzip); the reviewed
port builds to 444,294 bytes (157,081 bytes gzip). Both baseline
production builds keep the
existing first-download budget at 755.9 kB raw / 228.1 kB gzip; WASM is an emitted
lazy asset, fetched only when selected. Rust linear memory peaks at 1.125 MiB for
Demo, 5.625 MiB for long preview, 6.688 MiB for long round and 8.063 MiB for long
MIDI/audio jobs; resident long snapshot uses 4.563 MiB. This measures allocated
linear memory, not total worker/process/JS heap memory. Typed transport removed
the earlier generic JSON tree overhead (the first comparison reached about
63 MiB), but the final retained memory still varies by consumer and repetition.

Limits: Windows 10, headless Edge 155, Vite development modules, only three jobs
per case and two warm samples, TS always before Rust, warmed HTTP/compilation
caches, sequential order and GC noise. The harness imports consumer code in one
module and does not recreate each production worker bundle's download graph.
No mobile/Safari/Firefox or throttled-network claim is made. One targeted typed
transport optimization and one final complete comparison were used; tuning was
stopped when the regression remained.

## Gate for making Rust the default

Keep explicit opt-in until representative production-worker measurements on
supported browsers demonstrate no material warm or cold end-to-end regression,
including clone/marshal/result delivery, resident snapshots and memory. Retain
the exact differential and failure tests when changing the transport. A binary
event/patch boundary or different batching policy may help, but neither is implied
by this change. #267 must separately establish live runtime ownership and timing.
