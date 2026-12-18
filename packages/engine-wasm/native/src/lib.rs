// midiseq-native: the versioned, per-instance C ABI the VST3 shell links
// (#423). The header `include/midiseq_engine.h` is hand-written and is the
// contract; this file implements it over `midiseq_engine::instance`.
//
// Invariants:
// - No global or thread-local state. Every engine, patch and snapshot is a
//   separately boxed handle the caller owns; two engines share nothing, so
//   they may run on different threads at once. One handle must not be used
//   from two threads at once (the caller serializes; #424 owns the lock-free
//   control/process handoff).
// - Panics never unwind into C++. The release profile is `panic = "abort"`,
//   and since Rust 1.81 a panic escaping an `extern "C"` fn aborts in every
//   profile. There is deliberately no `catch_unwind`: under abort it would
//   catch nothing, and pretending otherwise hides that a panic is a host
//   crash. The defence is that no reachable path panics: every pointer,
//   length, struct size and value is checked before use, and the engine's
//   own indexing is bounded by the validators (clippy's indexing lints).
//   Allocation failure in prepare/create aborts like any Rust allocation,
//   except the event reservation, which reports MIDISEQ_ERR_ALLOCATION.
// - A refused call changes nothing and writes no event slot; `*out_written`
//   (when non-null) is 0 after any error.
// - Layouts here are the header's: compile-time asserts below and
//   static_asserts in tests/c/two_instances.cpp pin sizes and offsets.
// - Bump MIDISEQ_ABI_VERSION for any change to a signature, layout, result
//   code or documented semantics.
#![allow(
    clippy::missing_safety_doc,
    reason = "the safety contract of every function is in midiseq_engine.h"
)]
use midiseq_engine::document::{self, FileError, FileErrorKind};
use midiseq_engine::instance::{
    self, Controls, EventRecord, Instance, InstanceError, PrepareError, PreparedPatch,
    PreparedSnapshot,
};
use std::{mem::MaybeUninit, ptr};

// 2 (#429): documents, snapshot export, bytes, MIDISEQ_ERR_VERSION.
pub const MIDISEQ_ABI_VERSION: u32 = 3;

// === Result codes ===
pub type MidiseqResult = i32;
pub const MIDISEQ_OK: MidiseqResult = 0;
pub const MIDISEQ_PARTIAL: MidiseqResult = 1;
pub const MIDISEQ_ERR_NULL: MidiseqResult = -1;
pub const MIDISEQ_ERR_ABI: MidiseqResult = -2;
pub const MIDISEQ_ERR_INVALID_ARGUMENT: MidiseqResult = -3;
pub const MIDISEQ_ERR_MALFORMED: MidiseqResult = -4;
pub const MIDISEQ_ERR_LIMIT: MidiseqResult = -5;
pub const MIDISEQ_ERR_CAPACITY: MidiseqResult = -6;
pub const MIDISEQ_ERR_STATE: MidiseqResult = -7;
pub const MIDISEQ_ERR_ALLOCATION: MidiseqResult = -8;

fn code(error: InstanceError) -> MidiseqResult {
    match error {
        InstanceError::InvalidArgument => MIDISEQ_ERR_INVALID_ARGUMENT,
        InstanceError::Capacity => MIDISEQ_ERR_CAPACITY,
        InstanceError::State => MIDISEQ_ERR_STATE,
        InstanceError::Allocation => MIDISEQ_ERR_ALLOCATION,
    }
}

// === C records ===
pub type MidiseqEvent = EventRecord;

