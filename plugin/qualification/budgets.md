# Parity and budgets (#431)

Measured by agents, no DAW involved. The host matrix
([HOST-MATRIX.md](HOST-MATRIX.md)) is the user's half. Re-run both after any
change to `EngineRunner`, `HostTransport` or the engine, and replace the
tables below; keep raw output out of git.

## Parity: native through the plug-in path vs TypeScript

`plugin/tests/HostParityTest.cpp` (CTest, every `pnpm vst3:build`) replays
`packages/core/src/wasm/fixtures/native-host-parity-v1.json` through
`EngineRunner` + `HostTransport`. The fixture holds TypeScript's events,
checked equal to WASM's by `hostParityFixture.test.ts`. Which cases cover
which feature: [feature-inventory.md](feature-inventory.md).

| | |
| --- | --- |
| Cases | 32: 21 parity patches, 8 inventory patches, the maximum patch, host automation over demo and dense |
| Host matrix | 44.1 kHz/32 blocks/120 BPM real time; 48 kHz/mixed 7–2048 blocks/97.25 BPM offline, modulation CCs sent; 96 kHz/2048 blocks/tempo ramp 70–180 BPM a block, real time, modulation CCs sent; 48 kHz/1000-1-128 blocks/133.33 BPM real time |
| Scenarios | plain (with host automation of Hold, Sync, Flip, Transpose and Accent where the case has it), host loop (two wraps inside blocks), seek, count-in through beat 0 |
| Result (2026-10-25) | 488 runs, **236,450 messages, all on the expected sample** (0 one sample off), 0 missing, 0 extra |
| Bytes | exact: status, data1, data2 as the browser's encoders make them (`midi/messages.ts`); the fixture test fails on a fractional velocity or CC value |
| Timing tolerance | 1 sample allowed, every difference counted and reported. Expected sample = floor((beat − block PPQ) / beats-per-sample + 1e-4), from the start of the pass. 1e-4 sample absorbs the fixture's 1e-9-beat rounding; one sample is 10–23 µs |
| Output rules applied to TS | AllOutDedupe ownership per (channel, key); modulation CCs dropped unless sent; never a program change; every key still sounding released at a discontinuity's sample |
| Must stay zero | forced note-offs, unseeded restarts, engine errors, late events, offsets outside the block |

Not compared: mute and solo. The plug-in filters a muted voice's notes,
while the browser disables the voice; this is an approved deviation
(`EngineRunner.h`), covered by `EngineRunnerTest`.

**Defect found and fixed.** A loop wrap inside a block, or a count-in
crossing beat 0, started the engine at the first sample's beat. That is up
to a sample after the cycle start or beat 0, so every later pass ran that
far off the host's grid. An envelope breakpoint on the grid then sent the
value just before it: CC 21 was 63 where TypeScript sends 90. The fix:
`TransportSegment::lead` now carries that gap, and the engine starts at the
musical start. The loop and count-in scenarios failed before the fix.

## Budgets

`plugin/tests/BudgetBench.cpp`: `BudgetBench <fixture> --seconds 600`.

- Each row is ten minutes of audio, processed as real-time blocks run back
  to back, at 180 BPM.
- The thread runs at time-critical priority, as a DAW's audio thread does.
- The 8-instance rows process every instance in turn in each block, as one
  audio thread with 8 tracks would. Their times are per block, summed.
- Under CTest, `--quick` gates the means and counters, not the worst block.
- Machine: Intel Core i7-10750H at 2.60 GHz, Windows 11 Pro 26300, Release
  build at `6434eb7` plus BudgetBench.

The dense patch is the parity fixtures' "ties, duplicate times and CCs":
7 steps, 4 voices, ratchets, ties and 4 envelopes a step. The maximum patch
has 64 steps, 4 voices of 16 ratchet-4 dots at 32nd triplets, 4 notes and
4 ramped envelopes a step, and every mod output on.

