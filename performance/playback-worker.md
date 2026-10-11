# Live playback worker: ownership, safety and rollout

Issue #267 moves the live engine and its bounded lookahead rendering into
`playback.worker.ts`, independently of the batch workers. TypeScript is the
default. Set `VITE_PLAYBACK_ENGINE=wasm` before dev/build to opt into a resident
Rust engine. `VITE_BATCH_ENGINE` never selects live playback. Turbo hashes both
flags separately. The Rust numerical implementation is unchanged by this issue.

## Ownership and scheduling contract

The playback worker owns one EngineLike instance, patch/index data, controls,
RNG, mutable voice/step/envelope state, and the complete bounded round-render
loop. WASM keeps that state in one resident Rust handle. Routine windows send
only an explicit page-clock mapping, tempo, lookahead and render budget. The
worker computes the target beat and returns ordered events, the completed beat
boundary, whether that boundary is inclusive, and snapshots only at new round
landings for the existing round-preview consumer. Unchanged patches and whole
engine snapshots are not copied on routine ticks.

The main thread keeps browser output adapters, output assignments, beat/time
anchors, pending/sent output events, clock sending/following, recording step
marks, and MobX publication. These are scheduling/output/UI state, rather than
a second engine. All event timestamps use the page's performance.now() domain;
the worker computes beats from the supplied mapping and never mixes its own
clock origin into output timestamps. Its performance clock measures durations
only. Existing output lead requirements and lookahead/start-delay minima remain.

The main ticker requests at most one outstanding render window. The worker
renders only that bounded window: it does **not** autonomously advance through
a stalled page. A UI stall can delay both further window requests and browser
output dispatch. Late delivery shifts sequence time instead of bursting overdue
notes; exhausted render budgets retain the exclusive unsettled beat and resume
from it on later windows. Worker ownership removes the engine loop from the UI
thread; it does not make MIDI or synth dispatch immune to UI stalls.

## Ordering, transport and failure

Protocol version 1 has a monotonically increasing command sequence, an edit
revision and a transport run generation. Initialization and every command are
serialized through one worker queue, including while WASM initialization awaits.
Patch/tempo, actions, selected voice, queued step and accent commands precede
subsequent render requests. Replies echo sequence/revision/run and carry explicit
beat boundaries. A render already requested before an edit remains valid for
its earlier revision, as previously rendered lookahead did; subsequent renders
hear the edit. Round-preview revisions retain their existing replay rules.

Pause preserves an outstanding render's continuation but sends none of its
events while paused. Resume sends it against the shifted anchor. Stop/panic
invalidate the outstanding run before clearing/releasing outputs. Late replies
cannot restart notes or satisfy a newer render. The router tracks dispatched
voice notes, so pause/stop/panic release voice-only ports with explicit note-offs
even without a synchronous engine.stop result. Removed voice ports also receive
explicit releases. Browser clear, All-output deduplication, all-notes-off and the
existing future-horizon silencing remain in place.

The wire client is downloaded on first Play; before Play the player retains
only its latest configuration. Active commands are buffered in order during
that download. Stop/dispose during download cancels startup, clears buffered
work and prevents a worker from appearing afterward. An explicit later Play
starts from the latest patch/controls and configured seed. A successfully
initialized worker remains resident across ordinary stop/start, preserving the
existing RNG lifecycle. Round snapshots retain seed/continuation semantics.

Download/initialization failures, worker exceptions, message decoding failures,
postMessage failures and five-second startup/render timeouts fail closed:
outstanding callbacks are dropped, outputs are released, the worker is ended,
and `player.workerError` records the failure. Playback never silently falls back
to a main-thread engine. Recovery requires explicit Play, which creates a fresh
worker/run from the latest configuration and seed; a failed engine's lost
continuation is not guessed. Dispose silences outputs and ends owned ticker,
preview and playback workers; later replies do nothing.

## Bounded live comparison

Raw samples: [playback-worker-v1-windows-edge.json](playback-worker-v1-windows-edge.json).
These timing samples were captured at implementation head `5c9cb14`, before the
review repairs to delayed pause/round timing and timestamped output releases.
They remain the rollout baseline; the benchmark was not repeated after those
correctness repairs.
The harness is `app/src/performance/playbackWorker.ts`. It uses the actual player,
production playback worker, router, clock sending and a timestamp-capable
in-memory output sink. It does not measure hardware MIDI latency or synth audio.
Three repeats per backend cover Demo playback, dense 256-point envelopes at
400 BPM, dense patch/tempo/action/voice/accent edits every 250 ms, and deliberate
120 ms main-thread blocks every 250 ms. Workload/polling timers use the production
worker ticker to avoid background page timer throttling.

