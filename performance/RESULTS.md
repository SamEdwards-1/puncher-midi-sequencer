# Baseline v1: 2026-10-11 developer run

Follow-up: [audio sample-kernel profiling (#269)](AUDIO_KERNELS.md) covers the
supported option matrix and a longer production transfer run. The measured
sample-processing fractions do not justify a Rust port; the pipeline stays as is.

Follow-up: [envelope finalization and bulk transform profiling (#268)](ENVELOPE_FINALIZATION.md)
separates bounded live recording from dense stopped ramp collections and records
the decision to retain synchronous canonical finalization pending a shared edit
transaction boundary.

Source revision: `79da7870390841dc6daf8605b2d6c46eecfaf085` on
`codex/performance-baselines-262`, based on `ad40a62a9f1387f782df565a124ebd996c74a2ef`.
Raw evidence: `baseline-v1-windows-chromium.json` in this directory.

Device: Intel Core i7-10750H at 2.60 GHz (6 cores/12 logical processors),
33,365,452 KiB visible RAM, Windows 11 Pro 10.0.26200. Browser: gstack headless
Chromium 151.0.7922.34, 1280×720, reports 8 hardware threads and 8 GiB device
memory; these browser hints differ from physical hardware. Vite 8.3.3 development
server at `http://localhost:3100/performance.html`, Node 24.21.0, lockfile-resolved
Vitest 4.1.11 and TypeScript 5.9.3. Browser timer resolution is about 0.1 ms;
zeros/small values do not establish absence of work. No CPU throttle configured
by the harness; power mode and other system workloads uncontrolled.

This is **one exploratory run**, not the three quiet alternating A/B runs needed
for migration acceptance. Dependency installation was still unpacking during
throughput/early playback and was stopped during playback. No tests/builds ran
during the matrix; lightweight shell/metadata/lint work did. Other developer
processes on this shared device were not controlled. Repeat on a quiet device
before using these values as regression thresholds.

## Main-thread throughput

Seven repetitions; p95/p99 both select the largest sample, so the range is
reported as median/max rather than an inferred tail distribution.

| Stage | Median ms | Max ms |
| --- | ---: | ---: |
| Parse 65,536 notes + 65,536 CCs | 88.7 | 179.7 |
| Prepare typed columns/indexes | 117.5 | 160.9 |
| Initial import plan | 4.7 | 8.8 |
| Twenty range replans | 42.9 | 71.1 |
| Twenty option replans | 144.1 | 186.2 |
| Full MIDI export, 16 passes | 1003.5 | 1186.0 |
| Capture 65,536 CC samples | 55.8 | 104.9 |
| Finalize recorded take | 14.5 | 28.0 |

The export is a complete 1024-beat sequence. These synchronous spans demonstrate
main-thread blocking in this harness. They do not establish worker/WASM gains,
drag input-to-paint latency or browser scheduling tails. Generation of the input
MIDI fixture is excluded from parse time, but may affect subsequent GC.

## Playback and worker turnaround

Each row is one 30-second foreground window after 2 seconds of warmup. The
number after the kind is points per lane. `turnaround` is RoundStats latency
p95; only three warm round requests occur in static long-step cases, so those
values are essentially observed maxima, not a stable worker tail estimate.

| Case | Tick p95/p99 ms | Max gap ms | Late / stalls | Worker turnaround p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Fast 0 | 0.9 / 1.4 | 154.2 | 12 / 2 | 0.9 |
| Fast 32 | 1.0 / 1.7 | 46.5 | 0 / 0 | 2.9 |
| Fast 256 | 1.3 / 1.8 | 155.4 | 68 / 3 | 2.3 |
| Fast 2048 | 1.1 / 1.7 | 106.0 | 12 / 0 | 1.2 |
| Long 0 | 0.3 / 0.5 | 66.0 | 0 / 0 | 60.0 |
| Long 32 | 0.4 / 0.6 | 212.6 | 129 / 15 | 99.2 |
| Long 256 | 0.4 / 0.5 | 82.0 | 0 / 0 | 106.2 |
| Long 2048 | 0.4 / 0.6 | 94.1 | 0 / 0 | 127.0 |
| Overlap 0 | 1.1 / 1.4 | 330.4 | 64 / 24 | 1.6 |
| Overlap 32 | 1.0 / 1.7 | 57.2 | 0 / 0 | 0.8 |
| Overlap 256 | 1.0 / 1.5 | 69.9 | 0 / 0 | 1.8 |
| Overlap 2048 | 1.2 / 1.6 | 207.6 | 96 / 3 | 2.0 |
| Live long 0 | 0.3 / 0.5 | 59.8 | 0 / 0 | 32.9 |
| Live long 32 | 0.4 / 0.7 | 113.4 | 14 / 0 | 125.2 |
| Live long 256 | 0.6 / 0.7 | 221.1 | 216 / 10 | 173.0 |
| Live long 2048 | 0.4 / 0.8 | 372.4 | 0 / 34 | 1021.2 |

All cases recorded zero budget exhaustion, worker failures and lost jobs. Live
0/32/256 delivered 300 edits; live 2048 delivered only 238 and requested 34
rounds. A low tick duration alone therefore does not establish responsiveness:
worker delay, patch cloning and missed timer deadlines must be investigated.
The non-monotonic gaps/stalls also caution against attributing them solely to
envelope size on this uncontrolled machine. Raw JSON includes cold startup,
post/play/wait distributions, stale/dropped counts and actual window durations.

## Audio worker compute

One fresh worker/case; same 5.2 seconds of audio, 229,320 frames. Stage sums
exclude some progress/teardown/timer overhead. Normalized synthesis includes
both passes. MP3 conversion/encoding children are not added to their parent.

| Stage ms | WAV | WAV normalized | MP3 | MP3 normalized |
| --- | ---: | ---: | ---: | ---: |
| Worker ready (page) | 2368.7 | 1002.8 | 665.2 | 428.9 |
| Request post/transfer (page) | 3.6 | 3.0 | 2.9 | 3.1 |
| Worker total compute | 8748.7 | 20303.9 | 13654.0 | 17818.2 |
| Synth initialization | 137.9 | 565.6 | 188.5 | 200.7 |
| Synthesis + engine timeline | 8587.9 | 19662.8 | 11818.0 | 16536.8 |
| Normalization peak scan | — | 22.6 | — | 22.7 |
| Normalization scaling | — | 6.1 | — | 8.9 |
| WAV fused conversion/encoding | 17.6 | 42.4 | — | — |
| MP3 PCM conversion | — | — | 10.8 | 13.3 |
| MP3 encoding | — | — | 1466.1 | 975.0 |

WAV output was 1,375,964 bytes and MP3 output 126,014 bytes in both normalization
modes. Stereo folding was a no-op. Encoded bytes were discarded in the worker;
sink wait rounded to 0–0.1 ms, not a disk-throughput measurement. Synthesis and
timeline generation dominate this run; the timing difference between format
cases is not evidence of a codec influencing synthesis, given one run and
uncontrolled contention. Normalized/unnormalized ratios require repeated runs.

## Evidence still required for migration acceptance

* Three independent quiet baseline and candidate runs with matched build mode,
  physical device/power settings and output correctness checks.
* Page and audio-worker allocation timelines, sampled JS peak, native/process
  memory and disposal/cancellation retention. Heap endpoints in the JSON are
  available but **are not peak memory**. The installed gstack browser command
  interface exposed no trace/allocation recording command; see BASELINE.md for
  the exact manual capture procedure. This memory gate remains pending.
* Full-app rendering/synth and physical MIDI/audio latency, real export
  transfer/backpressure, disk/Blob writing, paced recording and input-to-paint
  traces. The counting playback sink and discard audio sink deliberately
  isolate computation; their timings cannot answer these UX questions.

No Rust or WASM implementation is benchmarked here. This baseline creates the
fixtures and comparison gates needed to decide whether those changes pay off.

## Validation

* From `app/`: `node ../node_modules/vitest/vitest.mjs run --project quick src/performance/fixtures.test.ts src/audio/renderAudio.test.ts`:
  2 files / 25 tests passed. Includes WAV/MP3 byte parity with profiling enabled
  and two synth initializations for normalized exports (stand-in test synth).
* Root: `node node_modules/typescript/bin/tsc --noEmit -p app/tsconfig.json`:
  passed with local TypeScript 5.9.3.
* Root: `node node_modules/@biomejs/biome/bin/biome lint app/src/performance app/src/audio/AudioProfile.ts app/src/audio/encodeMp3.ts app/src/audio/renderAudio.ts app/src/audio/renderAudio.test.ts`:
  clean; `git diff --check` passed.
* From `app/`: `node ../node_modules/vite/bin/vite.js build`: passed with local
  Vite 8.3.3. First download 758.4 kB / 229.4 kB gzip within existing budgets;
  renderAudio worker 374.38 kB. Standard large-chunk warning remains.
* Browser: all 22 expected records present (16 foreground playback, 4 audio,
  throughput, SoundFont fetch), no console errors. No broad test suite was run.

The initial interrupted `npm ci --ignore-scripts` left missing mdi-react files
and bin shims. Typecheck passed after copying 24 missing files from the primary
checkout's matching mdi-react 9.4.0 package, without modifying that checkout.
An initial `npm run build --workspace app` fell through to unrelated global
Vite 4.0.4 and failed; the explicit local Vite command above is the verified
build. This is recorded so the global fallback is not mistaken for a code
regression or for validation using the intended runtime.
