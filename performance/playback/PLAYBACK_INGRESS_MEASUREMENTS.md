# Playback ingress production observations (#340)

These are scoped **non-gate observations**, not the final #343 schema2 acceptance
matrix. The control is reviewed integration 7563e954d30943a808ea625ca019fd6eb7d6e820;
the measured candidate source is e12fa721a243be5b670cad6e4586d6b8281f7599,
which normally merges that exact parent. No unrelated current-main difference
is included. The original October performance report informed the workload and
queue checks; its historical timings are not used as a new control.

## Method and limits

Five paired repeats per backend and fixture produced 40 fresh-page cases,
alternating control/candidate and backend order. Both builds are minified
production app builds with the identical scratch-only RootStore hook and shallow
Worker observer. Playback uses TypeScript or explicit WASM opt-in; batch/preview
remains TypeScript in both builds. Each fixture has 64 stored steps, one CC1
steps-shaped envelope per step and either 2 or 256 points. A real store reaction
commits 256 immutable first-breakpoint edits at requested 8ms cadence during
playback. Seed 17,500ms warmup and 250ms drain are identical. Actual durations and
scheduler sample counts are retained rather than assuming delivery every 8ms.

Environment: Windows 10.0.26200, Intel i7-10750H (12 logical CPUs),32GiB RAM,
Node 24.21.0 and Edge 155.0.4283.45. Headless Edge uses 1440×900 DPR1, active-page
focus emulation, a fresh profile, fake MIDI output and disabled background timer
throttling. Every case stayed visible. No physical MIDI/INP measurement is made.

Other lanes were notified of a bounded capture window, but a quiet acknowledgment
was not received. Shared-machine/unrelated-chat contention was not instrumented;
these observations cannot establish a contention-free performance regression
verdict. Any subsequently confirmed overlapping heavy activity invalidates its
affected pairs and requires recapture. No slow run was discarded. Raw samples,
observer source/tests and build/capture recipes are retained as local handoff
artifacts; machine paths are intentionally absent here. The observer source hash
is recorded in the raw capture. Canonical instrumentation belongs to #343.

The observer reads only known object command kinds or MSQB header/record prefixes,
never full payloads in the timed post path. It captures actual ArrayBuffer lengths
and transfer identity before detachment, then confirms detachment. Inspection is
outside the native post timer: per-case inspection p95 was 0–0.1ms and median total
inspection was 0.7–1.7ms per run. Timer quantization is about 0.1ms, so 0.1ms timings
should not be interpreted more precisely. Progress snapshots/observer bookkeeping
add overhead outside native post; both variants have the same observer. Object
JSON-shape size is computed after capture stops and is **a surrogate, not actual
structured-clone wire bytes**.

## Send cost and rendering progress

Entries are medians across five runs; p95 entries are medians of within-run p95s,
not pooled or field percentiles. Accepted batches/sec is calculated using each
run's actual edit duration. Scheduler ticks equal accepted batches in this
capture. All five candidate runs made render progress in every 32-edit segment.

| Playback / points | Actual edit duration ms, control → candidate | Patch-bearing native post p95 ms | Accepted render batches/sec | Scheduler ticks per run |
| --- | --- | --- | --- | --- |
| TypeScript /2 |3113 →2848 |0.3 →0.1 |37.86 →37.92 |119 →108 |
| TypeScript /256 |3678 →2971 |5.7 →0.1 |33.95 →34.34 |127 →104 |
| WASM /2 |2796 →2715 |0.3 →0.1 |38.79 →38.55 |109 →104 |
| WASM /256 |4941 →2665 |5.7 →0.1 |1.53 →37.52 |7 →101 |

The TypeScript render rate is essentially unchanged in these short observations;
shorter main-thread sends do not establish an overall UI speedup. Heavy WASM
shows continued render progress instead of a large revision backlog. Maximum
observed revision lag fell from 185 to 1 for heavy WASM (TypeScript heavy 10 to 1).
Candidate pending binary packet and render high-water marks were both 1 in every
case. Focused delayed-reply tests separately verify bounded admission before
encoding, transport barriers, final gesture/undo/redo state and resync ordering.

