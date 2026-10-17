# Binary Rust/WASM ABI 2

This implements issue #339 on the version 1 MSQB packet contract. The exported
`abi_version()` is **2**; the packet header remains version **1**. An ABI 1 module
fails initialization explicitly. TypeScript remains the default engine.
`VITE_PLAYBACK_ENGINE` and `VITE_BATCH_ENGINE` retain their independent opt-ins.

Snapshot continuation fields retain nonfinite values where the schema permits them.
If engine work would emit a nonfinite event scalar, native encoding rejects the
whole batch and rolls back its state; event records require finite values.

## Entry points and ownership

| Export | Contract |
| --- | --- |
| `alloc(len) -> pointer` | Registered zero-filled input, 1 byte–32 MiB per allocation, at most 64 MiB combined registered input and reserved IO capacity; zero signals refusal. |
| `invoke(pointer, len) -> pointer` | Validates an exact registered input allocation, executes one ordered MSQB command batch, returns a borrowed result/error packet. |
| `response_len() -> len` | Length of the most recent response. |
| `dealloc(pointer, len) -> 0/1` | Frees only an exact live pair; wrong length, unknown pointer and double free return zero without dereferencing. |
| `invoke_json_debug(pointer, len)` | Explicit legacy diagnostic/comparison surface. No normal facade operation calls it. |

Input remains owned by the caller until deallocation. Response storage belongs
to the module and expires at the next invocation (including a debug invocation),
reserve or release. Allocating/freeing legacy inputs does not invalidate a response.
The TS adapter copies input into linear memory, invokes, reacquires the memory
buffer, validates bounds and copies output into an ordinary owned ArrayBuffer.
Its legacy path frees input exactly once in `finally`; bounded batches reuse
reserved storage. It never transfers linear memory or retains pre-growth views.
WASM pages are a high-water mark; freeing allocation records need not shrink memory.

`WasmRuntime.batch(commands, identity)` is the object convenience API. It validates
and materializes the entire response in one shared-codec pass; it does not first
inspect and then decode the same owned packet. Receiver, layout, bounds and all
identity checks remain mandatory on both APIs.
`batchBuffer(commands, identity)` returns the **owned, fully inspected result
packet**, with no materialized EngineEvent graph for fixed event records. Use
`inspectBinaryMessage(..., {receiver:"wasm"})` and record DataViews to consume or
forward it. Snapshot/cold records still require domain inspection of their
variable structure. `WasmEngine.applyBatch(commands, revision)` is the resident
single-handle facade: controls, queue, start, render, snapshot and restore can
share one invocation. Create engines through `WasmRuntime`; dispose each owner.
There is no new resident-count cap; monotonically allocated u32 handles are never
reused, exhaustion is explicit, and temporary input/result/value limits remain enforced.

## Reserved boundary IO

The additive `reserve_io(inputBytes, outputBytes)` configures retained per-module
input and final response-writer storage while idle. `input_ptr()` exposes its
input; `invoke_reserved(inputLength)` executes the unchanged validated ABI2
transaction, and `response_ptr()` / `response_len()` expose only a completed
borrowed packet. `release_io()` frees the reservation while idle (idempotent).
Statuses are 0 completed response (including semantic ABI errors), 1 invalid input
length, 2 capacity refusal, 3 busy owner and 4 allocation refusal. Every reserve,
release or invocation first invalidates the prior publication; nonzero status
publishes pointer/length zero. Busy access uses fallible borrowing, without a trap.

Each side is at most 32 MiB. The 64 MiB joint admission budget counts actual retained
input/output capacities and every legacy registered input. Reserve failure keeps
both previous storage owners intact. Configured invocation never grows IO storage
or retries. Late output overflow runs inside transaction rollback, publishes no
partial packet and consumes an already structurally admitted sequence; invalid
input length or insufficient minimum header capacity before admission consumes
none. Other native command/model/event/rollback allocations can still grow memory.
Reacquire views after every invoke, even when the IO pointers have stayed stable.

`WasmRuntime` rounds actual input and a checked fixed-record output budget to 64 KiB
pages. Every fixed framed/aligned event/result record is at most 40 bytes. Per
render work unit, sequence ticks emit at most N+4 events, envelope ticks at most N,
voice ticks at most 11 (ratchet<=4), and note-off ticks at most 1; N is the largest
step-envelope count conservatively tracked across this runtime's full-patch and
envelope-replacement delta commands/handles. Native encoding independently rejects
an actual result above 131072 records inside rollback. The output budget also
covers the bounded semantic-error packet. No 32 MiB default reservation is made.
Snapshot-containing batches and any runtime used through `debugJSON` retain the
legacy owned exchange, because their variable output/model state has no fixed
budget here. Failed proposals/disposed handles may leave a conservative larger N.
`ioStorage` reports actual reserved input/output bytes and observed high-water
usage separately from linear capacity or allocator-live memory. `WasmEngine`
disposal releases the module IO reservation, even when other handles share it; direct `WasmRuntime.batch` owners call `releaseIO()` when
finished. Other engines in that module remain valid and reserve again on their next
call; interleaving disposal can therefore cause new IO allocation for those engines.

