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
| Host matrix | 44.1 kHz/32 blocks/120 BPM real time; 48 kHz/mixed 7–2048 blocks/97.25 BPM offline, modulation CCs sent; 96 kHz/2048 blocks/tempo ramp 70–180 BPM a block, real time, modulation CCs sent; 48 kHz/1000-1-128 blocks/133.33 BPM real time; 44.1 kHz/1-sample blocks/180 BPM real time (loop and count-in only: every wrap and beat-0 crossing on a block boundary) |
| Scenarios | plain (with host automation of Hold, Sync, Flip, Transpose and Accent where the case has it), host loop (two wraps, inside blocks or on their boundary), seek, count-in through beat 0 |
| Result (2026-10-25) | 548 runs, **265,683 messages, all on the expected sample** (0 one sample off), 0 missing, 0 extra |
| Bytes | exact: status, data1, data2 as the browser's encoders make them (`midi/messages.ts`); the fixture test fails on a fractional velocity or CC value |
| Timing tolerance | none: a message one sample off is matched and counted (so drift reads as drift, not as missing plus extra) and fails its run. A run that expects no message fails too. Expected sample = floor((beat − block PPQ) / beats-per-sample + 1e-4), from the start of the pass. 1e-4 sample absorbs the fixture's 1e-9-beat rounding; one sample is 10–23 µs |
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
The review found the same defect where the wrap or the crossing falls on a
block boundary (the host's next block reports the overshoot); the one-sample
block configuration fails without the second fix (`HostTransport::Plan`).

## Budgets

`plugin/tests/BudgetBench.cpp`: `BudgetBench <fixture> --seconds 600 --baseline`.

**What this measures, and what it doesn't.** It times `EngineRunner::Process`
alone, called by the test harness, not by a DAW.

- Each row is ten minutes of *simulated* audio at 180 BPM: real-time blocks
  (the real-time work budget and overload counters apply) run back to back
  with no waiting, so the whole table takes about 20 s of wall time. Back
  to back keeps the caches warm, which a DAW callback once a period amid
  other work doesn't get; the means are a floor, not a DAW's figure.
- Timing is `QueryPerformanceCounter` around each call: 0.1 µs resolution
  here, so sub-microsecond means are averages of a few ticks.
- The thread runs at time-critical priority, as a DAW's audio thread does.
- Not timed: the VST3 shell around it (IPlug's `ProcessBlock`, parameter
  queues, the host's event list), Live's or REAPER's own audio threads (the
  host matrix's dropout rows and B4), several instances on parallel threads
  (each instance is independent, with no shared state: `HostSmokeTest`
  isolation checks), the editor's webview (main thread only).
- The 8-instance rows process every instance in turn in each block, as one
  audio thread with 8 tracks would. Their times are per block, summed.
- The `no-op` rows (`--baseline`) run the same loop and timer around an
  empty interval: what the OS and the timer alone cost.
- Under CTest, `--quick` gates the means and counters, not the worst block.
- Machine: Intel Core i7-10750H at 2.60 GHz, Windows 11 Pro 26300, Release
  build at the review head of #447.

The dense patch is the parity fixtures' "ties, duplicate times and CCs":
7 steps, 4 voices, ratchets, ties and 4 envelopes a step. The maximum patch
has 64 steps, 4 voices of 16 ratchet-4 dots at 32nd triplets, 4 notes and
4 ramped envelopes a step, and every mod output on.

| Patch | kHz | Block | Inst. | MIDI out/s each | Period | Mean | p99 | Worst | Blocks > ½ period | First block | KiB/instance | Growth over 10 min | Overload / late |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| no-op | 44.1 | 32 | – | – | 0.73 ms | 0.02 µs | 0.1 µs | 27.6 µs (3%) | 0 | – | – | – | – |
| no-op | 48 | 128 | – | – | 2.67 ms | 0.02 µs | 0.1 µs | 27.4 µs (1%) | 0 | – | – | – | – |
| no-op | 96 | 32 | – | – | 0.33 ms | 0.02 µs | 0.1 µs | 33.3 µs (10%) | 0 | – | – | – | – |
| no-op | 96 | 2048 | – | – | 21.3 ms | 0.02 µs | 0.1 µs | 0.1 µs (<1%) | 0 | – | – | – | – |
| dense | 44.1 | 32 | 1 | 271 | 0.73 ms | 0.22 µs | 0.7 µs | 33.4 µs (4%) | 0 | 24.8 µs | 1804 | 0 | 0 / 0 |
| dense | 44.1 | 2048 | 1 | 271 | 46.4 ms | 2.12 µs | 3.2 µs | 30.3 µs (<1%) | 0 | 6.6 µs | 2244 | 0 | 0 / 0 |
| dense | 48 | 128 | 1 | 271 | 2.67 ms | 0.31 µs | 1.1 µs | 28.8 µs (1%) | 0 | 6.6 µs | 1996 | 0 | 0 / 0 |
| dense | 96 | 32 | 1 | 271 | 0.33 ms | 0.21 µs | 0.5 µs | 34.2 µs (10%) | 0 | 9.6 µs | 1976 | 0 | 0 / 0 |
| dense | 96 | 2048 | 1 | 271 | 21.3 ms | 1.10 µs | 2.3 µs | 29.2 µs (<1%) | 0 | 5.7 µs | 1940 | 0 | 0 / 0 |
| dense | 96 | 32 | 8 | 271 | 0.33 ms | 1.70 µs | 5.2 µs | 121.2 µs (36%) | 0 | 26.8 µs | 816 | 0 | 0 / 0 |
| maximum | 44.1 | 32 | 1 | 1811 | 0.73 ms | 0.40 µs | 2.2 µs | 40.8 µs (5%) | 0 | 7.9 µs | 2144 | 0 | 0 / 0 |
| maximum | 48 | 128 | 1 | 1811 | 2.67 ms | 0.63 µs | 2.5 µs | 34.0 µs (1%) | 0 | 8.2 µs | 2536 | 0 | 0 / 0 |
| maximum | 48 | 2048 | 1 | 1811 | 42.7 ms | 5.69 µs | 7.9 µs | 43.6 µs (<1%) | 0 | 15.7 µs | 2584 | 0 | 0 / 0 |
| maximum | 96 | 32 | 1 | 1811 | 0.33 ms | 0.35 µs | 1.8 µs | 42.0 µs (12%) | 0 | 7.4 µs | 2564 | 0 | 0 / 0 |
| maximum | 96 | 2048 | 1 | 1811 | 21.3 ms | 2.98 µs | 5.5 µs | 35.4 µs (<1%) | 0 | 10.1 µs | 2516 | 0 | 0 / 0 |
| maximum | 44.1 | 32 | 8 | 1811 | 0.73 ms | 3.30 µs | 20.2 µs | 87.8 µs (12%) | 0 | 38.9 µs | 1066 | 0 | 0 / 0 |
| maximum | 44.1 | 2048 | 8 | 1811 | 46.4 ms | 49.11 µs | 98.3 µs | 183.9 µs (<1%) | 0 | 86.4 µs | 980 | 0 | 0 / 0 |
| maximum | 96 | 32 | 8 | 1811 | 0.33 ms | 3.28 µs | 18.9 µs | 146.5 µs (44%) | 0 | 44.0 µs | 1000 | 0 | 0 / 0 |
| maximum | 96 | 2048 | 8 | 1811 | 21.3 ms | 30.69 µs | 56.8 µs | 118.1 µs (<1%) | 0 | 79.9 µs | 1018 | 0 | 0 / 0 |

These are 19 of the 44 rows. The full run also covers 44.1/48/96 kHz at
blocks of 32, 128, 512 and 2048 for both patches and the no-op. Every row
it adds lies within the ranges shown here.

**Headline**

- Mean callback work is at most **1.0% of the block period**, even with 8
  maximum-patch instances at 96 kHz and 32-sample blocks.
- p99 is at most **98 µs** (8 maximum instances, 2048-sample blocks). A
  single instance stays at 16 µs or less.
- **No block ran past half its period** in 32 rows of ten simulated
  minutes, about 15 million blocks.
- No block overloaded, and no event was late.
- An instance holds **about 0.8–3.1 MiB**, all reserved up front. The
  fixed per-instance arrays are allocated whole, so the first instance also
  counts one-time library setup.
- Memory grew by **0 KiB** over each ten-minute run.
- The process thread never allocates (`EngineRunnerTest`'s heap hook).

**Read the worst column with care.** A single instance's worst block
(28–52 µs, at random places, for every patch and block size) is the same
size as the no-op's (20–33 µs): an interrupt landing inside the timed call,
not the plug-in's work. The 8-instance rows' worst blocks (63–184 µs) are
above that, but each is a sum of 8 calls, eight times as exposed, and stays
under half the period. The worst column also varies between runs: an
earlier run (the implementer's, at `6434eb7`) on the same laptop saw 130–330 µs worst blocks and 3–15 blocks past half the period at 96 kHz
and 32-sample blocks, with the same means and p99. The plug-in's own work
is the mean and p99.
