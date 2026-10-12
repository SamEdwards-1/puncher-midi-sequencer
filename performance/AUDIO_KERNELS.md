# Audio sample kernels (#269): retain the current pipeline

Base: `439daf323abaa6bfe507229704c861795b142153`. No production code, Rust
prototype, codec dependency or engine backend is changed. This extends #262's
component measurements with a bounded option matrix and one longer production
transfer run. No sample kernel accounts for enough elapsed work here to justify
a Rust/WASM boundary. Synthesis plus timeline generation dominates; preserving
the SoundFont synth is part of the issue scope.

## Method and limits

The development-only `app/src/performance/audioProfile.ts` uses the existing
profiling worker and opt-in production chunk timers. Each case has one fresh
worker and one observation, on the shared Windows 11 / i7-10750H developer
machine, Balanced power, Node 24.21.0, pnpm 12.11.2, Vite development server and
headless Chromium 151.0.7922.34. Other processes are uncontrolled; no CPU
throttling is configured. No tests or builds ran during measurements.

The deterministic fixture is `playbackFixture('fast', 32)`, seed 17, accent 20,
modulation CCs enabled, tempo 400, 64 short steps, four voices and the pinned
39,900,972-byte MuseScore General SF3 from BASELINE.md. Four passes plus a
two-second tail produce 5.2 seconds of audio. The longer case uses 32 passes
and the same tail, producing 27.6 seconds. This is longer than the baseline,
not evidence about hour-long exports or physical audio latency.

Cases cover both supported sample rates, mono/stereo, plain/two-pass normalized
renders, all three WAV depths and all four MP3 bitrates without a Cartesian
matrix. Options vary together: these observations do not isolate rate, channel,
depth, bitrate or normalization effects. They are bottleneck evidence, not an
A/B speedup or a regression threshold. Raw samples are the eight
`audio-profile-269-case*.json` files plus
`audio-profile-269-long-production.json`.

`worker` measures renderAudio wall time with output discarded inside its worker.
`roundtrip` includes worker startup/module load, patch clone, SoundFont transfer,
rendering and final reply; SoundFont fetch is separate. Fresh worker readiness
was 165–243 ms, synchronous posting 1.7–2.9 ms, and fetch 229–408 ms in these
observations. Encoder initialization includes lazy module loading/construction:
MP3 22.8–64.3 ms, WAV 0–0.1 ms. These are local cached-development costs,
not cold-network or candidate-WASM initialization measurements.

## Component and total measurements

All values are milliseconds, rounded for readability. Mono folding is
`sampleConversion`; stereo takes a pass-through branch. Normalized stage
totals include both synth passes and both mono folds. Synthesis includes engine
events/timeline iteration, dispatch and synth processing; this timer cannot
attribute time to the synth alone or establish a Rust engine benefit.

| Case | Format/options | Worker / roundtrip | Synth + timeline | Peak / scale | Mono | WAV fused | MP3 PCM / codec |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | WAV 44.1k stereo 16 plain | 2975 / 3228 | 2895.7 | — | 0 | 8.2 | — |
| 1 | WAV 48k mono 24 normalized | 7226.9 / 7446.8 | 7081.1 | 9.2 / 2.4 | 4.0 | 7.6 | — |
| 2 | WAV 48k stereo float32 plain | 3490 / 3663.9 | 3422.7 | — | 0.1 | 5.3 | — |
| 3 | MP3 44.1k stereo 128 plain | 3649.2 / 3827 | 3042.2 | — | 0 | — | 6.7 / 480.3 |
| 4 | MP3 48k mono 192 normalized | 7302.5 / 7480.5 | 6877.1 | 8.0 / 2.0 | 7.6 | — | 3.3 / 255.7 |
| 5 | MP3 44.1k stereo 256 plain | 3995.2 / 4177.2 | 3416.3 | — | 0.1 | — | 7.1 / 488.0 |
| 6 | MP3 48k mono 320 normalized | 6871.5 / 7068.4 | 6468.2 | 7.2 / 1.9 | 3.3 | — | 3.1 / 255.3 |
| 7 | WAV 44.1k stereo 24 plain, 32 passes | 23970.2 / 24203.3 | 23842.1 | — | 0 | 56.3 | — |

