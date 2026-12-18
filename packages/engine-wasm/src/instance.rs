// Portable per-instance engine API (#423): what the native C ABI
// (`packages/engine-wasm/native`, header `native/include/midiseq_engine.h`)
// wraps, one `Instance` per plugin instance.
//
// Invariants:
// - All state is owned per value. Nothing here touches the WASM boundary's
//   thread-locals (`wasm_abi`, wasm32-only), so two instances never share
//   session, output or allocation state, on any thread.
// - Preparation is separate from rendering. `prepare_patch` /
//   `prepare_snapshot` decode, validate and index on the control side; an
//   instance adopts the result with an O(1) swap that hands the previous
//   patch or state back to the caller to drop off the process thread.
// - Events go to a caller-provided slice of fixed-width `EventRecord`s. A
//   render runs at most `room / events_per_unit` work units, so it can never
//   produce more events than fit: the staging vector stays within the
//   capacity reserved at creation, and nothing is dropped or split.
// - Operations that would discard a held note (reset, restore) are refused
//   while a note is held; stop/panic release notes only when every note-off
//   fits, so a note-off is never lost at this boundary.
// - Same behaviour as the browser: patches pass the binary receiver's
//   validators (`binary::state`) and rendering is `Engine::render_into`.
//   native/tests/abi.rs compares both against the TypeScript fixture.
// - No stuck notes: start, reset and swap_snapshot are refused (State) while
//   a note is held, because each would forget it without a note-off; only
//   stop and panic release held notes. The browser's engine differs here
//   (its start restarts over held notes); keep the refusal native-only.
// - Real-time safety (#424): create, reserve_events, the prepare functions
//   and export_snapshot allocate (control side). Adoption, controls, queue,
//   reset (#429), start, render, stop, panic, status and capacity allocate
//   and free nothing:
//   every process-side store is reserved at creation or preparation to the
//   bounds in model.rs (MAX_STEP_ENVELOPES is enforced here, by
//   prepare_patch). native/tests/abi.rs and the max-patch stress test
//   below count allocations to hold this.
use crate::{
    binary,
    engine::Engine,
    meter::HostMeter,
    model::{Event, SentMap, Snapshot, MAX_STEP_ENVELOPES},
    modulation::Index,
};
use std::mem::MaybeUninit;

/// The largest event capacity an instance reserves: 2^20 records (40 MiB).
/// A render needs `events_per_unit` slots per work unit (11 to 68 with the
/// validated 64-envelope step cap), so this is far past any real block.
pub const MAX_EVENT_CAPACITY: usize = 1 << 20;
/// Slots always reserved, whatever capacity is asked for: one note-off per
/// voice (validation fixes 4 voices), so stop and panic always fit.
pub const STOP_EVENTS: usize = 4;
/// The longest message `prepare_patch` / `prepare_snapshot` accept (the
/// MSQB `MAX_BYTES`, 32 MiB).
pub const MAX_MESSAGE_BYTES: usize = binary::MAX_BYTES;

// === Records ===
/// Event kinds of `EventRecord::kind`. Zero is never written.
pub mod kind {
    pub const NOTE_ON: u8 = 1;
    pub const NOTE_OFF: u8 = 2;
    pub const PROGRAM: u8 = 3;
    pub const CC: u8 = 4;
    pub const STEP: u8 = 5;
    pub const DOT: u8 = 6;
}
/// `EventRecord::voice` for events no voice owns (CC, step).
pub const NO_VOICE: u8 = 255;
/// The "none" byte of an optional step or voice argument (TS `NULL_U8`).
pub const NONE: u8 = binary::NULL_U8;

/// One engine event as a fixed-width, 40-byte, 8-aligned C record
/// (`MidiseqEvent`). Field use by `kind`:
///
/// | kind     | value    | velocity | voice | channel | number  | detail   | voice_dots |
/// |----------|----------|----------|-------|---------|---------|----------|------------|
/// | NOTE_ON  | note     | velocity | 0..=3 | 1..=16  | 0       | 0        | 0          |
/// | NOTE_OFF | note     | 0        | 0..=3 | 1..=16  | 0       | 0        | 0          |
/// | PROGRAM  | 0        | 0        | 0..=3 | 1..=16  | program | 0        | 0          |
/// | CC       | cc value | 0        | 255   | 1..=16  | cc      | source   | 0          |
/// | STEP     | 0        | 0        | 255   | 0       | step    | position | dot/voice  |
/// | DOT      | 0        | 0        | 0..=3 | 0       | dot     | 0        | 0          |
///
/// CC `source`: 0 a step envelope, 1 an envelope on a modulation CC, 2 a mod
/// output. Note, velocity and CC value stay f64 as the engine computes them
/// (the wire carries them as f64 too); they are integral in 0..=127.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct EventRecord {
    /// Beats from the transport origin, as passed to start/render.
    pub beat: f64,
    pub value: f64,
    pub velocity: f64,
    pub kind: u8,
    pub voice: u8,
    pub channel: u8,
    pub number: u8,
    pub detail: u8,
    pub reserved0: [u8; 3],
    pub voice_dots: [u8; 4],
    pub reserved1: u32,
}
// The C header and the C++ test assert the same layout.
const _: () = {
    assert!(std::mem::size_of::<EventRecord>() == 40);
    assert!(std::mem::align_of::<EventRecord>() == 8);
    assert!(std::mem::offset_of!(EventRecord, kind) == 24);
    assert!(std::mem::offset_of!(EventRecord, detail) == 28);
    assert!(std::mem::offset_of!(EventRecord, voice_dots) == 32);
};