#[repr(C)]
pub struct MidiseqEngineConfig {
    pub struct_size: u32,
    pub abi_version: u32,
    pub seed: u32,
    pub event_capacity: u32,
    pub accent_amount: f64,
}
#[repr(C)]
pub struct MidiseqControls {
    pub struct_size: u32,
    pub present: u8,
    pub values: u8,
    pub selected_voice: u8,
    pub has_accent: u8,
    pub accent_amount: f64,
}
#[repr(C)]
#[derive(Default)]
pub struct MidiseqRender {
    pub beat: f64,
    pub spent: u32,
    pub written: u32,
    pub done: u8,
    pub capacity_limited: u8,
    pub reserved: [u8; 6],
}
#[repr(C)]
#[derive(Default)]
pub struct MidiseqEngineStatus {
    pub next_step_beat: f64,
    pub position: u32,
    pub is_started: u8,
    pub reserved: [u8; 3],
}
#[repr(C)]
#[derive(Default)]
pub struct MidiseqCapacity {
    pub events_per_unit: u32,
    pub event_capacity: u32,
    pub held_notes: u32,
    pub reserved: u32,
}
pub const MIDISEQ_ERROR_MESSAGE_BYTES: usize = 248;
#[repr(C)]
pub struct MidiseqError {
    pub wire_code: u32,
    pub message_len: u32,
    pub message: [u8; MIDISEQ_ERROR_MESSAGE_BYTES],
}
const _: () = {
    use std::mem::{align_of, offset_of, size_of};
    assert!(size_of::<MidiseqEngineConfig>() == 24 && align_of::<MidiseqEngineConfig>() == 8);
    assert!(offset_of!(MidiseqEngineConfig, accent_amount) == 16);
    assert!(size_of::<MidiseqControls>() == 16);
    assert!(offset_of!(MidiseqControls, accent_amount) == 8);
    assert!(size_of::<MidiseqRender>() == 24);
    assert!(offset_of!(MidiseqRender, done) == 16);
    assert!(size_of::<MidiseqEngineStatus>() == 16);
    assert!(size_of::<MidiseqCapacity>() == 16);
    assert!(size_of::<MidiseqError>() == 256);
    assert!(size_of::<MidiseqEvent>() == 40 && align_of::<MidiseqEvent>() == 8);
};

// === Handles ===
/// Opaque engine handle (`MidiseqEngine*`).
pub struct MidiseqEngine(Instance);
/// Opaque prepared-patch handle (`MidiseqPatch*`).
pub struct MidiseqPatch(PreparedPatch);
/// Opaque prepared-snapshot handle (`MidiseqSnapshot*`).
pub struct MidiseqSnapshot(PreparedSnapshot);
// Each handle may be created on one thread and used or destroyed on another.
const _: () = {
    const fn send<T: Send>() {}
    send::<MidiseqEngine>();
    send::<MidiseqPatch>();
    send::<MidiseqSnapshot>();
};

/// Borrows `len` input bytes of a prepare call; `len == 0` needs no pointer.
/// A LIMIT refusal fills `out_error` like a decoder LIMIT does: the header
/// promises a diagnostic for every MALFORMED or LIMIT result.
unsafe fn input<'a>(
    bytes: *const u8,
    len: usize,
    out_error: *mut MidiseqError,
) -> Result<&'a [u8], MidiseqResult> {
    if len == 0 {
        return Ok(&[]);
    }
    if bytes.is_null() {
        return Err(MIDISEQ_ERR_NULL);
    }
    // MAX_BYTES (32 MiB) keeps the slice far inside isize::MAX; the decoder
    // would refuse a longer message anyway.
    if len > midiseq_engine::instance::MAX_MESSAGE_BYTES {
        write_error(out_error, &PrepareError::too_long());
        return Err(MIDISEQ_ERR_LIMIT);
    }
    Ok(std::slice::from_raw_parts(bytes, len))
}
/// Borrows the caller's event buffer; `capacity == 0` needs no pointer.
/// As `MaybeUninit`: the caller may pass uninitialised memory (the C++ test
/// passes `MidiseqEvent offs[4]`), so it is only ever written, never read;
/// a `&mut [MidiseqEvent]` over it would be undefined behaviour.
unsafe fn events<'a>(
    events: *mut MidiseqEvent,
    capacity: u32,
) -> Result<&'a mut [MaybeUninit<MidiseqEvent>], MidiseqResult> {
    if capacity == 0 {
        return Ok(&mut []);
    }
    if events.is_null() {
        return Err(MIDISEQ_ERR_NULL);
    }
    if !events.is_aligned() {
        return Err(MIDISEQ_ERR_INVALID_ARGUMENT);
    }
    let capacity = usize::try_from(capacity).map_err(|_| MIDISEQ_ERR_INVALID_ARGUMENT)?;
    Ok(std::slice::from_raw_parts_mut(events.cast(), capacity))
}
unsafe fn write_error(out: *mut MidiseqError, error: &PrepareError) {
    let Some(out) = out.as_mut() else {
        return;
    };
    out.wire_code = u32::from(error.code);
    out.message = [0; MIDISEQ_ERROR_MESSAGE_BYTES];
    // Truncate on a char boundary, leaving a terminating NUL.
    let mut end = error.message.len().min(MIDISEQ_ERROR_MESSAGE_BYTES - 1);
    while !error.message.is_char_boundary(end) {
        end -= 1;
    }
    let bytes = error.message.as_bytes().get(..end).unwrap_or_default();
    for (slot, byte) in out.message.iter_mut().zip(bytes) {
        *slot = *byte;
    }
    out.message_len = u32::try_from(end).unwrap_or(0);
}
fn prepare_code(error: &PrepareError) -> MidiseqResult {
    if error.is_limit() {
        MIDISEQ_ERR_LIMIT
    } else {
        MIDISEQ_ERR_MALFORMED
    }
}

