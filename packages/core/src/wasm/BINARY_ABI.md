# Binary Rust/WASM ABI 2

Current state of the native engine boundary. The exported `abi_version()` is
**2**; the MSQB packet header stays at version **1** (PROTOCOL.md owns the
packet layout). An ABI 1 module fails initialization explicitly. TypeScript is
the default engine; `VITE_PLAYBACK_ENGINE` and `VITE_BATCH_ENGINE` are
independent opt-ins. The history of how this got here is at the end.

The wire numbers (tags, error codes, IO statuses, scalar fields, header
offsets) are named once per side: `engine-wasm/src/binary/wire.rs` in Rust,
`HEADER_OFFSET` / `BINARY_ERRORS` / `BINARY_SCALAR_FIELDS` / `NULL_U8` in
`core/src/binary`. They are frozen for v1.

## Entry points and ownership

| Export | Contract |
| --- | --- |
| `alloc(len) -> pointer` | Registered zero-filled input, 1 byte–32 MiB per allocation, at most 64 MiB combined registered input and reserved IO capacity; zero signals refusal. |
| `invoke(pointer, len) -> pointer` | Validates an exact registered input allocation, executes one ordered MSQB command batch, returns a borrowed result/error packet. |
| `response_len() -> len` | Length of the most recent response. |
| `dealloc(pointer, len) -> 0/1` | Frees only an exact live pair; wrong length, unknown pointer and double free return zero without dereferencing. |
| `reserve_io(input, output) -> status` | Configures retained per-module input and response storage while idle (see Reserved boundary IO). |
| `input_ptr()`, `invoke_reserved(len) -> status` | Reserved input and its invocation. |
| `response_ptr()`, `release_io() -> status` | The published reserved response; idempotent idle release. |
| `invoke_json_debug(pointer, len)` | Feature `json-debug` only: diagnostic/comparison surface. No facade operation calls it. |

Input stays owned by the caller until deallocation. Response storage belongs to
the module and expires at the next invocation (including a debug invocation),
reserve or release; allocating or freeing legacy inputs does not invalidate it.
The TS adapter copies input into linear memory, invokes, reacquires the memory
buffer, validates bounds and copies output into an ordinary owned ArrayBuffer.
It never transfers linear memory or keeps pre-growth views. WASM pages are a
high-water mark; freeing allocation records need not shrink memory.

`WasmRuntime.batch(commands, identity)` is the object API: it validates and
materializes the whole response in one shared-codec pass. `batchBuffer(commands,
identity)` returns the owned, fully inspected result packet with no
materialized event graph; consume it with `inspectBinaryMessage(...,
{receiver: "wasm"})` and record DataViews. `WasmEngine.applyBatch(commands,
revision)` is the resident single-handle facade, and `applyBatchBuffer` its
owned-packet twin (see Owned result bridge). Handles are monotonically
allocated u32s, never reused; exhaustion is explicit.

Patch ingress uses the current modulation target schema for both saved and
runtime patches. Sequencer automation accepts only `pace`, `maxNotesPerStep`
and `syncVoices`; navigation, scale and transpose remain base patch settings.
Older patch files drop their retired automation in the TypeScript file migration
before reaching this ABI.

## Reserved boundary IO

`reserve_io(inputBytes, outputBytes)` configures retained input and
response-writer storage while idle; `invoke_reserved(inputLength)` runs the
same validated ABI 2 transaction; `response_ptr()` / `response_len()` expose
only a completed borrowed packet; `release_io()` frees the reservation.

| Status | `wire::io_status` | Meaning |
| --- | --- | --- |
| 0 | `COMPLETE` | Response published (semantic ABI errors included). |
| 1 | `LENGTH` | Invalid input length. |
| 2 | `CAPACITY` | Capacity refusal, or the output overflowed its reservation. |
| 3 | `BUSY` | Owner busy (fallible borrow, never a trap). |
| 4 | `ALLOCATION` | Allocation refused. |

Every reserve, release or invocation first invalidates the prior publication;
a nonzero status publishes pointer/length zero. Each side is at most 32 MiB;
the 64 MiB joint budget counts actual retained capacities and every legacy
registered input. Reserve failure keeps both previous owners intact. A
configured invocation never grows IO storage or retries. Late output overflow
runs inside the transaction rollback, publishes no partial packet and consumes
the already admitted sequence; an invalid length or a writer under 64 bytes is
refused before admission and consumes none. Reacquire views after every invoke.

After reserve and warmup, input and final-writer reuse allocate nothing. That
excludes cold reserve/release, nested command/model/event/rollback storage,
snapshots, debug and the owned JavaScript output copy.

## Output budget