// Each field is bounded by the patch or snapshot validator, as in
// binary::session::event_record: voice < 4, channel 1..=16, program and cc
// 0..=127, position and step < 64, dot < 16, so every `as u8` is exact.
#[allow(
    clippy::cast_possible_truncation,
    reason = "voice < 4, channel <= 16, program/cc <= 127, position/step < 64, dot < 16, all validated"
)]
fn record(event: &Event) -> EventRecord {
    let empty = EventRecord::default();
    match *event {
        Event::NoteOn {
            beat,
            voice,
            note,
            velocity,
            channel,
        } => EventRecord {
            beat,
            value: note,
            velocity,
            kind: kind::NOTE_ON,
            voice: voice as u8,
            channel: channel as u8,
            ..empty
        },
        Event::NoteOff {
            beat,
            voice,
            note,
            channel,
        } => EventRecord {
            beat,
            value: note,
            kind: kind::NOTE_OFF,
            voice: voice as u8,
            channel: channel as u8,
            ..empty
        },
        Event::Program {
            beat,
            voice,
            channel,
            program,
        } => EventRecord {
            beat,
            kind: kind::PROGRAM,
            voice: voice as u8,
            channel: channel as u8,
            number: program as u8,
            ..empty
        },
        Event::Cc {
            beat,
            cc,
            value,
            channel,
            source,
            ..
        } => EventRecord {
            beat,
            value,
            kind: kind::CC,
            voice: NO_VOICE,
            channel: channel as u8,
            number: cc as u8,
            detail: match source {
                "step" => 0,
                "modulation" => 1,
                _ => 2,
            },
            ..empty
        },
        Event::Step {
            beat,
            position,
            step,
            ref voice_dots,
        } => {
            let mut dots = [0; 4];
            for (slot, dot) in dots.iter_mut().zip(voice_dots.iter()) {
                *slot = *dot as u8;
            }
            EventRecord {
                beat,
                kind: kind::STEP,
                voice: NO_VOICE,
                number: step as u8,
                detail: position as u8,
                voice_dots: dots,
                ..empty
            }
        }
        Event::Dot { beat, voice, dot } => EventRecord {
            beat,
            kind: kind::DOT,
            voice: voice as u8,
            number: dot as u8,
            ..empty
        },
    }
}

// === Errors ===
/// Why `prepare_patch` / `prepare_snapshot` refused its bytes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PrepareError {
    /// The MSQB error code (`binary::code`): 0 malformed, 2 limit, ...
    pub code: u8,
    pub message: String,
}
impl PrepareError {
    pub fn is_limit(&self) -> bool {
        self.code == binary::code::LIMIT
    }
    /// The refusal of a message longer than `MAX_MESSAGE_BYTES`, which the
    /// C ABI checks before it forms a slice over the caller's bytes.
    pub fn too_long() -> Self {
        Self {
            code: binary::code::LIMIT,
            message: "Message exceeds 32 MiB".into(),
        }
    }
}
/// Why an instance operation was refused. A refused operation leaves the
/// instance exactly as it was.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InstanceError {
    /// An argument is outside its documented domain (a NaN beat, step 64).
    InvalidArgument,
    /// The caller's event slice (or the reserved capacity) is too small for
    /// an indivisible result: one work unit, or every held note's note-off.
    Capacity,
    /// Refused in the current state: the operation would drop a held note.
    State,
    /// The allocator refused a control-side reservation.
    Allocation,
}

// === Preparation (control side) ===
/// A decoded, validated and indexed patch, ready for an O(1) adoption.
pub struct PreparedPatch(Box<Index>);
/// A decoded and validated engine snapshot with its process-side storage
/// reserved, ready for an O(1) adoption. `spare` is a reserved envelope
/// dedupe store iff the snapshot's envelope runtime is None, so that the
/// pair always carries exactly one (engine.rs' one-store rule).
pub struct PreparedSnapshot {
    state: Snapshot,
    spare: SentMap,
}