| Patch | kHz | Block | Inst. | MIDI out/s each | Period | Mean | p99 | Worst | Blocks > ½ period | First block | KiB/instance | Growth over 10 min | Overload / late |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dense | 44.1 | 32 | 1 | 271 | 0.73 ms | 0.28 µs | 1.0 µs | 184 µs (25%) | 0 | 49 µs | 1580 | 0 | 0 / 0 |
| dense | 44.1 | 2048 | 1 | 271 | 46.4 ms | 2.9 µs | 5.2 µs | 21 µs (0.05%) | 0 | 13 µs | 2528 | 0 | 0 / 0 |
| dense | 48 | 128 | 1 | 271 | 2.67 ms | 0.40 µs | 1.5 µs | 160 µs (6%) | 0 | 8 µs | 2012 | 0 | 0 / 0 |
| dense | 96 | 32 | 1 | 271 | 0.33 ms | 0.26 µs | 0.7 µs | 222 µs (66%) | 4 | 13 µs | 2012 | 0 | 0 / 0 |
| dense | 96 | 2048 | 1 | 271 | 21.3 ms | 1.2 µs | 2.6 µs | 34 µs (0.2%) | 0 | 11 µs | 1984 | 0 | 0 / 0 |
| dense | 96 | 32 | 8 | 271 | 0.33 ms | 2.1 µs | 6.2 µs | 157 µs (47%) | 0 | 44 µs | 923 | 0 | 0 / 0 |
| maximum | 44.1 | 32 | 1 | 1811 | 0.73 ms | 0.53 µs | 3.1 µs | 172 µs (24%) | 0 | 10 µs | 3340 | 0 | 0 / 0 |
| maximum | 48 | 128 | 1 | 1811 | 2.67 ms | 0.84 µs | 3.3 µs | 177 µs (7%) | 0 | 11 µs | 2388 | 0 | 0 / 0 |
| maximum | 48 | 2048 | 1 | 1811 | 42.7 ms | 7.6 µs | 13.7 µs | 133 µs (0.3%) | 0 | 21 µs | 2596 | 0 | 0 / 0 |
| maximum | 96 | 32 | 1 | 1811 | 0.33 ms | 0.45 µs | 2.5 µs | 184 µs (55%) | 3 | 11 µs | 2508 | 0 | 0 / 0 |
| maximum | 96 | 2048 | 1 | 1811 | 21.3 ms | 3.9 µs | 5.4 µs | 181 µs (0.8%) | 0 | 13 µs | 2468 | 0 | 0 / 0 |
| maximum | 44.1 | 32 | 8 | 1811 | 0.73 ms | 4.0 µs | 23.5 µs | 237 µs (33%) | 0 | 63 µs | 1068 | 0 | 0 / 0 |
| maximum | 44.1 | 2048 | 8 | 1811 | 46.4 ms | 64.6 µs | 105 µs | 284 µs (0.6%) | 0 | 130 µs | 1010 | 0 | 0 / 0 |
| maximum | 96 | 32 | 8 | 1811 | 0.33 ms | 3.6 µs | 21.0 µs | 231 µs (69%) | 15 | 53 µs | 1052 | 0 | 0 / 0 |
| maximum | 96 | 2048 | 8 | 1811 | 21.3 ms | 30.8 µs | 61.9 µs | 246 µs (1.2%) | 0 | 73 µs | 1075 | 0 | 0 / 0 |

These are 15 of the 32 rows. The full run also covers 44.1/48/96 kHz at
blocks of 32, 128, 512 and 2048 for both patches. Every row it adds lies
within the ranges shown here.

**Headline**

- Mean callback work is at most **1.1% of the block period**, even with 8
  maximum-patch instances at 96 kHz and 32-sample blocks.
- p99 is at most **105 µs**. A single instance stays at 13.7 µs or less.
- **No block ran past its period** in 32 rows of ten minutes, about 23
  million blocks.
- No block overloaded, and no event was late.
- An instance holds **about 1.0–2.5 MiB**, all reserved up front. The
  fixed per-instance arrays are allocated whole, so the first instance also
  counts one-time library setup.
- Memory grew by **0 KiB** over each ten-minute run.
- The process thread never allocates (`EngineRunnerTest`'s heap hook).

**Read the worst column with care.** The worst blocks are 130–330 µs, at
random places in the run, for every patch and block size. A spike whose
size doesn't depend on the workload is the OS or hardware interrupting a
laptop core (DPCs, SMIs), even at time-critical priority. The plug-in's
own work is the mean and p99. Only the 32-sample blocks at 96 kHz, a
333 µs period, saw blocks past half the period: 3 to 15 of 1.8 million.
A host running that setup is exposed to its own scheduling first.

**Not measured here**:
- Live's and REAPER's own audio threads (the host matrix's dropout rows).
- Several instances on parallel threads: each instance is independent,
  with no shared state (`HostSmokeTest` isolation checks).
- The editor's webview: it runs on the main thread, never the audio thread.
