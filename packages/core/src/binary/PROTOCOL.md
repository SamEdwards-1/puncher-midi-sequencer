# Binary engine protocol, version 1

Status: foundation for #339–#342. The TypeScript implementation is exported by
`@midiseq/core` from `src/binary`. This change does not select a new transport,
change either engine default, or change playback behavior. Keep TypeScript as the
default and keep `VITE_PLAYBACK_ENGINE=wasm` and `VITE_BATCH_ENGINE=wasm`
independent. Engines remain resident off the main thread.

## Representation and validation

One independently owned ArrayBuffer is one message. All integers and IEEE-754
binary64 numbers use little endian. Header and record starts are aligned to
eight bytes. Fields inside a payload are packed, potentially unaligned; Rust
must use byte reads / `from_le_bytes`, never dereference an aligned struct cast.
No native pointer, usize, Rust enum representation, JSON text or sentinel string
is part of the wire. The maximum complete message is 32 MiB.

The 64-byte header is:

| Offset | Type | Meaning |
| --- | --- | --- |
| 0 | u32 | 0x4251534d, bytes `MSQB` |
| 4 | u16 | version, exactly 1 |
| 6 | u16 | message kind: 1 commands, 2 results, 3 error |
| 8 | u32 | complete byte length, including header, record prefixes and padding |
| 12 | u32 | record count, maximum 131072 |
| 16 | f64 | sequence |
| 24 | f64 | patch revision |
| 32 | f64 | playback run |
| 40 | f64 | job, or -1 for null |
| 48 | f64 | engine handle, or -1 for null |
| 56 | 8 bytes | reserved, all zero |

Sequence, revision, run, job and handle are integral JS-safe numbers in
[0, 9007199254740991]. These identity fields reject non-finite and unsafe
values. They are f64 on the wire so adapters cannot silently truncate them to
u32. Rust may use checked u64 conversion after validation. Job zero and handle
zero differ from null. Ordinary payload numbers have their own rules below.

Each record has `tag:u16, flags:u16=0, payloadBytes:u32`, then exactly that many
payload bytes, then 0–7 zero bytes to align the next record/message end to eight.
The prefix and padding are excluded from payloadBytes. Empty records still have
an eight-byte prefix. Count and total length must agree exactly; trailing bytes,
nonzero padding/flags/reserved bytes, unknown tags, tags in the wrong message
kind, unsupported versions and invalid enum values are errors.

`decodeBinaryMessage` validates and materializes the complete message before
returning. `inspectBinaryMessage` validates the complete message without making
hot event/command object graphs. Its `forEachRecord` exposes borrowed DataViews
only after a complete validation pass; it then walks record boundaries only and
does not re-decode payloads, so the view type is an interface that only
`inspectBinaryMessage` can produce. `decodeBinaryRecord` is an optional
adapter for a consumer that still wants individual objects. A view requires
exclusive source ownership: do not mutate or transfer its source during use
(a detached source still raises `BinaryProtocolError`). `encodeBinaryMessage`
accepts an advisory `capacityHint` (for example the previous message's
`byteLength`) to presize the writer; it never changes the output bytes.
Offset Uint8Array subviews are supported; SharedArrayBuffer and resizable buffers
are rejected. Detached/invalid buffers produce `BinaryProtocolError`, not a
native RangeError. Decode never changes engine state.

Validate the entire buffer, including cold record schemas, before executing its
first command. A malformed final record must not apply a valid earlier command.
Semantic errors (unknown engine, stale revision) are separate from structural
errors: stop at the failing record, report its index; earlier successful commands
remain applied. Do not retry an entire partially applied semantic batch.

## Typed command records (message kind 1)

Fields below are in wire order. `bool` is u8 0/1. `step?` is u8 0–63 with 255
meaning null. `f64?` is `present:bool, value:f64`; absent has a canonical +0
value. `dots4` is four u8 values, one per voice. Finite means no NaN/infinities.
No timing field or arbitrary envelope identity uses f32.