fn prepare_error(e: binary::Error) -> PrepareError {
    PrepareError {
        code: e.code,
        message: e.message,
    }
}
/// Decodes an MSQB v1 command message holding exactly one `patch` (2) or
/// `runtimePatch` (20) record, validates it as the WASM receiver does, and
/// indexes it. Refuses (LIMIT) a patch with a step of more than
/// MAX_STEP_ENVELOPES envelopes, the bound the process-side envelope store
/// is reserved for. Allocates; call it off the process thread.
pub fn prepare_patch(message: &[u8]) -> Result<PreparedPatch, PrepareError> {
    match binary::state(message).map_err(prepare_error)? {
        binary::State::Patch(patch) => {
            if patch
                .steps
                .iter()
                .any(|s| s.envelopes.len() > MAX_STEP_ENVELOPES)
            {
                return Err(PrepareError {
                    code: binary::code::LIMIT,
                    message: format!("A step holds more than {MAX_STEP_ENVELOPES} envelopes"),
                });
            }
            Ok(PreparedPatch(Box::new(Index::new(*patch))))
        }
        binary::State::Snapshot(_) => Err(PrepareError {
            code: binary::code::MALFORMED,
            message: "Expected a patch or runtimePatch record".into(),
        }),
    }
}
/// Decodes an MSQB v1 command message holding exactly one `restore` (12)
/// record, validates its snapshot and reserves the storage the process
/// side fills (engine.rs). Allocates; call it off the process thread.
pub fn prepare_snapshot(message: &[u8]) -> Result<PreparedSnapshot, PrepareError> {
    match binary::state(message).map_err(prepare_error)? {
        binary::State::Snapshot(snapshot) => {
            let mut state = *snapshot;
            state.runtime.reserve();
            let mut spare = SentMap::default();
            if state.runtime.envelope.is_none() {
                spare.reserve_bounded(MAX_STEP_ENVELOPES);
            }
            Ok(PreparedSnapshot { state, spare })
        }
        binary::State::Patch(_) => Err(PrepareError {
            code: binary::code::MALFORMED,
            message: "Expected a restore record".into(),
        }),
    }
}

// === Instance ===
/// Performance controls, as the binary `controls` record carries them.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Controls {
    /// Which actions to set: bit 0 hold, 1 sync, 2 flip, 3 transpose.
    pub present: u8,
    /// Their new values, same bits; a bit outside `present` must be 0.
    pub values: u8,
    /// The selected voice (0..=3), or None to keep it.
    pub selected_voice: Option<u8>,
    /// The accent amount (finite), or None to keep it.
    pub accent: Option<f64>,
}
/// What a render did besides writing events.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rendered {
    /// True when the render reached its target beat.
    pub done: bool,
    /// The target when done, else the beat of the next pending work unit.
    pub beat: f64,
    /// Work units run.
    pub spent: u32,
    /// Event records written to the front of the caller's slice.
    pub written: u32,
    /// True when the caller's capacity, not `budget`, stopped the render.
    pub capacity_limited: bool,
}
/// Transport status, as the binary `status` record carries it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Status {
    pub position: u32,
    pub is_started: bool,
    pub next_step_beat: f64,
}