Per render work unit the engine emits at most `max(N + 4, 11)` records, N
being the largest step-envelope count of the projected patch: a sequence tick
N+4, an envelope tick N, a voice tick 11 (ratchet ≤ 4), a note-off tick 1. The
native preflight reserves

    budget * max(N + 4, 11) + 1      per render (the +1 is the rendered record)

plus 4 per stop, 1 per snapshot and create, and 1 for the final status, and
rejects a batch whose reservation passes 131072 records before touching any
engine (`session.rs` `unit_records`). `Output::begin` still rejects an actual
result past 131072 inside rollback.

`WasmRuntime.outputBudget` sizes the reserved writer with the same formula,
with N tracked conservatively across the runtime's full patches and envelope
replacements (failed proposals and disposed handles may leave a larger N).
Every fixed framed event/result record is at most 40 bytes; the budget never
drops below 32 KiB, which covers the 4096-char semantic error packet.
Snapshot-containing batches and runtimes used through `debugJSON` take the
legacy owned exchange, because their output has no fixed bound. `ioStorage`
reports reserved bytes and high-water usage. `WasmEngine` disposal releases
the module reservation; other engines reserve again on their next call.

## Records and receiver boundaries

The WASM receiver accepts these group-1 commands:

| Tag | Command | Payload |
| --- | --- | --- |
| 1 | create | Cold `{patch, options}`, strict saved domains. |
| 2 | patch | Cold `{patch}`, strict saved domains. |
| 3 | controls | flags u8; presence u8; values u8; voice u8; accent f64. |
| 4 | queue | step u8 (255 = null). |
| 5 | start | beat f64; from u8 (255 = null). |
| 8 | stop | beat f64. |
| 9 | render | beat f64; budget u32 (≤ 4096 per batch). |
| 11 | snapshot | Empty. |
| 12 | restore | Cold `{snapshot}`. |
| 13 | dispose | Empty. |
| 18 | envelopePoints | baseRevision f64; step u8; envelope id f64; u32 count; (time f64, value f64)×count. |
| 19 | runtimeCreate | Cold `{patch, options}`, runtime domains. |
| 20 | runtimePatch | Cold `{patch}`, runtime domains. |
| 21 | scalarPatch | baseRevision f64; voice u8 (255 = root); field u8; value f64. |
| 22 | savedScalarPatch | As 21, with the strict saved domains. |
| 23 | patchDelta | Cold `{baseRevision, changes}`: root/voice/modOut/step fields or a whole envelope list. |

Scalar field indexes (`wire::scalar_field`, TS `BINARY_SCALAR_FIELDS`) are
gate, velocity, transposeAmt, enabled, channel, program, patternLength, size,
syncVoices, maxNotesPerStep. Voice targets allow 0–6; the root allows 2, 7, 8
and 9. Boolean scalars are numeric 0/1, discrete fields check their domains,
and runtime (21) scalars keep finite f64 values unrounded; saved (22) scalars
hold the saved domains (gate 0.1–1, velocity 1–127, transpose −24–24,
maxNotesPerStep 1–4). Pace/rule/direction/scale/structural changes use a
patch or runtimePatch.

A patch's optional `signatures` (#457) is resident engine state: 1–64 of
`{bar, numerator, denominator}`, bars 1–9999 strictly ascending, numerator
1–99, denominator 1/2/4/8/16/32 (TS `checkSignatures`, Rust
`validation::signatures`). Absent is 4/4 throughout. It has no delta field:
the app's `diffPatch` resyncs a changed list as a whole patch.

Default TS codec ingress is `receiver: "worker"`, which rejects 19, 20 and 21;
only `receiver: "wasm"` admits them. Tags 22 and 23 are admitted by both
receivers. Both engine receivers reject the worker-only pause, resume, window,
preview, export, continue and cancel before execution; the native test codec
can read their wire shapes for cross-language fixtures, but Session never
executes them.

Saved create/patch use the strict saved numeric domains. Runtime records
validate every engine-consumed field and derived rhythm/preset structure while
allowing resident values broader than saved inputs (fractional CC points or
dot offsets, for example); neither receiver normalizes them. Name, tempo,
custom presets and unknown extensions are not resident Rust state: TS saved
ingress validates them, and `enginePatch` expands rhythm/custom-preset
definitions into validated `rhythms` and `presets` before native creation.

## Errors

A group-3 reply carries one error record: code u8, record index f64 (−1 for
none), message string (cut to 4096 chars). The code is the index into
`BINARY_ERRORS` / `wire::code`. Both decoders map faults the same way:

- `malformed`: a protocol violation. Bad magic, unknown group or tag, a length
  or count that disagrees with the bytes, an error packet without exactly one
  record, nonzero reserved/flags/padding, trailing bytes, truncation, an
  unordered, duplicate or forbidden key, an unknown value tag.
