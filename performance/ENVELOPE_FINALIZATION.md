# Envelope finalization and bulk transforms (#268)

## Measurement and boundary decision

Source base: `0716d16db063d6fb86308606bddb91ebd1fb1edb`. The development-only
`app/src/performance/envelopeProfile.ts` compares the production TypeScript
kernels directly with the same kernels in a dedicated worker. It does not
change the published app's imports. Raw samples are retained in
`envelope-profile-v1-windows-chromium.json` (default stepped recording),
`envelope-ramp-profile-v1-windows-chromium.json` (ramps), and
`envelope-ramp-threshold-v1-windows-chromium.json` (intermediate threshold), and
`envelope-live-ramp-v1-windows-chromium.json` (plausible-rate live simulation).

This is a Windows 11 / Intel i7-10750H developer machine, 12 logical processors,
Balanced power plan, Node 24.21.0, pnpm 12.11.2, Vite development server. The raw
JSON records Chromium version and browser concurrency. It is headless, with no
configured CPU throttle; other work on this shared machine is uncontrolled.
These results justify a bounded responsiveness investigation, not a general
performance guarantee or the full memory acceptance gate.

Each run makes three fresh workers, alternating main/worker order by repetition.
Workers remain warm between that repetition's cases. Startup (roughly 60–80 ms)
is reported separately from warm operation turnaround. A 4-ms page interval
spans each timed operation; maximum timer gap includes reply deserialization.
Kernel input-point generation and exact JSON parity checks are outside operation
timing; recording capture includes constructing and dispatching MIDI messages.
Posting time measures synchronous structured cloning; turnaround includes both
directions, scheduling, compute and result deserialization. No stage subtraction
is claimed to isolate a copy cost.

Input points are uniformly distributed over a step with values `(i*37)%128`.
Painting replaces the middle half with its existing samples, preserving ramp
joins; time conversion divides/multiplies by 64 beats using the production
rounding. Recording sends two lanes with multipliers 37 and 53 through the real
MIDIInput/MIDIRecorder, permits a timed bounded live publication, then times
stop separately. Existing envelopes explicitly choose ramps in the ramp runs;
new/default lanes are stepped. The largest recording is 32,768 samples/lane,
65,536/take, over one default half-beat step: an intentionally dense stress take,
not representative hardware message density. Capture is a synchronous burst,
not a paced MIDI or input-to-paint measurement.

The original checkpoint incorrectly described that default step as four beats;
`createDefaultPatch().pace` is `8th`, or half a beat (250 ms at 120 BPM).
Stopped collection spreads sample indexes across the step regardless of actual
arrival duration. Thus these stress timings describe a possible bounded
collection, not 65,536 hardware messages arriving within 250 ms.

The separate representative long live-ramp simulation uses a 16-bar step:
64 beats, 32 seconds at 120 BPM, two loops, two smooth sine CC lanes at
100 messages/second/lane (6,400 samples/lane total). Progress is simulated;
messages arrive as a burst, so this does not measure real hardware latency.
The production 1/48-beat recording grid keeps only the last value in each slot;
the second loop overwrites the same step slots instead of doubling retained
points. After bounded live publication, stop took 0.1, 0.1 and 4.2 ms, with
117 final points total. Capture took 5.6–10.7 ms; its timer probe saw maximum
gaps of 5.8–11.0 ms. The 33-ms live publication can run during capture's
post-operation wait or finalization's pre-operation wait; these probes do not
isolate its cost. Stop timing excludes that earlier publication. A long
elapsed recording is therefore distinct from a large stopped sample collection.

Median milliseconds from the final threshold run (three samples each):

| Input points/lane | Simplify page / worker total | Paint page / worker total | Time conversion page / worker total | Two-lane ramp stop |
| --- | ---: | ---: | ---: | ---: |
| 2,048 | 1.2 / 8.3 | 0.8 / 3.6 | 0.2 / 3.5 | 3.3 |
| 8,192 | 5.6 / 16.1 | 1.5 / 10.9 | 0.7 / 8.5 | 13.8 |
| 16,384 | 21.0 / 26.5 | 2.7 / 21.6 | 1.3 / 16.3 | 41.9 |
| 32,768 | 67.4 / 79.5 | 2.9 / 48.2 | 1.9 / 33.3 | 151.6 |

The preceding ramp run measured maximum-size stop at 132.3–138.2 ms; the final
threshold run measured 140.0–159.8 ms, so do not claim a small throughput gain.
Ordinary/default stepped maximum-size stops were 6.2–12.9 ms, and 4,096-sample
takes stopped in 0.5–1.5 ms. Both shapes keep the existing 2,048-point bounded
live preview; the final result is not the summarized preview.