/// One engine instance: an `Engine`, its creation seed (for `reset`) and a
/// staging vector reused by every render, stop and panic.
pub struct Instance {
    engine: Engine,
    seed: u32,
    staging: Vec<Event>,
}
impl Instance {
    /// Creates an instance around a prepared patch. `event_capacity` is the
    /// largest event slice the caller will pass; it is reserved now so that
    /// rendering never grows the staging vector. Allocates; control side.
    pub fn new(
        patch: PreparedPatch,
        seed: u32,
        accent: f64,
        event_capacity: usize,
    ) -> Result<Self, (InstanceError, PreparedPatch)> {
        if !accent.is_finite() || event_capacity > MAX_EVENT_CAPACITY {
            return Err((InstanceError::InvalidArgument, patch));
        }
        let mut staging = Vec::new();
        if staging
            .try_reserve_exact(event_capacity.max(STOP_EVENTS))
            .is_err()
        {
            return Err((InstanceError::Allocation, patch));
        }
        let mut engine = Engine::from_index(*patch.0, seed, accent, None);
        engine.reserve();
        Ok(Self {
            engine,
            seed,
            staging,
        })
    }
    /// Grows the reserved event capacity (never shrinks it). Control side.
    pub fn reserve_events(&mut self, capacity: usize) -> Result<(), InstanceError> {
        if capacity > MAX_EVENT_CAPACITY {
            return Err(InstanceError::InvalidArgument);
        }
        self.staging.clear();
        self.staging
            .try_reserve_exact(capacity.max(STOP_EVENTS))
            .map_err(|_| InstanceError::Allocation)
    }
    /// The event slots reserved: a render or stop never uses more than this,
    /// whatever slice it is given.
    pub fn event_capacity(&self) -> usize {
        self.staging.capacity()
    }
    /// The most events one render work unit can emit under the current
    /// patch (`binary::unit_records`). Changes when a patch is adopted.
    pub fn events_per_unit(&self) -> usize {
        let envelopes = self
            .engine
            .index
            .patch
            .steps
            .iter()
            .map(|s| s.envelopes.len())
            .max()
            .unwrap_or(0);
        binary::unit_records(envelopes)
    }
    /// The number of notes held now: the slots a stop or panic needs.
    pub fn held_notes(&self) -> usize {
        self.engine
            .state
            .runtime
            .voices
            .iter()
            .filter(|v| v.active_note.is_some())
            .count()
    }
    /// Adopts `patch` and leaves the previous patch in its place, for the
    /// caller to drop off the process thread. O(1); no allocation or free.
    /// Runtime state carries over, as a binary `runtimePatch` does.
    pub fn swap_patch(&mut self, patch: &mut PreparedPatch) {
        std::mem::swap(&mut self.engine.index, &mut *patch.0);
    }
    /// Adopts `snapshot` as the engine state and leaves the previous state in
    /// its place. Refused (State) while a note is held: the restored state
    /// would forget it and its note-off. O(1); no allocation or free.
    pub fn swap_snapshot(&mut self, snapshot: &mut PreparedSnapshot) -> Result<(), InstanceError> {
        if self.held_notes() > 0 {
            return Err(InstanceError::State);
        }
        self.engine
            .adopt_state(&mut snapshot.state, &mut snapshot.spare);
        Ok(())
    }
    /// Returns the transport to a new instance's state (stopped, RNG at the
    /// creation seed). Actions, selected voice and accent are kept: they are
    /// control settings the host re-sends, not playback state. Refused
    /// (State) while a note is held. In place, allocating and freeing
    /// nothing (#429): the host transport (#441) resets on the process
    /// thread, so every play from the top renders the same notes.
    pub fn reset(&mut self) -> Result<(), InstanceError> {
        if self.held_notes() > 0 {
            return Err(InstanceError::State);
        }
        self.engine.reset_in_place(self.seed);
        Ok(())
    }
    /// Applies performance controls, with the binary `controls` record's
    /// domain: bits 0..=3, values within present, voice 0..=3, finite accent.
    pub fn controls(&mut self, controls: Controls) -> Result<(), InstanceError> {
        let Controls {
            present,
            values,
            selected_voice,
            accent,
        } = controls;
        if present > 15
            || values & !present != 0
            || selected_voice.is_some_and(|v| v > 3)
            || accent.is_some_and(|a| !a.is_finite())
        {
            return Err(InstanceError::InvalidArgument);
        }
        let actions = &mut self.engine.state.actions;
        for (bit, action) in [
            &mut actions.hold,
            &mut actions.sync,
            &mut actions.flip,
            &mut actions.transpose,
        ]
        .into_iter()
        .enumerate()
        {
            if present & (1 << bit) != 0 {
                *action = values & (1 << bit) != 0;
            }
        }
        if let Some(voice) = selected_voice {
            self.engine.state.selected_voice = usize::from(voice);
        }
        if let Some(accent) = accent {
            self.engine.accent = accent;
        }
        Ok(())
    }
    /// Follows the host's time signature (#457): `numerator` over
    /// `denominator` (1..=99 over a power of two to 32), with a bar starting
    /// on beat `anchor`, replaces the patch's signatures for every pace
    /// counted in bars; `numerator` 0 goes back to the patch's. `now` is the
    /// beat the next render starts from: a pending bar-paced step or dot is
    /// re-timed from where it started, and lands no earlier than `now`
    /// (Engine::set_host_meter). Allocates nothing.
    pub fn set_host_meter(
        &mut self,
        numerator: u32,
        denominator: u32,
        anchor: f64,
        now: f64,
    ) -> Result<(), InstanceError> {
        if !anchor.is_finite() || !now.is_finite() {
            return Err(InstanceError::InvalidArgument);
        }
        let meter = match numerator {
            0 => None,
            1..=99 if matches!(denominator, 1 | 2 | 4 | 8 | 16 | 32) => Some(HostMeter {
                anchor,
                numerator: f64::from(numerator),
                denominator: f64::from(denominator),
            }),
            _ => return Err(InstanceError::InvalidArgument),
        };
        self.engine.set_host_meter(meter, now);
        Ok(())
    }
    /// Queues the step (0..=63) the sequencer enters next, or clears the
    /// queue with `NONE`.
    pub fn queue(&mut self, step: u8) -> Result<(), InstanceError> {
        self.engine.state.runtime.queued = step_arg(step)?;
        Ok(())
    }
    /// Starts the transport at `beat` (finite), from `from_step` (0..=63) or
    /// the first playable step (`NONE`). Resets the runtime in place;
    /// allocates and frees nothing. Refused (State) while a note is held,
    /// changing nothing: a restart would forget the note without its
    /// note-off and leave it stuck in the host's instrument, so callers stop
    /// or panic first (those emit the note-offs). The browser's engine
    /// restarts over held notes; only the native instance refuses.
    pub fn start(&mut self, beat: f64, from_step: u8) -> Result<(), InstanceError> {
        let from = step_arg(from_step)?;
        if !beat.is_finite() {
            return Err(InstanceError::InvalidArgument);
        }
        if self.held_notes() > 0 {
            return Err(InstanceError::State);
        }
        self.engine.start(beat, from);
        Ok(())
    }
    /// Releases every held note at `beat` (finite) into `out` and halts the
    /// transport. Refused (Capacity) unless every note-off fits, in which
    /// case nothing changes.
    pub fn stop(
        &mut self,
        beat: f64,
        out: &mut [MaybeUninit<EventRecord>],
    ) -> Result<usize, InstanceError> {
        if !beat.is_finite() {
            return Err(InstanceError::InvalidArgument);
        }
        let held = self.held_notes();
        if held > out.len() || held > self.staging.capacity() {
            return Err(InstanceError::Capacity);
        }
        self.staging.clear();
        self.engine.stop_into(beat, &mut self.staging);
        Ok(self.drain(out))
    }
    /// A stop that also forgets the queued step: the host's MIDI panic.
    pub fn panic(
        &mut self,
        beat: f64,
        out: &mut [MaybeUninit<EventRecord>],
    ) -> Result<usize, InstanceError> {
        let written = self.stop(beat, out)?;
        self.engine.state.runtime.queued = None;
        Ok(written)
    }
    /// Renders towards `to` (finite) for at most `budget` work units, and at
    /// most as many as fit in `out` and the reserved capacity, writing the
    /// events to the front of `out`. Not done: call again with the same `to`
    /// to continue. Refused (Capacity) while started if not even one work
    /// unit fits, before any state changes.
    pub fn render(
        &mut self,
        to: f64,
        budget: u32,
        out: &mut [MaybeUninit<EventRecord>],
    ) -> Result<Rendered, InstanceError> {
        if !to.is_finite() {
            return Err(InstanceError::InvalidArgument);
        }
        let room = out.len().min(self.staging.capacity());
        let units = room / self.events_per_unit();
        if units == 0 && budget > 0 && self.engine.state.runtime.started {
            return Err(InstanceError::Capacity);
        }
        let budget = usize::try_from(budget).unwrap_or(usize::MAX);
        let run = budget.min(units);
        self.staging.clear();
        let rendered = self.engine.render_into(to, run, &mut self.staging);
        // `run <= room / per-unit bound`, so this is unreachable unless the
        // bound in binary::unit_records is wrong. The engine has advanced by
        // then, so report it as an error rather than silently truncate (and
        // not with a panic, which would abort the host).
        if self.staging.len() > room {
            self.staging.clear();
            return Err(InstanceError::Capacity);
        }
        let written = self.drain(out);
        Ok(Rendered {
            done: rendered.done,
            beat: rendered.beat,
            spent: u32::try_from(rendered.spent).unwrap_or(u32::MAX),
            written: u32::try_from(written).unwrap_or(u32::MAX),
            capacity_limited: !rendered.done && run < budget,
        })
    }
    /// The transport status.
    #[allow(
        clippy::cast_possible_truncation,
        reason = "position < 64 (validation::snapshot)"
    )]
    pub fn status(&self) -> Status {
        let r = &self.engine.state.runtime;
        Status {
            position: r.position as u32,
            is_started: r.started,
            next_step_beat: r.next_seq_beat,
        }
    }
    /// The engine state for a saved project (#429): an MSQB command message
    /// whose one record is `restore`, which `prepare_snapshot` reads back.
    ///
    /// Saved-state policy: the transport is stopped and reset in place, as
    /// `start` would reset it — no held notes, no queued step, no transport
    /// beats (a DAW restores wall-clock position itself, and a saved held
    /// note could only ever be a stuck one). What a later `start` keeps is
    /// kept: the RNG, the actions, the navigation direction and the selected
    /// voice, so a restored project plays on as the saved one would have.
    /// Allocates; control side, never overlapping a process call on this
    /// instance (the caller serializes, as for every handle).
    pub fn export_snapshot(&self) -> Result<Vec<u8>, PrepareError> {
        let mut state = self.engine.state.clone();
        let _envelope = state.runtime.restart(&self.engine.index.patch);
        let snapshot = binary::value::to_value(&state).map_err(prepare_error)?;
        binary::command_message(
            binary::tag::RESTORE,
            binary::value::Value::object([("snapshot", snapshot)]),
        )
        .map_err(prepare_error)
    }
    /// Copies the staged events to the front of `out` (callers checked they
    /// fit) and empties the staging vector without freeing it. `out` may be
    /// uninitialised caller memory, so it is only written, never read.
    fn drain(&mut self, out: &mut [MaybeUninit<EventRecord>]) -> usize {
        let mut written = 0;
        for (slot, event) in out.iter_mut().zip(self.staging.iter()) {
            slot.write(record(event));
            written += 1;
        }
        self.staging.clear();
        written
    }
}
fn step_arg(step: u8) -> Result<Option<usize>, InstanceError> {
    match step {
        NONE => Ok(None),
        0..=63 => Ok(Some(usize::from(step))),
        _ => Err(InstanceError::InvalidArgument),
    }
}

