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
use crate::{
    binary,
    engine::Engine,
    model::{Event, Snapshot},
    modulation::Index,
};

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
            for (slot, dot) in dots.iter_mut().zip(voice_dots) {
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
/// A decoded and validated engine snapshot, ready for an O(1) adoption.
pub struct PreparedSnapshot(Snapshot);

fn prepare_error(e: binary::Error) -> PrepareError {
    PrepareError {
        code: e.code,
        message: e.message,
    }
}
/// Decodes an MSQB v1 command message holding exactly one `patch` (2) or
/// `runtimePatch` (20) record, validates it as the WASM receiver does, and
/// indexes it. Allocates; call it off the process thread.
pub fn prepare_patch(message: &[u8]) -> Result<PreparedPatch, PrepareError> {
    match binary::state(message).map_err(prepare_error)? {
        binary::State::Patch(patch) => Ok(PreparedPatch(Box::new(Index::new(*patch)))),
        binary::State::Snapshot(_) => Err(PrepareError {
            code: binary::code::MALFORMED,
            message: "Expected a patch or runtimePatch record".into(),
        }),
    }
}
/// Decodes an MSQB v1 command message holding exactly one `restore` (12)
/// record and validates its snapshot. Allocates; call it off the process
/// thread.
pub fn prepare_snapshot(message: &[u8]) -> Result<PreparedSnapshot, PrepareError> {
    match binary::state(message).map_err(prepare_error)? {
        binary::State::Snapshot(snapshot) => Ok(PreparedSnapshot(*snapshot)),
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
        Ok(Self {
            engine: Engine::from_index(*patch.0, seed, accent, None),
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
        std::mem::swap(&mut self.engine.state, &mut snapshot.0);
        Ok(())
    }
    /// Returns the transport to a new instance's state (stopped, RNG at the
    /// creation seed). Actions, selected voice and accent are kept: they are
    /// control settings the host re-sends, not playback state. Refused
    /// (State) while a note is held. Allocates; control side.
    pub fn reset(&mut self) -> Result<(), InstanceError> {
        if self.held_notes() > 0 {
            return Err(InstanceError::State);
        }
        let mut fresh = Engine::initial(&self.engine.index.patch, self.seed);
        fresh.actions = self.engine.state.actions.clone();
        fresh.selected_voice = self.engine.state.selected_voice;
        self.engine.state = fresh;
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
    /// Queues the step (0..=63) the sequencer enters next, or clears the
    /// queue with `NONE`.
    pub fn queue(&mut self, step: u8) -> Result<(), InstanceError> {
        self.engine.state.runtime.queued = step_arg(step)?;
        Ok(())
    }
    /// Starts the transport at `beat` (finite), from `from_step` (0..=63) or
    /// the first playable step (`NONE`). Rebuilds the runtime, which
    /// allocates today (#424).
    pub fn start(&mut self, beat: f64, from_step: u8) -> Result<(), InstanceError> {
        let from = step_arg(from_step)?;
        if !beat.is_finite() {
            return Err(InstanceError::InvalidArgument);
        }
        self.engine.start(beat, from);
        Ok(())
    }
    /// Releases every held note at `beat` (finite) into `out` and halts the
    /// transport. Refused (Capacity) unless every note-off fits, in which
    /// case nothing changes.
    pub fn stop(&mut self, beat: f64, out: &mut [EventRecord]) -> Result<usize, InstanceError> {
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
    pub fn panic(&mut self, beat: f64, out: &mut [EventRecord]) -> Result<usize, InstanceError> {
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
        out: &mut [EventRecord],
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
    /// Copies the staged events to the front of `out` (callers checked they
    /// fit) and empties the staging vector without freeing it.
    fn drain(&mut self, out: &mut [EventRecord]) -> usize {
        let mut written = 0;
        for (slot, event) in out.iter_mut().zip(self.staging.iter()) {
            *slot = record(event);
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