- `version`: a header version other than 1.
- `limit`: a size cap only. Records > 131072, bytes > 32 MiB, a string over
  524288 code units, nesting past 64, items over 1048576, a render budget over
  4096, a result reservation over 131072 records.

`fixtures/malformed-v1.json` pins this table; `golden.test.ts`,
`binaryAbi.test.ts` and the Rust session test assert each row's code, that the
reply is a default-header group-3 packet, and that no sequence or state moved.

## Atomic execution, identities and costs

Rust validates the whole packet first (lengths, padding, flags, value budgets,
every fixed field and the shape of every cold value), then decodes fixed
records straight into commands. A structural failure is answered with a
default header and consumes no sequence. An admitted batch consumes its
sequence even when admission, preflight or late output then rejects it.
Preflight checks every handle, revision, delta target and the output
reservation before touching any engine; a missing or ambiguous envelope id, a
stale base revision, a disposed handle or a worker-only record rejects the
batch. Run/job/revision/engine identity is echoed exactly, errors included.
The adapter assigns session-local sequences; outer workers map their own
ingress sequence to it and keep their run/job stale-reply guards.

Execution is atomic per native invocation, output-encoding failure included.
For each existing engine a batch touches, rollback copies its Snapshot, accent
and revision once; it does not clone the resident Patch, points, modulation
index or derived rhythms. Replacements and point edits move the original
storage into undo entries and scalars save one old number; failure restores
them in reverse order with state, handles and revisions. Results are streamed
straight into the bounded writer: events, then rendered (done/beat/spent),
then the final status, with no side buffer.

## Deltas, budgets and snapshots

Envelope point replacement needs the current baseRevision and one unambiguous
`String(id)` match, and moves only that envelope's points. Expanded
rhythm/preset patches reject direct point replacement, patternLength scalars
and non-root delta changes, because their derived structures depend on the
edited data; the facade falls back to a full runtimePatch. Root name/tempo and
modOut smoothing in a delta are validated, then dropped (the facade keeps
them). Metadata-only updates send a compact revision barrier.

Each native render budget is an integer 0–4096; the facade chunks larger
logical calls against the same horizon. Fractional budgets use their ceiling,
negative ones zero, and NaN/+Infinity continue until the horizon is done.
Each chunk is atomic and committed. The convenience render caps accumulated
events at 131072 and raises a limit error rather than truncating.

Snapshots carry the real continuation state: RNG u32, actions, navigation,
counters, cursors, voices, the queued step and active envelope state.
Counters are f64 (no wasm32 usize narrowing). Envelope ids format as
ECMAScript `String` through ryu-js. Beats and sent values keep NaN,
infinities and signed zero. Restored indexes that do not fit their storage
are rejected before execution. Event records require finite scalars: a
nonfinite event value rejects the batch and rolls it back.

## Owned result bridge

`WasmEngine.applyBatchBuffer(commands, revision?)` shares command validation
and local commit with `applyBatch` and returns the `batchBuffer` owned packet,
never a view of linear memory. The facade reads the fixed terminal status
without materializing events or snapshots; only then do the local patch,
actions, selected voice, accent, revision and status commit. An explicit empty
revision advance sends a native no-op controls command so the native and
facade revisions cannot diverge. The live runner forwards the fixed event
bytes from this packet and extracts validated tag-42 snapshot bytes; the
live-only MSQR frame (app `playbackResult.ts`) must never be sent into
Session.

## Verification

Native tests consume the committed v1 golden packets (`fixtures/v1.json`,
`playback-v1.json`) and the malformed table, and compare re-encoded bytes.
Focused TS tests cover no-JSON paths, malformed later commands, rollback,
receiver allowlists, buffer growth, raw result ownership and continuation.
TS/Rust parity and the Rust-backed engine/export suites cover numerical
behaviour. Measurements: [ABI_MEASUREMENTS.md](../../bench/ABI_MEASUREMENTS.md).
Fewer bytes do not by themselves fix continuous editing: queue depth,
revision invalidation and scheduling stalls still need on-device validation.

## Changelog

- **#339**: ABI 2 on the v1 packet: registered allocations, `invoke`,
  runtime tags 19–21, preflight and rollback, golden vectors in Rust.
- **#340**: saved scalar (22) and targeted delta (23) commands at worker
  boundaries; changed fields move into undo.
- **#341**: owned resident result bridge (`applyBatchBuffer`) for the live
  runner.
- **#342**: preview/export workers adopt bounded render batches and snapshot
  continuation through their own adapters.
- **#376/#378**: fixed records decoded once; results streamed; the reservation
  became `budget * max(N + 4, 11) + 1`.
- **#371/#380/#382**: one error-code mapping on both sides with a shared
  malformed table; named wire constants; this document rewritten as current
  state, the receiver table gaining tags 22/23 and `outputBudget` aligned to
  the native reservation formula.
