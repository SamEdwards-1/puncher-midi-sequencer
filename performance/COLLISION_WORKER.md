# Preview collision workers (#265)

Step and round runners now compute `noteCollisions` from the exact note array
they return. Each prepared picture carries both arrays. Static pictures carry
the request revision; live pictures retain the round id and patch revision.
The cache and player publish the whole picture. Pending replacements retain
the last valid picture, and stale/mismatched worker replies cannot replace it.
`VoiceLanes` consumes the prepared collisions; production React render paths
no longer call the collision algorithm. The TypeScript collision algorithm,
group ordering, numbering and voice/dot associations are unchanged.

## Validation

- `pnpm typecheck`, `pnpm check`: exit 0, existing unrelated `fit()` warning.
- Closest app suites: StepWork6, RoundPreviewer16, SequencerPlayer64,
  useStepPreview5 (91 total). Core stepPreview35, including collision grouping,
  ordering and dense sweep/reference parity.
- Five new regressions observed red before fixes: atomic static collision
  payload/pending/failure retention, wrong static revision, exact round collision
  payload, stale failed-worker callback/wrong revision, UI consumption of prepared
  metadata. Existing rapid live-edit tests now assert notes/collisions and
  round/revision stay together and older replies retain the latest whole picture.
- Real production step and round workers exercised with `pnpm verify:shot`
  on this lane's preview, including ten rapid live patch edits and collision
  parity checks. Static revision2 and live round0/revision11 each returned
  six notes/two matching collisions. The final live note matched the tenth
  edit. The screenshot was inspected and the browser console was clean.
- No repository-wide suite: the orchestrator runs its full checkpoint after
  this fourth migration issue merges. No Rust changes or performance claim
  requiring a Rust collision port.

## Dense comparison

Headless Edge155, Windows, Vite development build, contended shared machine.
Fixture starts from baseline-v1 `playbackFixture("long", 0)`: one 64-beat
step, four unison voices at 32nd-triplet pace, gate8, ratchet4, all pattern
dots on, no modulation, seed17. Every reply has 12,288 notes and 3,072 collision
groups. All six legacy/prepared pairs matched notes and collision JSON exactly.

Development-only `collisionProfile.worker.ts` reproduces the previous
notes-only step/round worker for legacy samples; prepared samples call the
actual production `runStepWork`/`playJob` functions. The same worker handles
three alternating legacy/prepared pairs for each kind. Worker time excludes
message transit; turnaround includes copying/deserializing the larger result.
Legacy collision analysis runs on the page after the notes arrive, matching
the old React computation. Prepared page access reads the array only. A 4 ms
page timer spans the worker wait and legacy analysis; parity checking is
outside the measured timer spans. DOM/React rendering is not benchmarked here.

| Kind / metric | Legacy | Prepared |
| --- | ---: | ---: |
| Step page collision analysis, ms | 21.9–35.3 | 0.0 |
| Step worker time, ms | 32.7–62.2 | 41.1–92.5 |
| Step turnaround, ms | 59.7–221.9 | 80.2–138.2 |
| Step max page timer gap, ms | 41.8–56.9 | 30.2–36.0 |
| Round page collision analysis, ms | 19.1–34.4 | 0.0 |
| Round worker time, ms | 20.2–30.2 | 29.6–59.6 |
| Round turnaround, ms | 35.7–52.8 | 58.3–97.6 |
| Round max page timer gap, ms | 30.3–52.6 | 22.5–28.2 |

The first legacy step sample includes worker/module startup: 221.9 ms total.
Warm step turnaround was59.7–62.2 ms legacy versus80.2–119.2 ms prepared.
The page sheds the collision analysis, while worker computation and larger
message payload increase warm turnaround. This is a small exploratory sample,
not a tail-latency, overall throughput or input-to-paint claim. Deserialization
still uses page time; constructing dot lookup maps and rendering remain there
too. Memory, native allocations, physical MIDI/audio and real-device paint
latency are unmeasured.

Reproduce with the supplied browser helper (10 s bound per worker job and
30 s outer evaluation bound):

```powershell
pnpm verify:shot --url http://127.0.0.1:3115/ --eval "Promise.race([(async () => (await import('/src/performance/collisionWorker.ts')).measureCollisionWorkers(3))(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Collision benchmark exceeded 30s')),30000))])" --out <scratch>/collision-performance.png
```

Numeric results rounded to one decimal for readability; retained in
`collision-worker-results.json`. This run completed on the first attempt
with a clean browser console.