WAV PCM clipping/rounding, interleaving and byte writing are one fused loop,
reported together rather than splitting or estimating components. MP3 PCM and
codec times are children of `mp3ConversionAndEncoding`; never add the parent
again. Synth initialization totals are 49.9–121.0 ms; unlisted finish, progress,
teardown and clock overhead explain residual time. Near-zero values are below
useful timer resolution, not absence of work.

The #262 baseline observed approximately 8.75/20.3 seconds for plain/normalized
WAV and 13.65/17.8 seconds for MP3, including MP3 encoding around 1–1.5 seconds
and PCM around 10 ms. Absolute times differ substantially on this uncontrolled
device. There is no implementation change or paired comparison establishing a
speedup. Both investigations identify a small sample-conversion fraction and
expensive synthesis/timeline work.

## Production transfer and memory bounds

The actual `workerAudioRenderer` separately rendered case 7 in 21,531.1 ms,
delivering 7,303,004 bytes in 20 pieces, largest 393,726 bytes, and 101 progress
callbacks. Byte count matches the profiling run's output. This uses the real
transferred-piece/acknowledgment protocol and awaited page discard sink, not
disk writing or Blob retention. The separate profile/production runs are not
paired A/B: the smaller production time cannot quantify transfer overhead or
be claimed as a speedup. Neither run independently proves byte parity.

Existing code bounds the synth buffers to two `(CHUNK + BLOCK)` Float32Arrays
(525,312 bytes at CHUNK=65,536, BLOCK=128). It awaits the sink before reuse.
WAV output chunks contain at most CHUNK+BLOCK frames, and production permits
at most four unacknowledged output pieces. Stereo 24-bit output is consequently
bounded around 1.58 MB of unwritten bytes, excluding other allocations. MP3
reuses per-channel Int16 scratch arrays and retains its codec's own state.
Normalization synthesizes twice rather than retaining the full first pass.
These are source-derived buffer bounds, not measured process memory peaks.

Native synth/SoundFont/codec storage, worker-inclusive peak and retained memory,
allocation timelines, Blob/download and slow-disk backpressure latency remain
unmeasured. The production run's sink discards promptly and does not demonstrate
a slow destination's memory peak. Use BASELINE.md's manual allocation/process
procedure before making that claim. Existing streaming and cancellation tests
remain the correctness evidence; no transport or cancellation code changed.

## Decision

Keep TypeScript sample kernels. WAV's fused loop is 0.11–0.28% of short worker
time and 0.23% in the longer case. Individual peak, scale, folding and MP3 PCM
stages are similarly small. Even deleting these costs cannot materially improve
the measured end-to-end export; a WASM port must also pay initialization, bundle
download, whole-chunk copy and result-copy costs while preserving reusable
buffers. Those candidate costs are not measured because no prototype is
justified; do not claim a measured Rust loss or win.

MP3 encoding is a larger 3.5–13.2% fraction. Perfectly eliminating the largest
observed fraction gives only about 15% throughput improvement before other
costs. Replacing the third-party encoder is a separate dependency, licensing,
quality and compatibility decision, not a sample-kernel port. Preserve its lazy
loading; WAV continues to avoid loading LAME. Any future Rust evaluation must
run in the HIGH lane and include chunk-copy/init/bundle/memory and numerical
clipping/rounding/interleaving parity. This profiling decision closes #269
without changing the implementation or treating the deferred synth rewrite as
part of it.

## Reproduce

Start the app dev configuration on a free port, open `/performance.html` in a
separate tab, and call each case separately while no tests/builds run:

```js
const { measureAudioCase } = await import('/src/performance/audioProfile.ts')
await measureAudioCase(0) // cases 0–7; save each returned JSON
await measureAudioCase(7, true) // actual production worker/transfer, discard sink
```

Do not import this harness into the published app. It introduces no production
runtime graph, UI, worker or bundle-budget change.