// === Stress: the largest native patch ===
// Real-time safety at the bounds (#424): a patch at every validated maximum
// (64 steps of 16 notes, 4 voices of 16 ratchet-4 dots, 8 mod outputs) with
// steps at MAX_STEP_ENVELOPES envelopes, modulations on actions, rules,
// programs, transpose, sync and note count, and random+ direction, prepared
// through the real MSQB path. Holds the zero-allocation contract at sizes
// the fixtures never reach.
#[cfg(test)]
mod stress {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    use super::*;
    use crate::binary::{encode, value, Header, Packet, Record};
    use crate::io_allocation_tests::measured;
    use serde_json::{json, Value};

    /// A patch at every validated maximum: `dense` steps hold `per_dense`
    /// envelopes and every other step 16, all ramping at every sample.
    fn max_patch(dense: &[usize], per_dense: usize) -> Value {
        let steps: Vec<Value> = (0..64)
            .map(|step| {
                let count = if dense.contains(&step) { per_dense } else { 16 };
                let envelopes: Vec<Value> = (0..count)
                    .map(|k| {
                        json!({
                            "id": step * 10_000 + k, "cc": k % 128, "channel": 1 + k / 128 % 16,
                            "shape": "ramps",
                            "points": [{ "time": 0, "value": 0 }, { "time": 4, "value": 127 }],
                        })
                    })
                    .collect();
                json!({
                    "notes": (0..16).map(|n| 36 + n * 3 + step % 5).collect::<Vec<_>>(),
                    "envelopes": envelopes,
                    "state": "normal",
                    "jump": {
                        "rule": { "kind": "times", "n": 3 }, "probability": 50,
                        "dest": (step + 5) % 64, "normal": null,
                    },
                })
            })
            .collect();
        let articulations = ["none", "tie", "hold"];
        let rules = ["shuffle", "norepeat", "walk", "random"];
        let voices: Vec<Value> = (0..4)
            .map(|v| {
                let pattern: Vec<Value> = (0..16)
                    .map(|d| {
                        json!({
                            "on": true, "articulation": articulations[d % 3], "accent": "+",
                            "velocityOffset": 0, "ratchet": 4, "probability": 100,
                            "condition": "always",
                        })
                    })
                    .collect();
                json!({
                    "enabled": true, "pace": "32ndT", "gate": 0.9, "rule": rules[v],
                    "transposeAmt": 0, "transposeFit": "up", "patternLength": 16,
                    "pattern": pattern, "velocity": 100, "channel": v + 1, "program": v,
                })
            })
            .collect();
        let sources = [
            "seqX",
            "seqY",
            "phase",
            "actionOr",
            "voice1Random",
            "voice2Random",
            "voice3Random",
            "voice4Random",
        ];
        let mod_outs: Vec<Value> = sources
            .iter()
            .enumerate()
            .map(|(i, s)| json!({ "source": s, "enabled": true, "cc": 100 + i, "min": 0, "max": 127 }))
            .collect();
        let modulation =
            |kind: &str, setting: &str, voice: Value, cc: u8, from: Value, to: Value| {
                json!({
                    "target": { "kind": kind, "setting": setting, "voice": voice, "dot": null },
                    "cc": cc, "from": from, "to": to,
                })
            };
        let none = Value::Null;
        let mut modulations = vec![
            json!({
                "target": { "kind": "dot", "setting": "ratchet", "voice": 0, "dot": 0 },
                "cc": 3, "from": 1, "to": 4,
            }),
            modulation("voice", "transposeAmt", json!(0), 4, json!(-24), json!(24)),
            modulation(
                "sequencer",
                "syncVoices",
                none.clone(),
                5,
                json!(false),
                json!(true),
            ),
            modulation(
                "sequencer",
                "maxNotesPerStep",
                none.clone(),
                6,
                json!(1),
                json!(4),
            ),
            modulation("action", "flip", none.clone(), 7, json!(false), json!(true)),
            modulation(
                "action",
                "transpose",
                none.clone(),
                8,
                json!(false),
                json!(true),
            ),
            modulation("action", "sync", json!(1), 9, json!(false), json!(true)),
        ];
        for v in 0..4 {
            modulations.push(modulation(
                "voice",
                "program",
                json!(v),
                1,
                json!(0),
                json!(127),
            ));
            modulations.push(modulation(
                "voice",
                "rule",
                json!(v),
                2,
                json!("nth"),
                json!("norepeat"),
            ));
        }
        json!({
            "size": 64, "loop": { "mode": "all", "end": 63 }, "maxNotesPerStep": 16,
            "syncVoices": false, "pace": "32ndT", "direction": "random+", "transposeAmt": 0,
            "transposeFit": "up",
            "scale": { "tonic": 2, "name": "dorian", "steps": [0, 2, 3, 5, 7, 9, 10], "fit": "up" },
            "steps": steps, "voices": voices, "modOuts": mod_outs, "modulations": modulations,
        })
    }
    /// The MSQB message prepare_patch reads: one runtimePatch (20) record.
    fn message(patch: &Value) -> Vec<u8> {
        encode(&Packet {
            header: Header {
                group: 1,
                ..Header::default()
            },
            records: vec![Record {
                tag: 20,
                payload: vec![],
                cold: Some(value::to_value(&json!({ "patch": patch })).unwrap()),
            }],
        })
        .unwrap()
    }
    fn instance(patch: &Value, capacity: usize) -> Instance {
        let prepared = prepare_patch(&message(patch)).unwrap();
        Instance::new(prepared, 7, 20.0, capacity)
            .map_err(|(e, _)| e)
            .unwrap()
    }
    /// Counts note-ons and CCs among the first `written` records of `out`.
    fn tally(out: &[MaybeUninit<EventRecord>], written: u32, counts: &mut [usize; 2]) {
        for slot in &out[..written as usize] {
            // SAFETY: render wrote the first `written` slots.
            let record = unsafe { slot.assume_init() };
            match record.kind {
                kind::NOTE_ON => counts[0] += 1,
                kind::CC => counts[1] += 1,
                _ => (),
            }
        }
    }
    /// Renders towards `to` until done.
    fn render(
        i: &mut Instance,
        to: f64,
        out: &mut [MaybeUninit<EventRecord>],
        counts: &mut [usize; 2],
    ) {
        loop {
            let r = i.render(to, u32::MAX, out).unwrap();
            tally(out, r.written, counts);
            if r.done {
                return;
            }
        }
    }
    const DENSE: [usize; 4] = [0, 1, 2, 3];