| Tag | Command | Payload |
| --- | --- | --- |
| 1 | create | cold value object `{patch, options}` |
| 2 | patch | cold value object `{patch}` |
| 3 | controls | fields described below, 12 bytes |
| 4 | queue | step:step? |
| 5 | start | beat:f64 finite, from:step? |
| 6 | pause | empty |
| 7 | resume | empty |
| 8 | stop | beat:f64 finite |
| 9 | render | horizon beat:f64, budget:u32 |
| 10 | window | now, anchorTime, anchorBeat, tempo, lookaheadMs: five f64; budget:u32 |
| 11 | snapshot | empty |
| 12 | restore | cold value object `{snapshot}` |
| 13 | dispose | empty |
| 14 | preview | cold value object described below |
| 15 | export | cold value object described below |
| 16 | continue | budget:u32 |
| 17 | cancel | empty |
| 18 | envelopePoints | baseRevision:f64 safe identity, step:u8, envelopeId:f64 integer, count:u32, count pairs of time:f64/value:f64 |

Controls are `flags:u8, actionPresence:u8, actionValues:u8, voice:u8, accent:f64`.
Flag bits 0/1/2 mean the actions object, selected voice, accent amount are present.
Action masks use bits 0 hold, 1 sync, 2 flip, 3 transpose. An absent action
differs from false. Values must be a subset of presence. Unused mask bits, absent
voice and absent accent must be zero. Present voice is 0–3, present accent finite.
An explicitly empty actions object survives round trip.

Render's horizon permits numeric runtime sentinels, including NaN and infinities,
as the current lossless engine boundary does. Budget is u32, including zero:
zero yields a continuation without unbounded work. Worker window times and
anchor beat are finite, tempo positive, lookahead nonnegative. Times remain in
the page's performance.now() domain; the worker never invents an offset.

Patch is a full replacement, preserving runtime/cursor state as setPatch does
today. Create options are EngineOptions; absent seed/accent/from retain current
defaults. Explicit seed numbers, including non-finite values, remain f64 on the
wire; the engine adapter applies the existing ECMAScript ToUint32 RNG seeding
semantics (NaN/infinities become zero). This seed normalization must not be used
for beats or IDs. The decoder preserves optional fields and extension data, and checks
the patch schema without rewriting the returned patch. This is a transport
contract, not a saved-file migration entry point.

The known Rust-consumed `rhythms` and `presets` extensions are validated too.
`rhythms` has four voice rows, each with 64 null entries or objects containing
`patternLength` (integer 1–16) and `pattern` (16 canonical PatternStepJSON dots).
`presets` has four null entries or objects containing MIDI `cc`, a nonempty
`dots` range of null entries or 16 canonical dots, and 64 positive finite
`loops` beat lengths. The global value/byte limits bound these arrays; loop
lengths are not capped to envelope point time. Both fields may be omitted.
Other unknown extension metadata stays opaque and is preserved. An adapter
must validate any additional fields it consumes before applying commands.

EnvelopePoints is a compact replacement of one existing envelope's entire ordered
point list, never a lossy coordinate increment. IDs are finite integral f64
values, **not** i32/i64/usize: the current schema permits negative and very large
integers, including 1e100. Match using JS `String(id)` identity. If the ID is
missing or ambiguous (duplicate IDs), report a semantic revision error and
request a full patch instead of choosing silently. Equal point times preserve
their order; decreasing times are malformed. Time is within the core's
MAX_PACE_BEATS, value is an integer 0–127. Empty points are valid. Check
baseRevision against the resident patch revision immediately before applying;
a successful replacement adopts the envelope header's revision. Multiple changes
must carry the revision they actually depend on. A stale delta never changes the
patch. This provides a format for #336; gesture sampling/coalescing and undo
scheduling are outside this protocol change.