Median render turnaround p95 was 29.6 →22.9ms (small TS),34.9 →17.6ms (heavy TS)
and 17.9 →13.0ms (small WASM). Heavy control WASM returned only 6–10 render batches
per run, insufficient for the 20-sample p95 rule; its p95 is unavailable rather
than invented. Heavy candidate WASM median p95 was 15.0ms.

Median scheduler maximum gaps were 63.3 →51.4ms (small TS),77.9 →90.3ms (heavy TS),
64.7 →62.9ms (small WASM),945.2 →68.4ms (heavy WASM). Median stalls were 0 →0,
1 →0,0 →0 and 6 →0 respectively. Tails remain: candidate runs reached 9 stalls
(small TS),5 (heavy TS),1 (small WASM) and 4 (heavy WASM); candidate edit durations
ranged 2.53–5.25s. Candidate late-event totals across five runs were 7/2/2/6 in that
same row order, versus control 2/12/2/1. These counts are synthetic scheduler
observations, not lost notes or physical output lateness. They prevent a claim
that this ingress change eliminates styling/rendering/scheduling jank.

## Traffic, bytes and conversion

Packet counts and ordered command counts are distinct. Each row again reports
medians; counts may not add because they are summarized independently.

| Playback / points | Packets control → candidate | Commands control → candidate | Patch commands control → candidate | Actual candidate transferred bytes/run |
| --- | --- | --- | --- | --- |
| TypeScript /2 |375 →350 |375 →353 |256 →243 |44056 |
| TypeScript /256 |384 →346 |384 →348 |256 →244 |1035200 |
| WASM /2 |365 →348 |365 →349 |256 →248 |43808 |
| WASM /256 |264 →347 |264 →348 |256 →246 |1043168 |

Heavy WASM sends more packets because rendering now progresses; a lower packet
count alone would be misleading. Every candidate packet was transferred and
detached once, with no object playback packets. Control actual clone-wire bytes
are unavailable. Its final patch-message JSON-shape surrogate was 23571 bytes
(small) and 479509 bytes (heavy), **per patch message**, not the total/run column
above. Those quantities are not divided to manufacture a wire-reduction ratio.
A focused codec test verifies the standalone 256-point replacement packet is 4192
bytes and retains unrelated patch branches.

Candidate-only cumulative planning/encoding medians (ms/run) were 7.7/11.2,
4.9/20.5,5.9/9.9 and 5.3/16.7 respectively. These supplemental facade counters do
not exist in control; unavailable control values are not zero. Native WASM still
copies input once into linear memory and copies its owned response out. Event
object conversion, snapshot materialization and object worker replies remain in
this #340 implementation for #341. No universal Rust speedup is inferred.

All 40 captures had no page/worker/preview failures or malformed observed packets;
all final main-store breakpoint values were 0 (256 mod 128). Production capture
checks main-store final state and post-drain health, not a private resident patch
readback. Dedicated binary-wire regressions assert final admitted state,
acknowledgement order, undo/redo and cancellation. Both owned development previews
also played successfully with TypeScript default and WASM opt-in.

## Subsequent review fixes and applicability

The independent review reproduced and fixed two defects after the e12fa72
capture: initialization did not establish the native revision before a compact
edit when no native control/start command intervened, and individually finite
window inputs could produce a nonfinite playback horizon after arithmetic.
Initialization now adds one empty control revision barrier to the existing native
batch, and complete packet preflight rejects a nonfinite derived horizon before
allocation or mutation. Four new TS/WASM regression cases failed before repair
and passed afterwards, including create-only, create/pause/resume followed by a
compact edit and overflow rejection.

The captured cases started playback and warmed up before timing, so the original
start already established their native revision. Their normal finite windows do
not exercise overflow. The additional initialization record occurs before the
active measurement; the new finite check runs for every window and its overhead
has not been measured. These tables remain observations of e12fa72, not timings
or a performance acceptance claim for the repaired head. Focused checks validate
the repairs; matched final-head measurements and sustained queue/memory evidence
remain part of #343. Historical raw files are unchanged.