    #[test]
    fn max_size_patch_renders_swaps_stops_and_panics_without_allocating() {
        let capacity = binary::unit_records(MAX_STEP_ENVELOPES) * 4;
        let mut i = instance(&max_patch(&DENSE, MAX_STEP_ENVELOPES), capacity);
        let mut other = prepare_patch(&message(&max_patch(&[60, 61], 300))).unwrap();
        let mut out = vec![MaybeUninit::uninit(); capacity];
        let mut counts = [0; 2];
        let allocations = measured(|| {
            i.start(0.0, NONE).unwrap();
            // With size fixed at 64, random+ visits the four dense steps less
            // often than when the old size modulation narrowed the sequence.
            for block in 1..=192 {
                render(&mut i, f64::from(block) * 0.125, &mut out, &mut counts);
            }
            i.swap_patch(&mut other);
            render(&mut i, 26.0, &mut out, &mut counts);
            i.stop(26.0, &mut out).unwrap();
            i.start(26.0, 0).unwrap();
            render(&mut i, 28.0, &mut out, &mut counts);
            i.panic(28.0, &mut out).unwrap();
        });
        assert!(counts[0] > 500, "note-ons, CCs: {counts:?}");
        assert!(counts[1] > 50_000, "note-ons, CCs: {counts:?}");
        assert_eq!(allocations, (0, 0, 0), "allocations, reallocations, frees");
    }
    #[test]
    fn patch_with_a_step_past_the_envelope_bound_is_refused_as_a_limit() {
        let refused = prepare_patch(&message(&max_patch(&[5], MAX_STEP_ENVELOPES + 1)));
        assert!(refused.is_err_and(|e| e.is_limit()));
        assert!(prepare_patch(&message(&max_patch(&[5], MAX_STEP_ENVELOPES))).is_ok());
    }
    /// A mid-step patch swap leaves the dedupe store full of the old patch's
    /// envelope IDs. The store must not grow on the process thread, and no
    /// CC may be dropped: each goes out again at every sample instead.
    #[test]
    fn full_dedupe_store_resends_ccs_instead_of_growing_or_dropping_them() {
        // Step 0 at the bound, with constant envelopes keyed from `base`;
        // one long step so the swap lands mid-step.
        let constant = |base: usize| {
            let mut patch = max_patch(&[0], MAX_STEP_ENVELOPES);
            patch["pace"] = json!("1bar");
            patch["direction"] = json!("fwd");
            patch["modulations"] = json!([]);
            let envelopes = patch["steps"][0]["envelopes"].as_array_mut().unwrap();
            for (k, e) in envelopes.iter_mut().enumerate() {
                e["id"] = json!(base + k);
                e["points"] = json!([{ "time": 0, "value": 64 }]);
            }
            patch
        };
        let capacity = binary::unit_records(MAX_STEP_ENVELOPES) * 4;
        let mut i = instance(&constant(0), capacity);
        let mut other = prepare_patch(&message(&constant(1_000_000))).unwrap();
        let mut out = vec![MaybeUninit::uninit(); capacity];
        let (mut before, mut after) = ([0; 2], [0; 2]);
        let allocations = measured(|| {
            i.start(0.0, 0).unwrap();
            render(&mut i, 0.5, &mut out, &mut before);
            i.swap_patch(&mut other);
            // Ten more envelope samples (1/48 beat apart), still on step 0.
            render(&mut i, 0.5 + 10.0 / 48.0, &mut out, &mut after);
        });
        assert_eq!(allocations, (0, 0, 0), "allocations, reallocations, frees");
        // Before the swap each CC went out once and was then deduplicated.
        assert!(
            (MAX_STEP_ENVELOPES..2 * MAX_STEP_ENVELOPES).contains(&before[1]),
            "{before:?}"
        );
        assert!(after[1] >= 10 * MAX_STEP_ENVELOPES, "{after:?}");
    }
    /// #457: a patch's signatures time its bar paces, and a host's meter
    /// replaces them, re-timing a step that landed on a bar line before the
    /// host reported the change, all without allocating.
    #[test]
    fn a_hosts_change_to_three_four_re_times_the_bar_step_already_running() {
        let bars = |signatures: Value| {
            let mut patch = max_patch(&[], 16);
            patch["pace"] = json!("1bar");
            patch["direction"] = json!("fwd");
            patch["modulations"] = json!([]);
            if !signatures.is_null() {
                patch["signatures"] = signatures;
            }
            patch
        };
        let capacity = binary::unit_records(16) * 4;
        let mut out = vec![MaybeUninit::uninit(); capacity];
        let mut counts = [0; 2];

        let mut patched = instance(
            &bars(json!([{ "bar": 2, "numerator": 3, "denominator": 4 }])),
            capacity,
        );
        patched.start(0.0, 0).unwrap();
        render(&mut patched, 4.5, &mut out, &mut counts);
        assert_eq!(
            patched.status().next_step_beat,
            7.0,
            "bar 2 of 3/4 ends on beat 7"
        );

        let mut i = instance(&bars(Value::Null), capacity);
        let allocations = measured(|| {
            i.set_host_meter(4, 4, 0.0, 0.0).unwrap();
            i.start(0.0, 0).unwrap();
            // the step on beat 4 lands in a block the host still calls 4/4
            render(&mut i, 4.25, &mut out, &mut counts);
            assert_eq!(i.status().next_step_beat, 8.0);
            // the next block reports 3/4 from the bar on beat 4
            i.set_host_meter(3, 4, 4.0, 4.25).unwrap();
            assert_eq!(i.status().next_step_beat, 7.0);
            render(&mut i, 7.5, &mut out, &mut counts);
            assert_eq!(i.status().next_step_beat, 10.0);
        });
        assert_eq!(allocations, (0, 0, 0), "allocations, reallocations, frees");
        assert!(
            i.set_host_meter(3, 6, 0.0, 0.0).is_err(),
            "6 isn't a power of two"
        );
        assert!(i.set_host_meter(100, 4, 0.0, 0.0).is_err());
    }
    /// Worst-case callback cost, recorded for #424. Run in release:
    /// `cargo test --release --lib max_patch_block_timing -- --ignored --nocapture`.
    #[test]
    #[ignore = "timing measurement; run in release with --ignored"]
    fn max_patch_block_timing() {
        let capacity = binary::unit_records(MAX_STEP_ENVELOPES) * 64;
        let mut i = instance(&max_patch(&DENSE, MAX_STEP_ENVELOPES), capacity);
        let mut out = vec![MaybeUninit::uninit(); capacity];
        let mut counts = [0; 2];
        // 512-sample blocks at 48 kHz and 200 BPM.
        let per_block = 512.0 / 48_000.0 * 200.0 / 60.0;
        i.start(0.0, NONE).unwrap();
        let mut worst = std::time::Duration::ZERO;
        let mut total = std::time::Duration::ZERO;
        let blocks = 4_000;
        for block in 1..=blocks {
            let t = std::time::Instant::now();
            render(&mut i, f64::from(block) * per_block, &mut out, &mut counts);
            let spent = t.elapsed();
            worst = worst.max(spent);
            total += spent;
        }
        println!(
            "max patch, {blocks} blocks of 512 samples: worst {worst:?}, mean {:?}, note-ons/CCs {counts:?}",
            total / blocks
        );
    }
}