Preview value fields: `mode: "round"|"step"|"events", budget:u32`, optional
`patch, from:EngineSnapshot, step, accentAmount`. Round needs from; step/events
need step. Omitted patch means the worker's resident patch at the stated revision,
not the last response's patch. On a fresh worker it is a semantic error.
Export fields: required `patch, options:MidiExportOptions, budget:u32`, optional
`step, from:EngineSnapshot`. Options preserve voices, CC selections, layout,
passes, seed, accent and modulationCCs. A preview/export request initializes a
job; continue resumes that job, cancel discards it. Both identify it with the same
run/job/revision tuple. These are bounded engine-backed operations, never a
main-thread rendering fallback.

## Typed result records (message kind 2)

Ordered heterogeneous events are individual records. Never group by event type
or sort equal beats; a note-off, program change and note-on at one beat must retain
engine emission order. A consumer can stream these typed fields into its existing
MIDI/display adapters without decoding any patch or snapshot.

| Tag | Result | Payload, in order |
| --- | --- | --- |
| 32 | noteOn event | beat:f64, voice:u8, note:f64, velocity:f64, channel:u8 |
| 33 | noteOff event | beat:f64, voice:u8, note:f64, channel:u8 |
| 34 | program event | beat:f64, voice:u8, channel:u8, program:u8 |
| 35 | cc event | beat:f64, cc:u8, value:f64, channel:u8, output:u8, source:u8 |
| 36 | step event | beat:f64, position:u8, step:u8, voiceDots:dots4 |
| 37 | dot event | beat:f64, voice:u8, dot:u32 |
| 40 | status | position:u8, isStarted:bool, nextStepBeat:f64 |
| 41 | rendered | done:bool, beat:f64, spent:u32, toBeat:f64?, ms:f64? |
| 42 | snapshot | cold value object `{snapshot}` |
| 43 | round | cold value object `{beat, step: number|null, from:EngineSnapshot}` |
| 44 | previewNote | voice:u8, note:f64, velocity:f64, dot:u32, start:f64, end:f64 |
| 45 | previewDot | voice:u8, dot:u32, start:f64 |
| 46 | collision | note/start/end: three f64, count:u32, count pairs of voice:u8/dot:u32 |
| 47 | previewStatus | done:bool, voiceDots:dots4, ms:f64 |
| 48 | bytes | count:u32 followed by exactly count raw bytes |
| 49 | ready | backend:u8 (0 TypeScript, 1 WASM), ms:f64 |
| 50 | created | engine:f64 safe identity |

Voice is 0–3, channel 1–16, positions/steps 0–63, program/CC 0–127. Event beats,
pitches, velocities and CC values are finite f64, preserving fractional values
rather than silently narrowing to MIDI bytes. Output codes are 0 all, 1 voice 0,
2 voice 1, 3 voice 2, 4 voice 3. Source codes are 0 step, 1 modulation, 2 mod.
Preview notes/dots/collisions preserve their original ordering and fractional
start/end values. ms is finite/nonnegative. nextStepBeat and rendered beat may
contain non-finite runtime sentinels; optional toBeat permits all f64 values.

Rendered describes EngineRender: done false means the budget ended before all
work through the requested horizon; spent is the ticks consumed. Reissue render
with the **same horizon** and fresh budget until done. Do not advance a horizon
or publish a completed preview from a partial result. Worker playback adds
toBeat/ms and round records. Events emitted before continuation remain ordered
before the next response's events. Preview/export uses the same rule with
previewStatus/continue, preserving partial accumulators in the job. A complete
export returns bytes; chunk ordering uses consecutive sequence numbers and a
matching job. A portable snapshot (42) can checkpoint the engine for another
worker; a worker-local job token alone cannot cross worker boundaries.

Created returns the new handle in its record. The response header still echoes
the request's handle (usually null), allowing exact request acknowledgement.
Subsequent requests put the returned handle in their header.

## Cold values: full patches, options and portable snapshots

Values are recursive, prefixed by a one-byte tag:

