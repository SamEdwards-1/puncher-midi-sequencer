# Playback ingress and incremental patch handoff

Playback keeps the TypeScript engine default. `VITE_PLAYBACK_ENGINE=wasm` opts
only live playback into the resident Rust engine; `VITE_BATCH_ENGINE` remains
independent. Main-thread public commands and the current object result format
remain compatible. Binary event/status egress belongs to #341.

## Admission and ordering

Both the lazy bootstrap and the connected client retain at most 64 semantic
commands and two immutable patch references. Adjacent patch entries replace one
another; actions, selected voice, accent, queue, start, pause, resume, stop and
render are barriers. There is one queued render and one transferred packet in
flight. A promise microtask flush ends at the first render. New edits wait for
that packet's acknowledgement, so they cannot invalidate its render reply.
Nothing is encoded or deeply cloned while waiting for admission or worker ready.
An overload, repeated resync, worker error or five-second timeout fails closed
and releases retained queue/callback state; it never silently drops a final edit
or a transport/action edge. Producer gesture/undo scheduling remains #336's scope.
The regression suite exercises real gesture finalization, undo and redo.

One packet is at most 32 MiB. Worker admission permits at most two received
packets/64 MiB and 512 records per packet before decoding. These are ingress
bounds, not claims about the memory occupied by the user's resident patch.
The sender transfers its ordinary ArrayBuffer once and retains no encoded queue.
Native input/output copies still follow the ABI lifetime rules.

Each packet has an exact sequence, run and resulting revision, logical engine=0
and job=null. A mutating packet advances revision once; deltas inside it use the
previous accepted revision, then the packet revision. Replies return the same
identity. Cancellation changes run and drops old callbacks; old acknowledgements
release credit without delivering stale notes. A base/target mismatch requests
one full-patch resync ahead of later queued entries; a second mismatch fails.

## Shared immutable delta API

`patchDelta.ts` exports `diffPatch(previous,next): PatchDelta|null`,
`applyPatchDelta(previous,delta)` and `deltaCommands(delta,base,newRevision)`.
`PatchDelta.changes` uses core `BinaryPatchChange`: root fields, indexed voice,
indexed modOut, indexed step notes/state/jump, complete affected envelope list,
or points for one unambiguous String(envelopeId). Unchanged branches retain their
identity. At most 64 changed entities are admitted. Scalar numeric/boolean fields
use fixed tag 22, point arrays use fixed tag 18, and other changed fields use
validated targeted tag 23. Full envelope replacement handles add/delete/reorder.

Changes to modulation definitions, custom presets, unknown metadata, unsupported
structure or derived rhythm/preset dependencies return null for a cold full patch.
Root/modOut changes can coexist with derived rhythms; direct voice/step/envelope
changes use the fallback. A fallback retains semantic order and is encoded only
after admission. No full JSON patch is reconstructed for scalar/point updates.
Native targeted updates move only changed fields into rollback storage; they do
not clone the resident patch or its untouched point arrays. TypeScript applies
the same changes immutably before its existing Engine.setPatch call.

Worker decoding uses the strict saved-patch receiver. Runtime-only tags 19/20/21
remain prohibited at worker ingress. The worker validates the complete packet,
revision chain, targets and receiver allowlist before constructing/mutating an
engine. It adapts cold saved patches through enginePatch and forwards ordered
compact deltas directly to WasmEngine.applyBatch. Native validation/rollback
remains atomic per engine batch, including failure to encode output events.

#341 must retain sequence/run/revision matching and the one-packet admission
credit while replacing object result materialization. Snapshots contain portable
continuation state for round preview, not worker-local handles. #342 consumes the
shared delta helper rather than maintaining a second diff algorithm; its worker
owns session/job/revision validation and cold missing-patch recovery. The export
command's optional patch supports a known resident worker patch; native Session
still rejects worker-only export commands.

Local production measurements are reported separately. Fewer bytes alone do not
prove uninterrupted playback; inspect accepted render progress during edits,
queue/revision bounds, send duration and scheduler behavior. This change makes
no claim about native styling/animation or physical MIDI latency.

See [PLAYBACK_INGRESS_MEASUREMENTS.md](PLAYBACK_INGRESS_MEASUREMENTS.md) for the scoped production observations and their limits.
