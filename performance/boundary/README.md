# Current object/JSON boundary baseline for #343

The later [supplemental validation report](validation-343/README.md) records the pinned schema2 collection and its two failed memory cells. The [final evidence report](validation-343/FINAL-REPORT.md) distinguishes current source validation, canonical performance failures, unmeasured boundaries and remaining completion work. Neither report rewrites the historical baseline below. Performance failures remain failures; the live issue permits documenting unmet rollout gates with TypeScript remaining the default.

This is the **baseline and reproduction phase**, not completion of #343. No production runtime, engine defaults, or opt-in flags change. TypeScript stays the default; `VITE_PLAYBACK_ENGINE=wasm` and `VITE_BATCH_ENGINE=wasm` remain independent.

## Reproduction

From a fresh checkout, install with `pnpm install`, then fetch the SoundFont with `node scripts/fetch-soundfont.mjs` (or copy the main checkout's ignored `app/public/soundfonts/*.sf3`). Node 22.12+ (global WebSocket), Rust with `wasm32-unknown-unknown`, and Chromium/Edge/Chrome are required. Browser installation is deliberately not automated. No new dependency is needed.

Use an absolute scratch directory **outside the repository**. Run no builds/tests/other benchmarks concurrently. These commands work in PowerShell, bash, and macOS/Linux shells; replace the scratch and browser paths:

```text
node performance/boundary/build.mjs --out <scratch>/build
node performance/boundary/run.mjs --build <scratch>/build --out <scratch>/results.json --workers 5 --browser <chromium-executable>
node performance/boundary/analyze.mjs <scratch>/results.json --freeze <scratch>/gates.json
node performance/boundary/analyze.mjs <candidate>/results.json --compare performance/boundary/baseline/gates.json
```

`--fixture sparse|dense|long|overlap` restricts diagnostic engine cases; restricted runs cannot freeze or compare full-matrix gates.

The build compiles the release Rust artifact and minified standalone Vite bundles directly from this checkout's source, once per flag combination. It does not modify runtime source. The runner uses a free localhost port and a fresh owned headless browser process/profile, then stops both. `--engine-only` and `--live-only` are useful diagnostics, but a gate comparison requires every recorded baseline metric. Partial results save after each case and carry `complete: false`/missing until the whole run succeeds. Browser exceptions fail the run. `BROWSER_BIN` can replace `--browser`.

## Fixed protocol and lifetimes

The committed generator is the fixture: four patches (`sparse`, `dense`, `long`, `overlap`) with a fixed LCG envelope seed and engine seed 17. Dense and long each have 65,536 points; sparse and overlap have 2,048. Sparse/dense use short steps; long uses a 64-beat step; overlap shares MIDI channel and pitches across voices. All four fixtures retain the default 0.5 note gate; the shared fixture helper's legacy extra `length` property is ignored by both engines. This overlap case does not exercise sustained long-gate notes. The schema/plan are recorded in every result.

Each fixture/task has five independent workers per backend. Backend order alternates by pair. Every fresh worker reports boot/runtime initialization, performs 20 empty pings, then three warmups and eight measured jobs. Repetitions inside one worker are dependent: summaries first take each worker's median, then the median across workers. Cold means a fresh worker/runtime, with browser/network caches retained; this is not a cold OS cache measurement.

For `resident`, `unchanged`, `scalar` and `drag`, each job constructs an engine, starts it, renders 128 fixed windows (0..15.875 beats), and takes a full final snapshot. Construction and render times are separate. The engine remains resident across every edit/window **within** a job; it is disposed between jobs, identically for both backends. Scalar/drag/unchanged jobs perform exactly eight patch calls before rendering. Scalar retains unchanged envelope references; drag edits one envelope point on each immutable revision; unchanged resends the same patch. The render budget is 4096 and a bounded continuation loop rejects budget violations/unbounded work.

Preview and MIDI jobs use the actual `previewStep`/`exportStepMidi` entry points, which currently construct engines for each job. `audioEvents` uses the production audio timeline generator for one pass, not SoundFont synthesis/encoding. Actual `roundPreview.worker.ts` currently retains a WASM engine across rounds while the TS branch constructs from snapshots; the portable equal-lifetime engine comparison does not pretend those paths have identical lifetimes. Live playback exercises the real SequencerPlayer, PlaybackWorkerClient, playback worker, round preview worker, worker ticker and OutputRouter with a timestamp sink. Each independent run does eight 250ms workload ticks, then a fixed 250ms drain. Scalar/drag make eight immutable patch changes. Controlled contention adds exactly eight 120ms main-thread busy intervals.

## What each measurement means

- Uninstrumented engine worker timings separate construction, render/API work and patch-call work. Request/reply round trip includes worker execution, output cloning, queueing and delivery; it is **not pure transport**. Full-value parity comparison and object-size serialization occur afterwards.
- Separate diagnostic jobs use adapter schema1 with explicit ABI/encoding metadata, validated before accepting results. ABI1 retains its JSON/UTF-8 phases and legacy invocation label. ABI2 lazily fetches/instantiates a separately owned `WasmRuntime(instance, { measureCalls: true })` before job timing; `diagnosticSetupMs` reports that setup and excludes it from `workerMs`, construction/render and normal boot/init claims. Normal jobs retain the original unmeasured singleton. The diagnostic runtime is retained only within that worker and disposed when the worker terminates.
- ABI2 wraps both public `batch` and `batchBuffer`. A nesting guard counts a convenience call that delegates to the raw method as one native invocation. It aggregates `lastMeasurement` for binary encoding, allocation, input copy, invocation including validation/conversion/rollback/compute/output encoding, owned output copy, binary inspection plus object decoding, and free. Input/output/copy bytes are actual ABI bytes; mixed-command labels count one invocation rather than one per record.
- The adapter pins the destination stage **before invocation**. It defers aggregation until the next outer call or explicit `flush()`, after the facade has added its post-return object decode time. Worker flushes precede stage resets, excluded final snapshots/disposal and the worker timing endpoint. Initialization, excluded calls and earlier jobs cannot move into a later render destination, and inspection/object decoding is counted once. No binary phase is labeled JSON or pure Rust compute. Missing raw/convenience APIs, unsupported ABI, an unmeasured/shared runtime, or missing/invalid byte and phase records fail explicitly.
- Diagnostic jobs remain separate instrumented evidence and must exactly match normal full values. ABI2 diagnostics start in a separate module, so their first native call is cold even after normal warmups; setup and instrumentation overhead cannot establish cold-start or end-to-end speedup. The committed historical ABI1 raw/labels/gates are unchanged. Future schema2 plans include `diagnosticSchema: 1`; exact plan comparison rejects older captures lacking this adapter identity, requiring a matched pre-binary/candidate recapture.
- Object message counts are actual observed posts/replies. Browser structured-clone wire byte size is not exposed. `*ObjectJSONBytes`/`initialPatchJSONBytes` are UTF-8 JSON **shape-size surrogates**, never real wire sizes. Actual WASM input/output/copy byte counts are recorded in diagnostics. Binary adapters after #339–#342 must record real buffer byte lengths/transfers separately.
- Live worker/request metrics come from production counters. Router duration is explicitly instrumented and includes real MIDI message formatting/dispatch to the timestamp sink. Native `postMessage` wall duration measures sender-side work, not delivery. Pending render high water is observed from render posts/batch replies; it is not command queue occupancy and does not establish edit boundedness.
- Scheduler raw p50/p95/p99 are retained as the app reports them, with tick counts. Derived reports omit unsupported tails. Frame intervals use requestAnimationFrame; zero-delay tasks are synthetic responsiveness probes, not real user input latency. Headless frame scheduling differs from foreground interactive rendering.
- WASM `memoryBytes` is allocated linear-memory capacity after a job, not peak RSS, retained heap or a cross-backend memory comparison. JS/process memory and command/buffer queue depths are unavailable in this phase and must remain unclaimed.

Complete events, render results and snapshots are compared across backends and across repetitions after timing. The comparator uses a disjoint tagged representation to preserve nonfinite numbers, negative zero, explicit undefined fields, typed-array identity/contents and sorted object keys; it compares full values, never only checksums. The original committed capture used the earlier JSON canonicalizer, which did not distinguish negative zero, omitted undefined fields or typed arrays from matching plain objects. The fixed fixtures use ordinary event/snapshot shapes and shared MIDI byte construction; numeric/type edge parity is still a final #343 gate, and the stricter comparator is not retroactive evidence for those edge cases. This guards the fixed seed/budget/workloads here. It does **not** complete #343's numeric/ID edge cases, cancellation/restart or sustained-edit regression matrix.

## Frozen operational gates

Freeze thresholds from the current baseline before looking at any candidate. For time/size/count metrics, the limit is `max(1.5 × baseline median, 1.2 × maximum independent-worker median, median + floor)`, with a 0.5ms timing floor and one-unit non-timing floor. Scheduler stall/late/behind and pending-render high-water limits use the observed baseline maximum. Candidates are evaluated by their median independent-worker result and must retain at least the baseline worker count, identical plan/fixture-task-scenario matrix/CPU/browser version, all fixture/task/backend metrics, no uncaught runtime/worker errors and complete full-value parity. Missing/incompatible evidence fails comparison. Observed playback backend must match the requested backend; extra out-of-plan rows, mismatched requested cadence and an incorrect final edited value fail validation. These are exploratory engineering guardrails, not confidence intervals; a failure needs investigation and repeat runs rather than threshold relaxation after seeing a candidate. Repeating a baseline requires retaining the prior evidence and explicitly documenting why.

p50 and max are reported for five independent workers. Cross-worker p95 is omitted below 20, p99 below 100; larger counts only provide exploratory order statistics, not a statistically established population tail. No Rust compute speedup is inferred from fewer bytes or instrumented round trips.

## Still required after the binary implementation

#339–#342 need new ABI/transport diagnostic adapters plus both worker directions, real transfer-buffer sizes/counts, bounded queue/buffer evidence, cancellation/restart/stale revisions/order, numeric/ID and RNG edge coverage, and tests demonstrated failing against the old boundary. Re-run these same unchanged workloads and frozen gates; add before/after tables. Add full app foreground input/frame checks and actual SoundFont WAV/MP3 export with output parity, measured peak/retained memory, and real MIDI/audio device verification. This baseline uses an actual router sink and audio event-generation path but does not establish device latency, audible glitch freedom, synth throughput or binary transport correctness. No default change is authorized by this phase.


## Segmented capture and setup provenance

Engine and live phases have different explicit visibility conditions. Engine workers run in a hidden owned headless target with background throttling disabled; live playback uses CDP active-page focus emulation and an activated visible target. The runner rejects live visibility drift. Both backends use equal conditions within each phase. Hidden engine timing does not establish UI frame responsiveness.

The initial complete 280-row engine matrix was extracted unchanged from a whole-run attempt whose first live frame probe failed during setup. `baseline/engine-phase.json` marks only that complete engine phase as complete and records extraction provenance: zero engine samples removed. Failed whole-run/probe files and an uncontrolled-visibility live run stay in scratch outside the curated baseline. No samples were excluded because they were slow.

`baseline/live-phase.json` is a separate complete live capture after fixing optional UI probes and enforcing focus. The production engine, WASM, playback and round-preview worker artifacts retained identical content hashes; only the harness page's optional UI reporting changed. Optional frame/input probes with no samples remain null with count zero and are excluded from derived gates, never interpreted as zero-cost responsiveness. The final controlled run's per-job visibility and counts are retained.

`combine.mjs` validates identical revision/environment/plan, complete unique worker matrices, successful phases with no uncaught runtime errors, and visible live conditions. Combined data records both phase sources, visibility, flags and extraction provenance; the gate analyzer revalidates parity/sample counts. The ordinary runner now performs the visibility transition automatically. To capture phases separately:

```text
node performance/boundary/run.mjs --build <scratch>/build --out <scratch>/engine-phase.json --workers 5 --engine-only
node performance/boundary/run.mjs --build <scratch>/build --out <scratch>/live-phase.json --workers 5 --live-only
node performance/boundary/combine.mjs <scratch>/engine-phase.json <scratch>/live-phase.json <scratch>/results.json
```

No concurrent team builds/tests ran during measurement. Other chats had existing Vite/dev-server processes; external OS contention and thermal state were not fully controlled. This remains exploratory single-machine evidence. Foreground full-app rendering and physical MIDI/audio verification remain open.

## Continuous edits in the full production app

The additional app phase applies the October 14 `performance-review.md` methodology without reusing its timings as a before/after control. Its section 3 showed that smooth visual frames can coexist with severe audio scheduling stalls. Section 2 attributed much normal playback cost to main-thread delivery/native style work rather than engine compute. Compact Rust transport does not fix #334's SVG/native styling or #333's expansion pipeline. Those findings were revalidated against current source: `stores/reactions.ts` forwards immutable patches to `SequencerPlayer.setPatch`, `PlaybackWorkerClient` posts them and rejects stale revisions, and Playhead/StepArc still write SVG attributes/style every animation frame.

Build with `--app`, then capture with `--app-stress`:

```text
node performance/boundary/build.mjs --out <scratch>/build --app
node performance/boundary/run.mjs --build <scratch>/build --out <scratch>/app-stress.json --workers 5 --app-stress --browser <chromium-executable>
```

The app's normal production Vite configuration builds both backend flag combinations. A benchmark-only transform imports `appStress.ts` and passes the existing RootStore to it; no application file is edited and normal builds never import this hook. The test sets the resident player's seed to 17 before Play, disables autosave, uses fake Web MIDI, blocks external HTTPS requests, resets local storage for each fresh navigation, and renders the actual app/visualizations at 1440×900 DPR1. Five independent page/worker pairs alternate backend order for each 64-step fixture: one stepped CC envelope per stored step, with 2 versus 256 points. This is distinct from the four-envelope service fixtures.

After first-batch initialization and a fixed 500ms warmup, one breakpoint changes through the real store/reaction commit path for exactly 256 updates requested by `setInterval(..., 8)`. Actual cadence and elapsed time are recorded; a busy page may deliver more slowly. Observations at each 32 edits plus the active-stream endpoint capture accepted batches, stale/dropped replies, preview invalidations and scheduler gaps/stalls while edits are still arriving. A separate 250ms drain snapshot cannot replace the active-stream evidence. Synchronous native patch-post p50/p95 and total post time exclude observer bookkeeping; their samples are dependent sends within one independent run.

Pending render high water is observed; revision lag and superseded/stale replies are queue-pressure/revision proxies, not exact command queue depth, buffer occupancy or native input latency. CDP JS/style/layout deltas cover the whole job including fixture setup/warmup/drain, not just active edits. Frames are descriptive headless observations; the lab's idle interval is roughly 20ms, not evidence of a 60Hz device. Synthetic store updates and zero-delay probes are not field INP or native pointer-event latency. Normal app style, engine/transport, and scheduler results must be considered separately. Physical MIDI/audio, long sustained gestures, cancellation/final-state integration and final binary before/after comparison remain #343 obligations.

The app observer's `staleReplies` specifically counts render replies older than the latest **posted** patch revision, which may still be valid for their pending request. It does not assert an incorrect stale result was applied. Production `workerDropped` and round-preview current/stale/dropped counts are recorded separately. `supersededRenders` counts a pending render once when a later patch first overtakes its revision. A CC not driving modulation can leave round previews unchanged (`unheard`), even while playback receives every full-patch update.


The default edit stream requests `256 × 8ms = 2048ms`; actual duration/cadence is reported per run because main-thread work delays timer delivery. `--app-edits` and `--app-cadence-ms` configure duration without changing the fixture. For a longer nominal 30-second fixed-work stream, use `--app-edits 3750 --app-cadence-ms 8`. Actual elapsed time can exceed 30 seconds. Longer same-environment sustained before/after and measured queue/memory boundedness remain final #343 work; the short baseline does not replace them. The active-stream endpoint precedes the separate fixed 250ms drain. Scheduler p95 is derived only with at least 20 ticks/run; dense WASM had 9–11 ticks/run and its p95 is unavailable. Scheduler durations include asynchronous handoff/recovery, not only main-thread CPU execution.

Accepted-batch throughput uses a lower regression bound of `min(0.5×baseline median, 0.8×minimum observed run)`; all other frozen metrics use upper bounds. A zero baseline cannot establish a positive throughput floor. Existing gate files cannot be overwritten by `--freeze`; use a fresh timestamped capture. App phase combination uses the optional fourth argument:

```text
node performance/boundary/combine.mjs <scratch>/engine-phase.json <scratch>/live-phase.json <scratch>/results.json <scratch>/app-stress.json
```

Cheap evidence-guard checks: `node --test performance/boundary/analyze.test.mjs` and `pnpm --dir app exec vitest run src/performance/boundary/model.test.ts`. These mutate isolated copies of committed results, never recapture timing data.

The original service capture did not retain caught round-preview worker failure counters, and the original app capture reset those counters after startup/warmup. App active/drain counters were retained and are zero in the curated rows. Uncaught browser errors and playback worker failures were checked, but absence of caught preview-worker failures in those omitted phases is unverified. Future captures retain service round counters and pre-reset app round counters; analyzer/combiner reject reported failures. These new health fields do not retroactively certify the original omissions. Complete final integration evidence must include them.

Final controlled comparisons must use identical reviewed harness code for both pinned pre-binary production and candidate production. The current immutable capture predates the comparator/health-counter review fixes; its frozen timing gates remain useful exploratory guardrails, but it is not a controlled comparison against a future capture made with changed harness bookkeeping. Retain this evidence and document any paired recapture before evaluating the candidate; do not silently rewrite or relax these thresholds.

Harness compatibility is explicit: original curated plans/gates use schema 1; reviewed future plans use harness schema 2, and new frozen gates use gate schema 2 plus `harnessSchema`. The analyzer accepts legacy schema 1 gates only with schema 1 input, rejects unknown gate schemas and mismatched harness semantics, and refuses to freeze new gates from legacy input. After a fresh schema 2 pre-binary capture, compare its paired candidate against that fresh gate file instead of the schema 1 path in the historical reproduction example. Existing schema 1 gates remain immutable and can still self-check the original evidence.


## Versioned app transport observation

New schema2 app captures require `appStressPlan.transportSchema: 2` and a
validated `traffic.transport.schema: 2`. Analyzer and phase combiner reject
missing, unknown or inconsistent transport observations before freezing or
comparing. Historical schema1 raw/gates stay unchanged and self-check with their
original semantics. A final comparison must use the identical reviewed probe
code/version on both pinned pre-binary production and candidate production;
transport metadata cannot make mismatched harness captures comparable.

The observer scopes transport inspection to the actual playback worker URL.
Legacy object messages retain their packet/command counts and patch native-post
samples. Binary sends inspect only MSQB magic/version/group/length, exact outer
identity, reserved bytes, bounded record prefixes/tags/flags and alignment
padding: at most 512 ingress or 131072 reply records and 32MiB. For reply tag 48,
the reader checks the inner MSQRv1 frame header and at most 128 round prefixes,
including declared lengths, IDs and the cumulative 32MiB reconstructed-record
budget. It skips opaque snapshot values and changed-run payloads; it never
reconstructs a snapshot or retains a base. No patch/event graph construction or
JSON serialization occurs in the timed binary path. This is shallow observation, not a replacement for production payload
validation. Unknown traffic, bad framing or unobservable ownership fails the
capture, including startup/warmup/drain, after preserving original dispatch.
Metadata/transfer-list accessors are unsupported and never evaluated by the
inspector; native cloning still performs its own normal reads.

`binaryPackets` differs from `commandRecords`: one packet can hold several
commands. `commandTags`, `patchCommands` and `renderCommands` describe those
records; object commands contribute one record each. Reply bytes/records/tags
are separate, so one object batch counts as one observation while binary event,
status and rendered records count individually. `replySnapshotFrames` and
`replySnapshotRounds` count inner MSQR frames and their declared rounds separately
from outer reply records; they are descriptive binary-only counters. These are
not interchangeable event totals. Actual ArrayBuffer lengths and transfer identity are captured
before detachment; transferred/detached/cloned sender counts remain distinct.
The receive API exposes buffer length but not the sender transfer list, so
received bytes do not establish sender ownership. Transfer
options are forwarded unchanged and native postMessage executes exactly once.

`inspectionMs` is separate from `synchronousPatchPostMs`, which times only native
postMessage for patch-bearing packets. Inspector/bookkeeping overhead still
affects the real edit cadence. Diff planning, encoding and queue admission occur
before this native-post timer and are not measured by it. Object
`lastObjectPatchPacketJSONShapeBytes` is computed after active capture from the
last patch-bearing object packet; it and retained `patchJSONShapeBytes` are UTF-8
JSON shape-size surrogates, not structured-clone wire bytes. Binary buffer bytes
are actual lengths. Binary-only counts/bytes are descriptive raw evidence and
are not frozen against an object baseline's zero binary traffic.

Revision pressure advances on exact sequence/run/revision matches for current-run
control acknowledgements and render replies. Wrong-revision or unsolicited replies
increment identityMismatchReplies without clearing expected pending identities;
obsolete-run replies cannot advance the current baseline. Object resync replies
report resident revision, so matching sequence/run releases credit without
certifying that the request revision was applied. Legacy object controls have no
acknowledgements; expected legacy identities are retained for render requests. The existing `staleReplies` metric continues to mean a render reply
older than the latest posted patch, including replies valid for their accepted
request. Pending binary packet high water observes unacknowledged outer
identities; it is not exact native command queue depth or retained memory.
Counters describe the active edit stream; unsupported traffic anywhere in the
whole trial rejects acceptance. A fresh navigation/worker is required per run,
as provided by the runner. Neither this probe nor its short functional smoke
completes sustained stress, native memory, physical-device or field INP gates.

Focused guard checks now include `appStress.test.ts` and
`transportObservation.test.ts` alongside model/diagnostics and the analyzer
regressions in Engine WASM parity CI. Their native structuredClone fixtures prove
unchanged dispatch/detachment; shallow synthetic prefixes deliberately do not
pretend to be fully valid engine command payloads.


## Versioned service-live transport observation

New schema2 plans also require `serviceTransportSchema: 2`, with `audit.schema: 2`
and the shared strict transport counters. Normal/dense/contention scenarios need
observed traffic, while scalar/drag additionally require patch-bearing commands.
Historical schema1 raw and its legacy JSON-shape gates remain unchanged.

The service observer preserves all-worker native post/reply counts and sender
post timings, but scopes MSQB command/window/reply identity inspection to the
playback worker. All-worker ArrayBuffer lengths are captured before detachment
separately from non-buffer JSON shape-size surrogates computed after observation
stops. Detached buffers are never retained for JSON serialization. The latter
fields are now explicitly `sentObjectJSONShapeBytes` and
`receivedObjectJSONShapeBytes`; neither describes actual structured-clone wire
bytes or total binary traffic. Format-specific sizes are descriptive raw values,
not frozen against a pre-binary baseline's zero binary byte count. Common message
counts and observed pending render packets retain operational gates in new plans.

The shared shallow header/tag reader also checks inner MSQR frame metadata as
described above, without snapshot reconstruction or domain-value decoding. Native dispatch
receives the original data/options exactly once even when observation rejects
unsupported framing or ownership. Playback pending identities require exact
sequence/run/revision before release; a resync's reported resident revision is an
explicit retry-credit exception. Old-run acknowledgements can release their own
credit, and mismatched replies remain counted without clearing current identities.
Legacy object controls have no ack contract and are not retained as expectations.

Inspection time is separate from native post duration, and both still affect real
cadence. All-worker timings include ticker/preview traffic; playback tags/ownership
are separately scoped. Observed pending packets are not exact unsent command queue
or native memory. The service audit does not independently time main-thread
payload decode or consumer dispatch; those audit fields remain explicitly null.
Optional newer production worker metrics are retained as descriptive raw fields
when present, without manufacturing zeros for older production. They cannot
substitute for a matched baseline measurement. Actual export lifecycle, retained memory and final gesture gates
remain final #343 work. Before/after must use this identical reviewed service probe
and plan version; older schema2 captures lacking it cannot be substituted.

Component transport schema2 adds the inner-frame checks and descriptive snapshot
counters to component schema1. The overall harness plan remains schema2, but
component schema1 captures cannot freeze or compare current gates: recapture both
production revisions with the identical reviewed component schema2 observer.
Synthetic unit-test payloads intentionally contain opaque values that would fail
full engine validation; they test framing and unchanged dispatch only. Real
production smoke must additionally pass worker/runtime health and final-state
checks. Historical overall schema1 results/gates remain unchanged.

## Bounded functional smoke is not a gate capture

A one-pair smoke can exercise service-live (10 scenario/backend rows), eight-edit
app stress (4 fixture/backend rows), and sparse engine diagnostics (14 task/backend
rows) on each production revision. Passing these checks establishes the requested
functional submatrix and real ABI1 JSON/ABI2 binary diagnostic execution only.
The runner's raw `complete: true` means that its requested submatrix finished; it
does not certify the full #343 matrix. A combined smoke handoff must label itself
`smokeOnly: true` and `complete: false`, retain every failed attempt, and keep
production revisions, harness overlay manifest and any later docs-only head
separate. Do not freeze gates or derive performance claims from this smoke.
