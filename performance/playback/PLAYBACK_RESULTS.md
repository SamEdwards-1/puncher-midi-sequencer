# Live playback result transport (#341)

Accepted playback command packets return one owned MSQB v1 results buffer.
Control-only acknowledgements have zero records. Render replies contain ordered
fixed event records 32–37, one status 40, one rendered 41 (including actual spent
work, done, beat, toBeat and worker time), and optionally one bytes 48 carrying
live continuation rounds. The outer sequence, revision, run, engine 0 and null
job must match the outstanding request. Ready, fatal error and resync remain
small cold objects; legacy object event batches are rejected.

## Ownership, admission and output

The worker transfers its independently owned response. WASM memory is never
transferred: Runtime copies its output into an ordinary ArrayBuffer before the
response allocation is released. The raw facade validates native success and
fixed status before committing local engine state; live events are forwarded as
fixed bytes without native event object decode/re-encode. The TS engine already
produces events, so its worker encodes the same fixed records once.

The client admits one flight. Credit remains occupied during validation and
cooperative decoding, so an edit burst cannot accumulate an encoded reply queue.
Before its first yield it claims the received backing store with a transfer to
a local buffer; other holders see the original detached. Layout, supported
version, identity, event ordering, terminal metadata and every reconstructed
snapshot validate before any device output or preview callback is published.
Events materialize once for existing MIDI routing, pause retention and UI use.
Dense decoding yields after 256 events and after four continuation snapshots.
Cancel/stop changes run identity and clears the snapshot base; cancellation
between chunks discards all unpublished events. A five-second decode watchdog,
fatal worker error or disposal terminates the worker and releases pending state.
No recycling pool or unacknowledged buffer reuse exists.

The whole shared packet is validated by the core codec before chunked object
materialization; this first bounded scan and one cold snapshot's domain decode
can still consume a task. Chunk timing is measured, not promised to have an
absolute time ceiling. Each packet is at most 32MiB/131072 records. Native event accumulation also
stops at the record limit before retaining further packet fragments, including
when a NaN budget requests continued work. A response
has at most 128 rounds and at most 32MiB of cumulative reconstructed snapshot
record bytes, irrespective of delta compression. Sender retention and receiver
allocation enforce that cumulative budget before each added record; the TS live
renderer encodes/admit-checks each snapshot before retaining its round object and
reuses those bytes for final packing; further work returns done=false and resumes through the
existing beat/budget continuation. Fractional budgets preserve ceiling behavior,
negative/-Infinity budgets do zero work, and NaN continues with native calls
bounded to 4096 work units, matching the existing convenience facade.

## Portable round snapshots: MSQR v1

Snapshot frequency and musical round boundaries are preserved. The first
snapshot of a run is full. Later snapshots retain only changed middle bytes
between a common prefix and suffix of the previous tag 42 encoded snapshot,
or smaller changed-byte runs for equal-length records with dispersed changes.
Worker and client each retain one encoded base, keyed by run and a consecutive
safe-integer snapshot ID. There is one outstanding reply, and the next command
is admitted only after the client validates/commits its base. Failure is fatal;
no incompatible cache can be reused. Restart/new run starts with a full base.
The reconstructed full EngineSnapshot (RNG, actions, numeric/ID edge semantics,
voice/envelope state) remains available to the separate round-preview worker.
There are no unresolved worker-local continuation handles.

The bytes 48 payload is little-endian. Its 24-byte header contains magic MSQR
(u32 0x5251534d), version 1(u16), reserved 0(u16), round count(u32,1..128),
reserved 0(u32), and base snapshot ID(f64,0 for none). Each 36-byte round prefix
contains beat(f64), step(u8,255=null), delta(u8,0|1|2), reserved 0(u16), new
snapshot ID(f64), prefix length(u32), suffix length(u32), changed-middle
length(u32), and full encoded tag 42 record length(u32), followed immediately by
the middle bytes. Full records use zero prefix/suffix and delta 0. Delta1 bounds
cannot overlap. Delta2 requires an equal-length base and zero prefix/suffix;
its middle contains a u32 run count followed by (u32 offset, u32 length, bytes)
for each nonempty ordered, nonoverlapping in-bounds run. Trailing data rejects.
The writer chooses runs only when smaller than the prefix/suffix middle.
For all modes, IDs are consecutive, complete records are 8-byte aligned and
validate as exactly one shared snapshot 42. Trailing bytes and unsupported live
records/versions reject. This private frame does not extend the native ABI.

## Copies and remaining cost

Native input/output WASM copies remain. Aggregation copies native fixed event
record fragments once into the final owned worker response. TS encoding uses
the existing codec writer (including its internal growth/final-copy behavior).
The final response transfer and client ownership claim request no byte copy.
Each snapshot delta reconstructs an encoded record and a shared-codec packet,
then creates the full continuation object required by current preview APIs.
Runtime's existing native snapshot validator also builds one temporary graph.
Both ends keep one encoded base; no claim of zero allocations is made.

`PlaybackWorkerMetrics` reports observed response bytes/messages/events, full
versus delta snapshots and their full/wire byte totals, active decode time,
yield wait, maximum active chunk, yields and main routing/retention dispatch.
These supplement existing roundtrip/scheduler/health metrics. Historical builds
without a metric have unavailable values, not synthetic zeroes. Matched
production evidence is separate from the final canonical #343 acceptance gates.

This work addresses worker delivery and continuation cost. It does not claim to
resolve React/native styling or animation costs, and keeps TypeScript default
and the independent playback/batch WASM opt-ins unchanged.

TS live worker render timing includes snapshot admission encoding. Final packet
framing remains outside that field; WASM timing includes its native boundary work.
These are worker-stage timings, not isolated engine computation. Pre-review
captures retain their original timing scope and source SHA.

The cumulative budget measures expanded encoded record bytes, not JavaScript
heap/RSS. One just-created TS snapshot graph/encoded record, or one native cold
validation graph, can exist before admission rejects that record. Those individual
allocations and object overhead remain bounded separately by the shared schema;
this does not claim exact heap accounting or a maximum decode task duration.
