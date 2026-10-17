# Version 1 codec measurements

Recorded 2026-10-14 on Node v24.21.0, Windows x64, Intel i7-10750H.
Reproduce from the repository root:

```sh
node packages/core/bench/measure.mjs binary
```

The [runner](measure.mjs) loads the existing TypeScript sources with Vite;
[measureBinary.ts](measureBinary.ts) defines all fixtures and operations. The complete
[measurement JSON](measurements.json) retains sample minima/maxima, iteration
counts and environment metadata. This is one local codec experiment, not a
portable performance threshold or a browser/Rust end-to-end benchmark.

Each operation gets five warmups, then five samples. Each sample averages 100
calls for sparse fixtures and both deltas, three calls for the dense full patch
and dense events. Table times are the median of those five per-call averages,
in milliseconds. Binary timings include bounds/domain validation. JSON uses the
current encodeEngineJSON/decodeEngineJSON adapters plus UTF-8 conversion; JSON
decode does not additionally run the patch schema. Object clone uses Node's
structuredClone. Native browser structured-clone wire bytes are not observable
here; Node v8.serialize byte counts below are a **size surrogate**, not browser
wire bytes, heap usage or postMessage transfer cost.

## Fixtures and bytes

Sparse/dense patches have 64 steps, four notes per step, one CC envelope per
step and respectively 2/256 points per envelope. Only an envelope's existing
point list changes in the delta fixtures, with a checked base revision and a
negative large envelope ID. This matches the data shape of the continuous-edit
handoff; it does not replay a native drag or measure its undo/scheduler behavior.

Event fixtures contain 12/24576 heterogeneous ordered records: noteOff, program,
CC, step, dot and noteOn in repeating emission order. Times include fractional
beats. Every comparison encodes/clones the same typed message object, including
identity and record wrappers; it is not a claim about the exact payload size of
the current production playback object envelope.

| Fixture | Binary bytes | JSON UTF-8 bytes | Node object size surrogate |
| --- | ---: | ---: | ---: |
| Sparse full patch, 64×2 points | 22464 | 24677 | 22397 |
| Dense full patch, 64×256 points | 461376 | 466277 | 466493 |
| Sparse envelope replacement, 2 points | 128 | 223 | 213 |
| Dense envelope replacement, 256 points | 4192 | 7123 | 7152 |
| Sparse events, 12 records | 416 | 1301 | 1184 |
| Dense events, 24576 records | 720960 | 2591507 | 2256982 |

## Codec cost

Inspect validates the entire buffer without constructing hot command/event
object graphs. It still decodes/validates cold patches and snapshots. Object
decode is the compatibility adapter; downstream scheduling can instead read
validated fixed event fields from borrowed DataViews.

| Fixture | Binary encode | Binary object decode | Binary inspect | JSON encode | JSON decode | Object clone |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sparse full patch | 0.705 | 0.446 | 0.453 | 0.294 | 0.176 | 0.374 |
| Dense full patch | 14.298 | 12.720 | 10.799 | 6.722 | 3.833 | 10.324 |
| Sparse envelope replacement | 0.006 | 0.002 | 0.002 | 0.004 | 0.002 | 0.004 |
| Dense envelope replacement | 0.048 | 0.019 | 0.033 | 0.103 | 0.058 | 0.151 |
| Sparse events | 0.029 | 0.018 | 0.017 | 0.017 | 0.019 | 0.027 |
| Dense events | 15.775 | 15.653 | 9.062 | 29.532 | 22.151 | 46.235 |

The dense full-patch binary encoder is slower than JSON here, with very little
byte reduction. A generic cold binary format alone must not replace every raw
mousemove with another full-patch conversion and be called a performance fix.
The typed envelope replacement is 4192 bytes versus 461376 for the full patch,
and has much lower conversion cost when the correct resident base patch exists.
It still requires bounded admission, final-state delivery, command barriers,
revision validation and stale-reply protection.

Dense event records use about 72% fewer bytes than this JSON equivalent, and
inspect costs less than either object decode in this run. Sparse timings are
small and do not demonstrate a universal binary speedup. The committed v1
format prioritizes a tested shared contract; future cold-data optimization must
retain its versioning, bounds and golden semantics.

The real transport work must additionally measure synchronous send duration,
queue depth, revision invalidation, worker round trips, scheduler stalls/late
events and main-thread frames during a synthetic 8 ms edit stream. Preserve
mouseup/cancel final state and one undo entry per gesture. These numbers exclude
WASM memory copies, Rust conversion/compute, browser scheduling, physical MIDI,
synth DSP, native pointer input latency, styling and animation. They do not
establish that #336, #334 or #333 is fixed.