The original RESULTS.md exploratory 65,536-sample capture/finalization was
55.8/14.5 ms. The stepped fixture here is consistent with cheap finalization;
the ramp stress fixture deliberately exposes a different simplification cost.
Different fixtures and uncontrolled runs do not establish a speed regression.

At 32,768 ramp points, the threshold run's median page timer gap drops from
67.6 ms to 11.0 ms through the worker, despite slower end-to-end completion.
At 16,384 points the page computation is about 21 ms; at 8,192 it is about
5.6 ms. This supports investigating finalization of long ramp takes only,
starting around 32,768 aggregate ramp samples. It does not support moving
interactive painting, time conversion, default stepped recording, or ordinary
live updates to a worker. Cold completion would additionally pay startup;
there is no claimed 20% operation-throughput benefit.

Rust is not evaluated here. The shared engine boundary results in
`engine-wasm.md` already show why numerical compute speed alone does not prove
an end-to-end win. The first useful boundary here would be lazy TypeScript,
and its main purpose would be avoiding page tasks over 50 ms.

## Correctness and memory limits

Every measured kernel reply is compared exactly with the page's production
kernel output. This is transport parity, not an independent algorithm proof.
Existing envelope tests cover tolerance, duplicate timestamps, flat runs,
stepped/ramped shapes and time rounding. Existing recorder tests cover capture
limits, exact final samples, live publication and stop/disposal.

Heap endpoints are retained in the raw JSON. They are not sampled peaks,
allocation totals, retained-memory guarantees or worker-inclusive memory.
Object-point transport copies inputs and outputs, and callers retain input and
comparison output during this harness. The worker is terminated after each
repetition. No allocation timeline, process working set or post-GC retention
capture was available through the browser driver; the memory gate remains
unmeasured. Use BASELINE.md's manual memory procedure before asserting it.

## Rollout deferred: canonical transaction prerequisite

Keep production finalization synchronous for now. Offloading has a measured
page responsiveness benefit for dense ramps; this decision does not claim
there is no benefit or that #268's off-thread acceptance criterion is complete.
The provisional threshold is 32,768 aggregate ramp samples; ordinary live
recordings and bulk paint/time conversion do not justify their transport cost.

Revision checks alone cannot safely discard a late result: the bounded preview
is not the canonical final curve. Publishing an unsimplified curve first also
changes interpolation and potentially emitted CCs, and Undo before completion
can permanently retain that different curve in Redo. Preserve private captured
runs until exact canonical simplification commits, with one take history entry.

There is no shared pending-edit transaction today. `usePatchEditor.apply`
accepts already computed patches, while file/modulation actions, WebMCP,
history, MIDI clock reactions and services can independently read/write the
patch. An inert UI overlay cannot serialize those callers; queuing precomputed
patches would overwrite canonical recording output. Safely introducing a
worker requires a broader mutation-intent API than a narrow recorder boundary.
That prerequisite is deferred rather than silently weakening curve/history
semantics. No production worker, loading UI or Rust code changes in this PR.

### Proposed follow-up issue: serialize recording finalization and edit intents

Introduce a shared pending canonical recording transaction before offloading
long stopped ramp takes. Retain private captured runs, lazily compute the exact
production simplification off-thread above the measured threshold, and commit
once under take/envelope/patch revision guards without a second history push.
Queue later edit intents as functions evaluated against the canonical patch,
including Undo/Redo, Play, new take/target changes, file actions, WebMCP and
clock-driven mutations; provide accessible pending feedback and prevent
background UI/keyboard bypass. Preserve user intent rather than dropping
actions. Worker failure must use retained samples for exact synchronous
fallback; disposal must cancel work and reject late commits explicitly.

Acceptance: red/green tests for each pending action, failure, cancellation and
undo/redo timing; exact shape/tolerance/duplicate-timestamp parity; comparison
of cold and warm end-to-end latency, page gaps and peak/retained memory;
unchanged bundle budgets in both engine flag builds. Keep live previews,
ordinary takes, painting and time conversion synchronous. Scope the API
migration before implementation rather than extending ad hoc patch setters.

## Reproduce

Start the app's dev configuration on a free port, then open its
`/performance.html` in a separate foreground tab. Do not run tests/builds during
the comparison. In the browser console:

```js
const { measureEnvelopes } = await import('/src/performance/envelopeProfile.ts')
await measureEnvelopes(3, false, 'ramps')
const { measureLongLiveRamp } = await import('/src/performance/envelopeProfile.ts')
await measureLongLiveRamp()
```

Save the returned JSON. Use `'steps'` for ordinary/default recording. The second
argument selects alternating 0/127 input as an optional adversarial fixture;
it was not used in the reported samples and no timings are inferred for it.
Repeated fresh-page runs on a quiet device and paced hardware recordings remain
necessary for a release-level latency comparison.