After reserve/warmup, the IO-storage test observes zero allocation, reallocation
and free operations for input reuse and final-writer reuse. That excludes cold
reserve/release, nested command/model/event/rollback storage, legacy snapshots/
debug and owned JavaScript output copies. This is not a heap-free callback or a
cold-construction performance claim. Caller-provided fixed-layout `render_into`
event storage and bounded native scratch remain separate follow-on work.

## Records and receiver boundaries

The WASM receiver accepts create(1), patch(2), controls(3), queue(4), start(5),
stop(8), render(9), snapshot(11), restore(12), dispose(13), envelopePoints(18),
and the following negotiated ABI 2 extensions:

| Tag | Command | Payload |
| --- | --- | --- |
| 19 | runtimeCreate | Cold value object `{patch, options}`. |
| 20 | runtimePatch | Cold value object `{patch}`. |
| 21 | scalarPatch | baseRevision f64; voice u8 (255=root); field u8; value f64. |

Scalar field indexes are gate, velocity, transposeAmt, enabled, channel,
program, patternLength, size, syncVoices, maxNotesPerStep, in that order.
Voice targets allow indexes 0–6; root allows 2,7,8,9. Boolean scalar values are
numeric 0/1; discrete fields validate their domains; other scalar fields retain
finite f64 values without rounding. A single scalar command is 96 bytes with
header and padding. Pace/rule/direction/scale/structural changes use runtimePatch.

Default TS codec ingress is `receiver:"worker"`. It **rejects 19/20/21**.
Only explicitly selecting `receiver:"wasm"` enables them. Both TS and native
engine receivers reject worker-only pause/resume/window/preview/export/continue/
cancel before execution. The native generic fixture codec can read their wire
shapes for cross-language tests, but Session cannot execute them.

Saved create/patch use the strict saved numeric domains. Runtime records validate
every engine-consumed field and derived rhythm/preset structure while allowing
existing resident values broader than saved inputs (fractional CC points/dot
offsets, for example). Neither receiver silently normalizes these values.
Name/tempo/custom-preset metadata and unknown extensions are not resident Rust
engine state; TS saved ingress owns their canonical saved-file validation and
`enginePatch` expands rhythm/custom-preset definitions into validated
`rhythms` and `presets` before native creation/replacement. Rust validates
all consumed derived fields, including lengths, pattern enums and positive
finite preset loops (loops may exceed 64). Unknown metadata is bounded by the
cold codec and ignored by typed native conversion.

## Atomic execution, identities and costs

Rust first validates the entire packet, lengths/padding/flags/value budgets,
all command domains, and cold patch/snapshot shape. It then compiles an owned
operation plan and preflights every handle, revision, delta target and response
reservation before touching any engine. Missing/ambiguous envelope IDs, stale
base revisions, disposed handles and worker-only records reject the whole batch.
An empty batch with an unknown handle also rejects.

A structurally accepted sequence is acknowledged once, including semantic
errors; malformed wire input is not accepted. The adapter assigns session-local
sequences. Run/job/revision/engine identity is echoed and checked exactly,
including errors. Outer workers must map their own ingress sequence to this
local ABI sequence and retain their run/job stale-reply guard.

Execution is atomic **per native invocation**, including output-encoding failure.
For each existing engine touched by a batch, rollback copies its Snapshot,
accent and revision once. This includes small voice/jump counters and currently
active envelope sent-value state; it is not zero-cost and can grow with active
envelope count. It **does not clone the resident Patch, points, modulation index
or derived rhythms**. Replacements and point edits move original storage into
undo entries; scalars save one old number. Failed output encoding restores these
entries in reverse order and restores state, handles and revisions. Tests assert
the original patch allocation survives both preflight rejection and rollback.

Cold patches use a lossless variable-value tree and then native typed conversion.
That allocates bounded intermediate storage and rebuilds the index only when the
patch changes. Fixed hot commands parse compact fields directly; render output
writes fixed event records, rendered(done/beat/spent), then final status in order.
The object facade materializes objects for its legacy Engine interface; raw
batchBuffer consumers avoid that conversion for events/status.

## Deltas, budgets and snapshots

Envelope point replacement requires the current baseRevision and one unambiguous
String(id) match. It moves only that envelope's points and updates the affected
has-points bit. Expanded rhythm/preset patches reject direct point replacement
and patternLength scalar changes because those derived structures depend on the
edited data; the facade falls back to a complete runtimePatch. The facade detects
immutable scalar/localized-point edits by reference, preserving transport order.
Metadata-only updates send a compact revision barrier. Deep-cloned/structural
patches take the cold full-patch path.

Each native render budget is an integer 0–4096. Larger logical calls are chunked
by the facade with the same horizon, accumulating ordered events and spent work.
Fractional budgets use their ceiling, negative/-Infinity budgets use zero, and
NaN/+Infinity budgets continue until the horizon is done, preserving the previous
JS comparison semantics. Zero budget may still be done when no work is due.
Each chunk is separately atomic and committed. The convenience render caps
materialized accumulated events at 131072 and raises an explicit limit error
rather than returning a truncated success; already completed chunks remain
committed. Worker jobs should use bounded native calls and continuation snapshots.