| Tag | Value | Following bytes |
| --- | --- | --- |
| 0 | null | none |
| 1 | false | none |
| 2 | true | none |
| 3 | number | f64 |
| 4 | string | codeUnitCount:u32, then UTF-16LE u16 code units |
| 5 | array | itemCount:u32, then that many values |
| 6 | object | entryCount:u32, then key/value entries |
| 7 | bytes | byteCount:u32, then raw bytes |
| 8 | undefined | none |

A key is `dictionaryId:u16`, followed by a value. ID zero instead adds a
length-prefixed UTF-16LE literal key before the value. IDs 1–116 are exactly the
ordered `keys` array in `packages/core/src/binary/fixtures/v1.json` and
BINARY_KEYS. Changing an existing index requires a new protocol version.
Keys are sorted lexically by unsigned UTF-16 code units. Duplicate/unordered
keys, unknown dictionary IDs and `__proto__`/`constructor`/`prototype` keys
are malformed. Literal extensions allow the enginePatch rhythms/presets data
and exact snapshot sent-map keys without a second JSON representation.

Strings preserve embedded NUL, astral characters and lone surrogate code units.
A Rust decoder must retain UTF-16 where Rust String cannot represent a lone
surrogate; do not replace it with U+FFFD. Ordinary enum strings are ASCII. Engine
metadata names can remain opaque UTF-16. String limits are measured in bytes
(two per code unit), not UTF-8 or characters.

All JS numbers are f64, including -0, signed infinities and NaN. Encoders emit a
canonical quiet NaN `000000000000f87f`; decoders accept any NaN payload as NaN.
JS NaN payload/sign bits are not semantic state. Literal "#NaN", "#Infinity" and
"#-Infinity" strings stay strings. There is no reserved numeric sentinel for
ordinary values. Null and undefined have distinct tags.

Envelope id values preserve the original IEEE-754 number exactly, even beyond
the safe integer range, when the current schema accepts the integral number.
Never convert IDs through i64 or decimal JSON. The runtime sent map preserves
its **literal string keys**: e.g. -1 -> "-1", 1099511627776 ->
"1099511627776", 1e100 -> "1e+100". Rust envelope lookups must use ECMAScript
Number::toString spelling (including exponent thresholds/signs), or an
equivalent identity adapter that round trips these exact keys. Rust's default
f64 formatting is not that adapter. Fixtures include both ID values and keys.

EngineSnapshot carries all of EngineRuntime (64 jump counters, four voice
runtimes each with 16 condition counters, active notes, cursor/shuffle state,
program state, envelope timing and sent map), RNG u32 state, navigationDirection,
all four action states and selectedVoice. Null cursor/program/activeNote/queued/
envelope/lastPlayed remain null. Runtime beat/note/sent values retain supported
non-finite values. Restoring with the same patch/accent must produce identical
subsequent render events; tests check this, not just object equality. Patches
and accent remain separate from snapshots, matching today's EngineSnapshot.

## Ordering, revisions, errors and backpressure

Sequence is strictly increasing by one per connection, starting at one; zero is
reserved for unsolicited ready/unattributable error messages. Reset only on a
fresh worker/session; fail before safe-integer exhaustion instead of wrapping.
Rust calls may use their own local sequence stream; a worker adapter explicitly
maps it back to the outer sequence and echoes the other request identity fields.
The codec validates identity representation; consumers enforce monotonicity and
revision/run/job/engine relationships against resident state.

Revision labels the patch state used for work. Run changes when transport is
restarted/reset so responses from an earlier run cannot schedule events.
Job identifies preview/export/round work, independently of run/revision.
Responses echo all request identities, even if no longer current. A stale valid
response releases its original send credit but is never scheduled/published.
Gesture mouseup and cancel/revert must publish their final state before the next
barrier; cancelling must not let an older queued point edit reappear. Undo history
stays in the gesture/action layer: one undo entry per gesture, independently of
how many wire updates were emitted. Immutable undo snapshots need no protocol
serialization on each history push. These are integration obligations for #336
and #340, not gesture scheduling implemented by this codec.

