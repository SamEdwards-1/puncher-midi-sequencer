# MIDI menu export worker (#264)

The menu's full-sequence and single-step exports now snapshot the patch,
options and seed at the initiating click, acquire the destination immediately,
then render and encode on a dedicated TypeScript worker. The returned MIDI
ArrayBuffer is transferred. File adapters and writes stay on the page. This
worker is independent of playback and StepWork (including step drag-out).

## Validation

- `pnpm typecheck` and `pnpm check` (the existing `fit()` Biome warning remains).
- `pnpm --dir app test:all src/services/MidiExporter.test.ts src/components/FileMenu/exportMidi.test.tsx src/services/StepWork.test.ts`
- `pnpm --dir packages/core test src/file/midiExport.test.ts`
- Regression failures observed before their fixes: menu worker routing, shared
  loading/cancel integration, snapshot-failure destination cleanup, malformed
  worker success reply, cancellation blocked by delayed file cleanup. Other focused cases compare seeded sequence/step bytes,
  layouts, modulation, voice/CC selection, accents and passes, transferable
  detachment, cancellation/disposal/late pickers, failures and download fallback.
- `pnpm verify:shot --url http://127.0.0.1:3115/ ...` exercised actual full and
  step menus with real workers and a native-picker adapter stub. Both calls saw
  `navigator.userActivation.isActive === true`, wrote valid `MThd` files
  (1286 and 427 bytes), and closed their destinations. A no-picker run created
  the expected `Bitter Flare.mid` blob download. All completed with clean console.
  A real OS save dialog and physical disk were not automated.

## Matched baseline comparison

Headless Edge 155, Windows, Vite development build, same shared machine as
baseline v1. `measureExportWorker(1)` in `app/src/performance/exportWorker.ts`
uses the baseline's `playbackFixture("long", 256)`, four voices, all CCs,
per-voice tracks, 16 passes and seed 17: a complete 1024-beat sequence.
Fixture construction, picker time and physical disk I/O are excluded.
Worker duration includes snapshotting, startup, rendering, encoding, transfer
and an in-memory destination. Timer gaps use a 4 ms page interval.

| Measurement | Main thread | Worker menu path |
| --- | ---: | ---: |
| Total duration ms | 801.2 | 1260.4 |
| Synchronous dispatch ms | 801.2 | 79.3 |
| Maximum page timer gap ms | 810.4 | 110.4 |
| MIDI bytes | 1,174,253 | 1,174,253 |
| Page heap before bytes | 34,217,774 | 119,529,644 |
| Page heap after bytes | 119,529,644 | 128,269,722 |

Both outputs were byte-identical. Baseline v1's seven synchronous export
samples had median 1003.5 ms and max 1186.0 ms; this new single matched pair
shows reduced page blocking, with slower total throughput. It is exploratory,
not a speedup or tail-latency claim. Snapshotting still costs main-thread time.

Memory values are page heap snapshots without forced GC; the worker sample
follows and retains the main output for parity comparison. They cannot establish
allocation savings or peak memory. Worker heap, native memory and peak live
allocations remain unmeasured.

Two seven-repeat verify:shot evaluations stalled without returning results,
including one with an in-page timeout. Their exact helper process trees were
terminated. The single matched pair and all real menu/fallback smoke runs
completed independently. The cause of the multi-repeat harness stall remains
unresolved; worker completion versus CDP result delivery could not be
distinguished. Reproduce the stalled retry with the command below, changing
`measureExportWorker(1)` to `measureExportWorker(7)` and the timeout to 60000 ms.
No incomplete samples are reported. Recheck sustained repeated
exports on a quiet browser before setting performance thresholds.

Reproduce the bounded successful comparison through the supplied helper:

```powershell
pnpm verify:shot --url http://127.0.0.1:3115/ --eval "Promise.race([(async () => (await import('/src/performance/exportWorker.ts')).measureExportWorker(1))(), new Promise((_, reject) => setTimeout(() => reject(new Error('Export benchmark exceeded 40s')),40000))])" --out <scratch>/export-performance.png
```

No repository-wide `pnpm test:all` ran; the orchestrator owns the checkpoint
after #265 merges.