With separately configured dev servers, reproduce each backend with:

```text
pnpm verify:shot --url http://localhost:3120 --out <scratch>/playback-ts.png --eval "import('/src/performance/playbackWorker.ts').then(m => m.measurePlaybackWorker(3, 2000))"
```

Set `VITE_PLAYBACK_ENGINE=wasm` on the other server and use its own URL for Rust.
Finish builds/source edits first: rebuilding engine.wasm triggers Vite reloads
and invalidates an in-progress sample. Initial attempts interrupted this way
were excluded. An earlier run exposed throttled page timers and was also
excluded after replacing those workload timers; neither was used to tune Rust.

Cold first-Play observation includes lazy client import, worker loading and
initialization, initial patch/command marshaling, rendering and reply delivery.
The first normal TS/Rust observations were **126.7 / 220.7 ms**. Across all
samples they ranged **98.4–713.3 / 86.1–223.5 ms**; the lazy client module is cached
after each backend's first sample. Worker-local initialization measured
**0–0.2 / 6.5–39.3 ms**, excluding module download. These are development loading
observations, not a production network/download benchmark.

Warm counters reset after the first batch. Means across the three repetitions:

| Scenario | Worker compute TS / Rust ms per batch | End-to-end TS / Rust ms per batch | Scheduler p95 TS / Rust ms |
| --- | ---: | ---: | ---: |
| Normal | 0.04 / 0.10 | 0.21 / 0.31 | 0.60 / 0.77 |
| Dense envelopes | 2.23 / 0.55 | 8.20 / 0.83 | 25.37 / 1.50 |
| Live edits | 0.58 / 0.56 | 7.23 / 7.61 | 51.00 / 64.90 |
| UI contention | 0.42 / 0.69 | 1.27 / 1.70 | 2.47 / 3.27 |

End-to-end time includes worker posting, engine work, event/snapshot marshaling
and main-thread reply delivery. Scheduler time additionally includes output
routing and UI publication. The sink records dispatch work/lateness separately.
There were no worker failures in any of the 24 samples. Under deliberate
contention, maximum scheduler gaps reached **124.1 / 145.9 ms** and sequence-time
stall recovery fired in both backends. Scheduled lateness peaked at **15.5 / 9.7
ms** across workloads; browser output dispatch remains a limiting stage.

The TS dense/edit observations have substantial desktop/page timer variance:
requested two-second windows actually lasted up to 2.88 seconds, while the Rust
windows stayed near two seconds. Edit counts therefore differ (TS 10–11, Rust
7). Preserve the raw elapsed times and counts rather than interpreting the
dense outlier as a controlled Rust speedup. Normal, editing and contention
measurements do not demonstrate a consistent end-to-end live benefit, and Rust
adds initialization cost. **TypeScript remains the default**; Rust stays an
independent explicit opt-in. A stronger production/default decision needs a
controlled device matrix, including real synth/MIDI output costs.

## Validation and startup budget

Focused checks cover existing player, router, follower, recorder, round-preview
and RootStore behavior; TS/Rust bounded event and snapshot continuation; ordered
startup/edits; delayed pause/resume; stale runs; error/timeout/disposal; lazy
startup cancellation; and explicit voice-only note release. Delayed transport
regressions failed against the original player; explicit stop/route releases
failed before output ownership was added, then passed. Test-only synchronous
wires preserve deterministic timeline tests; production never imports them.
Review added six regressions, each observed failing before its fix: overdue
in-flight Pause, resumed round alignment, future scheduled note-off release on
panic and route changes, a rerouted voice whose old port remains assigned to
another voice, and preservation of an unchanged All output. The 86 affected
player/router/delayed-batch tests pass. A bounded Rust-live browser smoke passed
Play/Pause/Resume/Stop with a clean console.

Workspace typecheck and Biome pass (two unrelated pre-existing warnings).
Both production flags build without changing any budget. The final emitted
entry is **779,873 bytes**, including Vite's final source-map trailer, versus
780,000 allowed. Emitted entry gzipSync sizes are **233,125 bytes** (default) and
**233,129 bytes** (WASM), versus 236,000 allowed. The guard reports 779.9 / 233.1 kB. Playback wire
code is a deferred 1.37 kB chunk; playback worker output is 30.02 kB TS / 32.80 kB
Rust (the latter also loads the existing WASM asset).