Control and transport commands are barriers: preserve their relative order with
patches and renders. Coalescing may replace an unsent full patch only across no
barrier; never discard a final edit or turn a dependent delta into a full patch
without an explicit materialization step.

Error messages (header kind 3) contain exactly one tag-63 record:
`code:u8, record:f64, message:tagged-string`. Record is -1 for null or u32 failing
record index. Codes, in order: 0 malformed, 1 version, 2 limit, 3 sequence,
4 revision, 5 stale, 6 engine, 7 cancelled, 8 internal. Strings are bounded like
other strings. A structurally valid request gets its identities echoed.
An unreadable header uses sequence/revision/run zero, job/engine null. Report
unsupported version without decoding/dispatching its records. Do not send a
fallback command through the old engine after a partial semantic failure.
`BinaryProtocolError.code` distinguishes local malformed/version/limit failures;
the session produces state-dependent errors. Errors must not include raw payloads.

Bounds are per message: 32 MiB bytes, 131072 records, 1048576 total values plus
records plus typed variable items, maximum nesting 64, maximum string/key 1 MiB.
Check counts against remaining bytes before allocating and add lengths using
checked arithmetic in Rust. The TypeScript builder grows only within its ceiling
and returns an exact-size copy; failed encoding returns no partial message.
Large patches must be rejected/reported, not silently truncated. Fixed records
need no allocation based on untrusted internal counts.

Use BinaryTransferWindow or equivalent accounting: at most two buffers in
flight, at most 64 MiB of outstanding encoded buffers. Reserve credit using the
validated header **before** postMessage; release only on an exact identity
acknowledgement, including stale work, or reset on worker termination. The helper
retains byte lengths/identities and never detached buffers. A send exception must
release its reservation. Before encoding pending edits/jobs, keep only the latest
unsent full patch per barrier segment and one pending preview per lane; do not
build an unbounded queue of 32 MiB buffers. Admission/backpressure policy belongs
to the worker clients in #340–#342; this foundation does not install a new queue.

postMessage(buffer, [buffer]) transfers ownership: sender views are invalid as
soon as posting succeeds. Do not cache/reuse them, read their byteLength as a
credit counter, transfer one buffer twice, or put them in an undo snapshot.
Decoded cold structures and exported bytes are independent copies. A result
consumer must finish using borrowed views before transferring/recycling its
received buffer. Recycling is not part of v1: it needs a future explicit
acknowledgement/ownership protocol.

## Worker/WASM relationship and #339 handoff

Header, engine command subset, events, status, snapshots, errors and cold values
are shared byte-for-byte. WASM consumes create/patch/controls/queue/start/stop/
render/snapshot/restore/dispose and eventually envelopePoints. Worker-only
window/pause/resume/preview/export/continue/cancel records need adapters:
the worker maintains wall-time mapping, transport pause state, job accumulators,
preview collision preparation and MIDI file creation. Rust must reject worker-only
records before applying any commands. Rhythm/precomputed preset expansion
remains in the worker's existing enginePatch adapter; its extra fields use the
same cold codec. No import/sample-kernel messages are included.

WebAssembly linear memory cannot be transferred. The worker allocates Rust input
storage, copies the owned incoming bytes once into a fresh memory view, invokes
with pointer+length, then reacquires memory views after any invocation/allocation
that can grow memory. Rust returns pointer+length for a complete binary result.
Validate both against current memory bounds using checked addition. Copy the
result into an ordinary standalone ArrayBuffer before freeing/reusing Rust
storage or transferring it. Never transfer memory.buffer, return a borrowed
linear-memory slice to another thread, or retain a pre-growth view. Input
allocation is freed exactly once on all success/error paths. Response lifetime
ends at the next invocation unless the ABI explicitly grants a longer one.
These required copies must be included in later end-to-end measurements.