// === Version ===
#[no_mangle]
pub extern "C" fn midiseq_abi_version() -> u32 {
    MIDISEQ_ABI_VERSION
}

// === Preparation (control side) ===
#[no_mangle]
pub unsafe extern "C" fn midiseq_patch_prepare(
    bytes: *const u8,
    len: usize,
    out_patch: *mut *mut MidiseqPatch,
    out_error: *mut MidiseqError,
) -> MidiseqResult {
    let Some(out_patch) = out_patch.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    *out_patch = ptr::null_mut();
    let message = match input(bytes, len, out_error) {
        Ok(message) => message,
        Err(code) => return code,
    };
    match instance::prepare_patch(message) {
        Ok(patch) => {
            *out_patch = Box::into_raw(Box::new(MidiseqPatch(patch)));
            MIDISEQ_OK
        }
        Err(error) => {
            write_error(out_error, &error);
            prepare_code(&error)
        }
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_patch_destroy(patch: *mut MidiseqPatch) {
    if !patch.is_null() {
        drop(Box::from_raw(patch));
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_snapshot_prepare(
    bytes: *const u8,
    len: usize,
    out_snapshot: *mut *mut MidiseqSnapshot,
    out_error: *mut MidiseqError,
) -> MidiseqResult {
    let Some(out_snapshot) = out_snapshot.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    *out_snapshot = ptr::null_mut();
    let message = match input(bytes, len, out_error) {
        Ok(message) => message,
        Err(code) => return code,
    };
    match instance::prepare_snapshot(message) {
        Ok(snapshot) => {
            *out_snapshot = Box::into_raw(Box::new(MidiseqSnapshot(snapshot)));
            MIDISEQ_OK
        }
        Err(error) => {
            write_error(out_error, &error);
            prepare_code(&error)
        }
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_snapshot_destroy(snapshot: *mut MidiseqSnapshot) {
    if !snapshot.is_null() {
        drop(Box::from_raw(snapshot));
    }
}

// === Lifetime (control side) ===
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_create(
    config: *const MidiseqEngineConfig,
    patch_inout: *mut *mut MidiseqPatch,
    out_engine: *mut *mut MidiseqEngine,
) -> MidiseqResult {
    let (Some(config), Some(patch_inout), Some(out_engine)) =
        (config.as_ref(), patch_inout.as_mut(), out_engine.as_mut())
    else {
        return MIDISEQ_ERR_NULL;
    };
    *out_engine = ptr::null_mut();
    if config.struct_size as usize != std::mem::size_of::<MidiseqEngineConfig>()
        || config.abi_version != MIDISEQ_ABI_VERSION
    {
        return MIDISEQ_ERR_ABI;
    }
    if patch_inout.is_null() {
        return MIDISEQ_ERR_NULL;
    }
    let Ok(capacity) = usize::try_from(config.event_capacity) else {
        return MIDISEQ_ERR_INVALID_ARGUMENT;
    };
    // Take the patch; on refusal put it back into the SAME allocation, so the
    // caller's pointer stays valid and unchanged (a copy of it held elsewhere
    // must not dangle), and the refusal path allocates nothing. Viewing the
    // box as MaybeUninit lets the value move out and back in without the box
    // dropping it; freeing a MaybeUninit box frees memory only.
    let mut slot = Box::from_raw((*patch_inout).cast::<std::mem::MaybeUninit<MidiseqPatch>>());
    let MidiseqPatch(patch) = slot.assume_init_read();
    match Instance::new(patch, config.seed, config.accent_amount, capacity) {
        Ok(engine) => {
            drop(slot);
            *patch_inout = ptr::null_mut();
            *out_engine = Box::into_raw(Box::new(MidiseqEngine(engine)));
            MIDISEQ_OK
        }
        Err((error, patch)) => {
            slot.write(MidiseqPatch(patch));
            *patch_inout = Box::into_raw(slot).cast::<MidiseqPatch>();
            code(error)
        }
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_destroy(engine: *mut MidiseqEngine) {
    if !engine.is_null() {
        drop(Box::from_raw(engine));
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_reserve_events(
    engine: *mut MidiseqEngine,
    capacity: u32,
) -> MidiseqResult {
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    let Ok(capacity) = usize::try_from(capacity) else {
        return MIDISEQ_ERR_INVALID_ARGUMENT;
    };
    engine
        .0
        .reserve_events(capacity)
        .map_or_else(code, |()| MIDISEQ_OK)
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_reset(engine: *mut MidiseqEngine) -> MidiseqResult {
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    engine.0.reset().map_or_else(code, |()| MIDISEQ_OK)
}

// === Adoption (process-thread safe: O(1), no allocation or free) ===
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_swap_patch(
    engine: *mut MidiseqEngine,
    patch_inout: *mut *mut MidiseqPatch,
) -> MidiseqResult {
    let (Some(engine), Some(patch_inout)) = (engine.as_mut(), patch_inout.as_mut()) else {
        return MIDISEQ_ERR_NULL;
    };
    let Some(patch) = patch_inout.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    engine.0.swap_patch(&mut patch.0);
    MIDISEQ_OK
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_swap_snapshot(
    engine: *mut MidiseqEngine,
    snapshot_inout: *mut *mut MidiseqSnapshot,
) -> MidiseqResult {
    let (Some(engine), Some(snapshot_inout)) = (engine.as_mut(), snapshot_inout.as_mut()) else {
        return MIDISEQ_ERR_NULL;
    };
    let Some(snapshot) = snapshot_inout.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    engine
        .0
        .swap_snapshot(&mut snapshot.0)
        .map_or_else(code, |()| MIDISEQ_OK)
}

// === Performance and transport ===
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_set_controls(
    engine: *mut MidiseqEngine,
    controls: *const MidiseqControls,
) -> MidiseqResult {
    let (Some(engine), Some(controls)) = (engine.as_mut(), controls.as_ref()) else {
        return MIDISEQ_ERR_NULL;
    };
    if controls.struct_size as usize != std::mem::size_of::<MidiseqControls>() {
        return MIDISEQ_ERR_ABI;
    }
    let selected_voice = match controls.selected_voice {
        instance::NONE => None,
        voice => Some(voice),
    };
    let accent = match controls.has_accent {
        0 => None,
        1 => Some(controls.accent_amount),
        _ => return MIDISEQ_ERR_INVALID_ARGUMENT,
    };
    engine
        .0
        .controls(Controls {
            present: controls.present,
            values: controls.values,
            selected_voice,
            accent,
        })
        .map_or_else(code, |()| MIDISEQ_OK)
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_set_host_meter(
    engine: *mut MidiseqEngine,
    numerator: u32,
    denominator: u32,
    anchor_beat: f64,
    now_beat: f64,
) -> MidiseqResult {
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    engine
        .0
        .set_host_meter(numerator, denominator, anchor_beat, now_beat)
        .map_or_else(code, |()| MIDISEQ_OK)
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_queue(
    engine: *mut MidiseqEngine,
    step: u8,
) -> MidiseqResult {
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    engine.0.queue(step).map_or_else(code, |()| MIDISEQ_OK)
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_start(
    engine: *mut MidiseqEngine,
    beat: f64,
    from_step: u8,
) -> MidiseqResult {
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    engine
        .0
        .start(beat, from_step)
        .map_or_else(code, |()| MIDISEQ_OK)
}
/// Shared body of stop and panic: validates the buffer, then releases.
unsafe fn release(
    engine: *mut MidiseqEngine,
    buffer: *mut MidiseqEvent,
    capacity: u32,
    out_written: *mut u32,
    call: impl FnOnce(&mut Instance, &mut [MaybeUninit<MidiseqEvent>]) -> Result<usize, InstanceError>,
) -> MidiseqResult {
    let Some(out_written) = out_written.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    *out_written = 0;
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    let out = match events(buffer, capacity) {
        Ok(out) => out,
        Err(code) => return code,
    };
    match call(&mut engine.0, out) {
        Ok(written) => {
            *out_written = u32::try_from(written).unwrap_or(0);
            MIDISEQ_OK
        }
        Err(error) => code(error),
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_stop(
    engine: *mut MidiseqEngine,
    beat: f64,
    events: *mut MidiseqEvent,
    capacity: u32,
    out_written: *mut u32,
) -> MidiseqResult {
    release(engine, events, capacity, out_written, |e, out| {
        e.stop(beat, out)
    })
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_panic(
    engine: *mut MidiseqEngine,
    beat: f64,
    events: *mut MidiseqEvent,
    capacity: u32,
    out_written: *mut u32,
) -> MidiseqResult {
    release(engine, events, capacity, out_written, |e, out| {
        e.panic(beat, out)
    })
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_render(
    engine: *mut MidiseqEngine,
    to_beat: f64,
    budget: u32,
    buffer: *mut MidiseqEvent,
    capacity: u32,
    out_render: *mut MidiseqRender,
) -> MidiseqResult {
    let Some(out_render) = out_render.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    *out_render = MidiseqRender::default();
    let Some(engine) = engine.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    let out = match events(buffer, capacity) {
        Ok(out) => out,
        Err(code) => return code,
    };
    match engine.0.render(to_beat, budget, out) {
        Ok(rendered) => {
            *out_render = MidiseqRender {
                beat: rendered.beat,
                spent: rendered.spent,
                written: rendered.written,
                done: u8::from(rendered.done),
                capacity_limited: u8::from(rendered.capacity_limited),
                reserved: [0; 6],
            };
            if rendered.done {
                MIDISEQ_OK
            } else {
                MIDISEQ_PARTIAL
            }
        }
        Err(error) => code(error),
    }
}

// === Status ===
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_status(
    engine: *const MidiseqEngine,
    out_status: *mut MidiseqEngineStatus,
) -> MidiseqResult {
    let (Some(engine), Some(out_status)) = (engine.as_ref(), out_status.as_mut()) else {
        return MIDISEQ_ERR_NULL;
    };
    let status = engine.0.status();
    *out_status = MidiseqEngineStatus {
        next_step_beat: status.next_step_beat,
        position: status.position,
        is_started: u8::from(status.is_started),
        reserved: [0; 3],
    };
    MIDISEQ_OK
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_capacity(
    engine: *const MidiseqEngine,
    out_capacity: *mut MidiseqCapacity,
) -> MidiseqResult {
    let (Some(engine), Some(out_capacity)) = (engine.as_ref(), out_capacity.as_mut()) else {
        return MIDISEQ_ERR_NULL;
    };
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    *out_capacity = MidiseqCapacity {
        events_per_unit: count(engine.0.events_per_unit()),
        event_capacity: count(engine.0.event_capacity()),
        held_notes: count(engine.0.held_notes()),
        reserved: 0,
    };
    MIDISEQ_OK
}

// === Saved state (control side, #429) ===
// Documents: a midiseq file (any version up to MIDISEQ_FILE_VERSION) read,
// migrated and derived by `midiseq_engine::document`, which is held to the
// browser's own parseFile/enginePatch by generated fixtures. Bytes: an
// owned buffer handed out by an export.
pub const MIDISEQ_ERR_VERSION: MidiseqResult = -9;
pub const MIDISEQ_FILE_VERSION: u32 = document::FILE_VERSION;
pub const MIDISEQ_MAX_FILE_BYTES: usize = document::MAX_FILE_BYTES;

/// Opaque prepared-document handle (`MidiseqDocument*`): the migrated patch
/// as canonical JSON, and the engine's patch until it is taken.
pub struct MidiseqDocument {
    saved_version: u32,
    patch_json: Vec<u8>,
    patch: Option<PreparedPatch>,
}
/// Opaque owned byte buffer (`MidiseqBytes*`).
pub struct MidiseqBytes(Vec<u8>);
const _: () = {
    const fn send<T: Send>() {}
    send::<MidiseqDocument>();
    send::<MidiseqBytes>();
};

unsafe fn write_file_error(out: *mut MidiseqError, error: &FileError) -> MidiseqResult {
    let (code, wire) = match error.kind {
        FileErrorKind::Limit => (MIDISEQ_ERR_LIMIT, 2),
        FileErrorKind::Newer => (MIDISEQ_ERR_VERSION, 0),
        FileErrorKind::NotJson | FileErrorKind::Invalid => (MIDISEQ_ERR_MALFORMED, 0),
    };
    write_error(
        out,
        &PrepareError {
            code: wire,
            message: error.message.clone(),
        },
    );
    code
}

#[no_mangle]
pub unsafe extern "C" fn midiseq_document_prepare(
    bytes: *const u8,
    len: usize,
    out_document: *mut *mut MidiseqDocument,
    out_error: *mut MidiseqError,
) -> MidiseqResult {
    let Some(out_document) = out_document.as_mut() else {
        return MIDISEQ_ERR_NULL;
    };
    *out_document = ptr::null_mut();
    if len > 0 && bytes.is_null() {
        return MIDISEQ_ERR_NULL;
    }
    // Bounded before a slice is formed over the caller's bytes.
    if len > MIDISEQ_MAX_FILE_BYTES {
        let error = FileError {
            kind: FileErrorKind::Limit,
            message: "The file is over 16 MiB".into(),
        };
        return write_file_error(out_error, &error);
    }
    let text: &[u8] = if len == 0 {
        &[]
    } else {
        std::slice::from_raw_parts(bytes, len)
    };
    match document::prepare(text) {
        Ok(prepared) => {
            *out_document = Box::into_raw(Box::new(MidiseqDocument {
                saved_version: prepared.saved_version,
                patch_json: prepared.patch_json.into_bytes(),
                patch: Some(prepared.patch),
            }));
            MIDISEQ_OK
        }
        Err(error) => write_file_error(out_error, &error),
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_document_saved_version(document: *const MidiseqDocument) -> u32 {
    document.as_ref().map_or(0, |d| d.saved_version)
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_document_patch_json(
    document: *const MidiseqDocument,
    out_bytes: *mut *const u8,
    out_len: *mut usize,
) -> MidiseqResult {
    let (Some(document), Some(out_bytes), Some(out_len)) =
        (document.as_ref(), out_bytes.as_mut(), out_len.as_mut())
    else {
        return MIDISEQ_ERR_NULL;
    };
    *out_bytes = document.patch_json.as_ptr();
    *out_len = document.patch_json.len();
    MIDISEQ_OK
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_document_take_patch(
    document: *mut MidiseqDocument,
    out_patch: *mut *mut MidiseqPatch,
) -> MidiseqResult {
    let (Some(document), Some(out_patch)) = (document.as_mut(), out_patch.as_mut()) else {
        return MIDISEQ_ERR_NULL;
    };
    *out_patch = ptr::null_mut();
    match document.patch.take() {
        Some(patch) => {
            *out_patch = Box::into_raw(Box::new(MidiseqPatch(patch)));
            MIDISEQ_OK
        }
        None => MIDISEQ_ERR_STATE,
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_document_destroy(document: *mut MidiseqDocument) {
    if !document.is_null() {
        drop(Box::from_raw(document));
    }
}

#[no_mangle]
pub unsafe extern "C" fn midiseq_engine_snapshot_export(
    engine: *const MidiseqEngine,
    out_bytes: *mut *mut MidiseqBytes,
    out_error: *mut MidiseqError,
) -> MidiseqResult {
    let (Some(engine), Some(out_bytes)) = (engine.as_ref(), out_bytes.as_mut()) else {
        return MIDISEQ_ERR_NULL;
    };
    *out_bytes = ptr::null_mut();
    match engine.0.export_snapshot() {
        Ok(bytes) => {
            *out_bytes = Box::into_raw(Box::new(MidiseqBytes(bytes)));
            MIDISEQ_OK
        }
        Err(error) => {
            write_error(out_error, &error);
            prepare_code(&error)
        }
    }
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_bytes_data(
    bytes: *const MidiseqBytes,
    out_data: *mut *const u8,
    out_len: *mut usize,
) -> MidiseqResult {
    let (Some(bytes), Some(out_data), Some(out_len)) =
        (bytes.as_ref(), out_data.as_mut(), out_len.as_mut())
    else {
        return MIDISEQ_ERR_NULL;
    };
    *out_data = bytes.0.as_ptr();
    *out_len = bytes.0.len();
    MIDISEQ_OK
}
#[no_mangle]
pub unsafe extern "C" fn midiseq_bytes_destroy(bytes: *mut MidiseqBytes) {
    if !bytes.is_null() {
        drop(Box::from_raw(bytes));
    }
}