Snapshots carry actual continuation state, never worker-local-only handles:
RNG u32, action state, navigation, counters, cursors, voices, queued step and
active envelope state. Jump/condition counters use f64, avoiding wasm32 usize
narrowing and preserving IEEE increments. Envelope IDs use ECMAScript String
formatting through ryu-js, including negative/large integer IDs. Beats and
sent values preserve NaN, infinities and signed zero; the cold value codec also
retains undefined, bytes and UTF16 code units. Engine index fields must fit their
native integer storage, and shuffle order entries must index their own <=16-item
order; unsafe restored indexes reject before execution.

## Handoff to #340, #341 and #342

- #340: admit/coalesce bounded latest patch state **before** encoding. Use
  ordered applyBatch commands and baseRevision deltas, with cold fallback when
  rhythm derivation changes. Never coalesce transport/action edges across barriers;
  preserve gesture final mouseup/cancel state and one undo entry per gesture.
- #341: use batchBuffer plus inspected fixed record views to forward ordered
  events/status without object decode/re-encode. Preserve outer run/revision/job
  checks and ordinary transferred-buffer ownership.
- #342: preview/export workers own job accumulators and scheduling, use bounded
  render batches and full binary snapshots to resume in another worker. Resolve
  collision/export formatting in their existing adapters; worker-only commands
  cannot be sent directly into Session.

No app worker/client or performance/boundary integration is included here.
Fewer bytes do not establish that continuous editing is fixed: queue depth,
revision invalidation, synchronous delivery, scheduling stalls and late events
still need same-device production validation. This ABI makes no claim about
native styling, rendering or animation jank.

## Verification and measurements

Native tests consume all 16 committed independent v1 golden packets, including
6144 ordered mixed events and UTF16/numeric edges, and compare reencoded bytes.
Focused TS tests cover no-JSON paths, malformed later commands, rollback,
receiver allowlists, growth/freed buffers, raw result ownership and continuation
across fractional/nonfinite budgets. Existing TS/Rust parity and Rust-backed
engine/export suites exercise numerical behavior.

See [ABI_MEASUREMENTS.md](../../bench/ABI_MEASUREMENTS.md) for local phase evidence. Explicit
JSON debug exists to make the old JSON boundary measurable and diagnosable; it
is not a fallback for errors or the normal engine/worker interface.

## Live saved deltas (#340)

Strict saved tag 22 provides compact scalar fields without admitting runtime tags
at worker boundaries. Targeted tag 23 changes root/voice/modOut/step fields or a
complete affected envelope list. The native preflight verifies every revision,
field, index and projected envelope target before applying any command. Changed
fields are moved into undo and reversed on output failure; untouched patch/index
storage stays resident. Local point, scalar and targeted calls do not serialize
JSON or deep-clone the resident patch. Root name/tempo and modOut smoothing are
retained by the facade, matching the existing native engine's metadata behavior.

#340's app helper is shared with #342; #341 keeps its packet-credit and outer
identity checks when adopting binary egress. An optional export.patch is solely
for resident worker adapters; Session continues to reject export commands.


## Owned resident result bridge (#341)

`WasmEngine.applyBatchBuffer(commands, revision?)` shares command validation and
local commit logic with `applyBatch`. It returns the `WasmRuntime.batchBuffer`
standalone owned packet, never a view of linear memory. Runtime validates native
success, packet identity and the entire schema; the facade then reads the fixed
terminal status without materializing event or snapshot records. Only then do
local patch, actions, selected voice, accent, revision and status commit. An
explicit empty revision advance carries a native no-op controls command so the
native and facade revisions cannot diverge. Native failure leaves local state
unchanged. `applyBatch` calls the object Runtime path and checks the same unique
terminal-status/disposal rules before the shared local commit. It does not route
through `applyBatchBuffer` and decode a previously inspected packet again.
`decodeMs` counts the selected full codec pass once, plus the object facade's
terminal-status check; exchange/copy/invoke measurements retain their scopes.
This removes redundant validation traversal, not the required response
materialization, cold patch encoding, native temporary allocations or copies.
Any performance benefit requires controlled paired evidence; it does not resolve
the separately observed cold-start, memory-capacity or browser Layout failures.

The live runner consumes bounded native render packets through this bridge,
retains fixed event bytes and copies them into its final worker-owned response.
Snapshot calls extract their already validated tag 42 bytes rather than decode
and re-encode them. The existing Runtime cold tag 42 validator still creates one
temporary snapshot validation graph; this bridge does not claim to remove that
allocation. Input copying into WASM and output copying out of WASM also remain.

#342 may consume this owned bridge after review. Its batch response framing and
job/session validation remain owned by the batch worker adapters; the live-only
MSQR snapshot frame must not be sent into Session or treated as a generic ABI.