#339 must consume the committed v1.json vectors in native Rust tests and compare
encoded bytes and decoded semantics. A fixture's optional `repeat` count expands
its ordered `message.records` seed that many times; absent means one. Its hex
always contains the full encoded packet, including the expanded header count.
The dense vector contains 6144 heterogeneous ordered event records. Do not
generate expectations from Rust's own codec. The independent Python writer is a readable fixture authoring aid;
the versioned JSON is the cross-language contract. Decode and re-encode the
canonical fixtures, cover malformed prefixes/lengths/padding/values, and replay
snapshot continuations. Canonical fixtures contain one NaN representation; other
NaN payloads need only compare semantic NaN.

## Measurements

See [bench/MEASUREMENTS.md](../../bench/MEASUREMENTS.md) for payload sizes and Node codec timings.
Run `node packages/core/bench/measure.mjs binary` for the reproducible sparse/dense
comparison. These measure codecs alone; they are not browser transfer times,
Rust invocation times, scheduler benchmarks, or the historical 116 ms baseline.
Fewer bytes alone cannot establish that continuous editing is fixed: later
same-device production tests must measure synchronous send duration, queue depth,
revision invalidation, stale replies, scheduler progress/stalls and late events
during an 8 ms synthetic edit stream. The 64×2/64×256 point fixtures exercise
that data shape; a Node codec test does not measure native pointer latency.
Playback styling/animation and offscreen drawing have separate bottlenecks in
#334/#333; this protocol makes no claim to resolve them. Local profiling captures
are handoff evidence, not portable benchmark results.

## Implemented ABI 2 extensions (#339)

See [../wasm/BINARY_ABI.md](../wasm/BINARY_ABI.md) for the implemented native ABI,
atomic rollback, bounded render continuation and API handoff. Packet version 1
is unchanged. Negotiated WASM-only tags 19/runtimeCreate and 20/runtimePatch use
the cold value shape of create/patch with explicit resident-runtime validation;
tag 21/scalarPatch is fixed baseRevision:f64, voice:u8 (255 root), field:u8,
value:f64. Field indexes are defined by BINARY_SCALAR_FIELDS. These extensions
are rejected by default worker ingress. Selecting receiver wasm also enforces
an engine-command allowlist; worker-only job/transport records never execute in
Rust. Full binary snapshots remain portable continuation data between workers.

## Saved incremental extensions (#340)

Tag 22/savedScalarPatch shares tag 21's fixed payload (baseRevision:f64,
voice:u8, field:u8, value:f64), with canonical saved-field bounds. It is accepted
by strict worker and WASM receivers; runtime-only tag 21 remains worker-rejected.
Tag 23/patchDelta contains baseRevision and 1..64 ordered targeted changes in the
cold value codec. Changed root/voice/modOut/step fields and complete affected
envelope lists are validated before execution. Unknown changed fields reject.
Point replacement retains fixed tag 18. Targets and derived dependencies require
resident preflight; revisions and later point IDs are checked against the entire
projected batch before mutation. Native rollback moves changed fields rather
than cloning the resident patch. Four independently written playback-v1 vectors
cover these extensions, dense point data and a resident export without patch.

Export's cold worker command may omit patch when its receiver already owns the
matching patch/session/revision. A cold receiver must reject/resync missing state.
A present patch is always strictly validated. WASM Session rejects export either
way; formatting and job lifecycle belong to worker adapters.

See performance/playback/PLAYBACK_INGRESS.md for admission, ordering and recovery.

## Cold writer implementation

Numeric cold values reserve their tag and canonical IEEE754 value together.
Already ordered object keys skip a redundant sort; arbitrary keys retain the
same UTF-16 canonical ordering. Every property is read once during writing.
Schema checks, depth/item/byte limits, unknown-field behavior, parser validation
and ownership remain unchanged. Wire version/dictionary/goldens are unchanged.
See [encoderBench/README.md](../../bench/encoderBench/README.md) for measured partial cold
mitigation and remaining schema/export snapshot costs. This does not clear #343.
