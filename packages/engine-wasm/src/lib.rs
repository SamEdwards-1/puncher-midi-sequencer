mod binary;
mod engine;
mod model;
mod modulation;
mod rules;

use engine::Engine;
use model::Event;
use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
};

#[derive(Default)]
pub struct Session {
    engines: HashMap<u32, Engine>,
    next: u32,
    binary_sequence: f64,
    revisions: HashMap<u32, f64>,
    // Reused across batches: render/stop fill it, the result writer drains
    // it, so a warm render allocates nothing at the boundary.
    events: Vec<Event>,
}

// === JSON DEBUG SURFACE (feature `json-debug`, default on) ===
// `invoke_json_debug` exists for the core's comparison tooling only
// (measureAbi.ts, WasmEngine.ts `debug`); the engine facade never uses it.
// A production build passes `--no-default-features` to drop it. The crate
// still depends on serde_json without the feature: model.rs and
// modulation.rs use serde_json::Value for the generic modulation table.
#[cfg(feature = "json-debug")]
mod json_debug {
    use super::*;
    use model::*;
    use serde::{Deserialize, Serialize};
    use serde_json::Value;

    // A struct (rather than an internally tagged enum) lets serde stream the
    // request without buffering a tree to find its tag. The patch and
    // snapshot fields stay as JSON trees on purpose: the typed model is
    // lossy (`ModOut` drops `smoothing`, envelope ids become strings), so
    // the shared validators must see the raw tree, as the binary path does.
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Request {
        op: String,
        id: Option<u32>,
        patch: Option<Value>,
        seed: Option<u32>,
        accent_amount: Option<f64>,
        from: Option<Value>,
        snapshot: Option<Value>,
        actions: Option<ActionUpdate>,
        selected_voice: Option<usize>,
        step: Option<usize>,
        beat: Option<Value>,
        budget: Option<Value>,
    }
    #[derive(Deserialize)]
    struct ActionUpdate {
        hold: Option<bool>,
        sync: Option<bool>,
        flip: Option<bool>,
        transpose: Option<bool>,
    }
    #[derive(Serialize)]
    #[serde(untagged)]
    enum Payload {
        Id(u32),
        Events(Vec<Event>),
        Render(Render),
        Snapshot(Snapshot),
        Status(Status),
        Null,
    }
    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    struct Status {
        position: usize,
        is_started: bool,
        #[serde(with = "beat")]
        next_step_beat: f64,
    }
    impl Status {
        fn of(e: &Engine) -> Self {
            Self {
                position: e.state.runtime.position,
                is_started: e.state.runtime.started,
                next_step_beat: e.state.runtime.next_seq_beat,
            }
        }
    }
    #[derive(Serialize)]
    struct Reply {
        ok: Payload,
        status: Option<Status>,
    }
    #[derive(Deserialize)]
    struct Number(#[serde(with = "beat")] f64);
    fn number(value: Option<Value>, default: f64) -> Result<f64, String> {
        value
            .map(|v| {
                serde_json::from_value::<Number>(v)
                    .map(|n| n.0)
                    .map_err(|e| e.to_string())
            })
            .unwrap_or(Ok(default))
    }

    /// The binary receiver's pipeline for a runtime patch (tag 2/20):
    /// tree -> `validation::patch(_, false)` -> typed `Patch`.
    fn checked_patch(mut json: Value) -> Result<Patch, String> {
        // The legacy JS adapter spells envelope IDs as String(id). Normalize
        // those numbers before applying the binary validator's numeric domain.
        if let Some(steps) = json.get_mut("steps").and_then(Value::as_array_mut) {
            for step in steps {
                if let Some(envelopes) = step.get_mut("envelopes").and_then(Value::as_array_mut) {
                    for envelope in envelopes {
                        if let Some(Value::String(id)) = envelope.get("id") {
                            let number = id.parse::<f64>().map_err(|_| "Invalid envelope ID")?;
                            let number = serde_json::Number::from_f64(number)
                                .ok_or("Invalid envelope ID")?;
                            envelope["id"] = Value::Number(number);
                        }
                    }
                }
            }
        }
        let value = binary::value::to_value(&json).map_err(|e| e.message)?;
        binary::validation::patch(&value, false).map_err(|e| e.message)?;
        binary::value::from_value(value).map_err(|e| e.message)
    }
    /// The binary receiver's pipeline for a snapshot (tag 12/42).
    fn checked_snapshot(json: Value) -> Result<Snapshot, String> {
        let value = binary::value::to_value(&json).map_err(|e| e.message)?;
        binary::validation::snapshot(&value).map_err(|e| e.message)?;
        binary::value::from_value(value).map_err(|e| e.message)
    }
    impl Session {
        // INVARIANT: JSON and binary requests share one Session, so an engine
        // created or mutated here is addressable by binary handle. Every patch
        // and snapshot that reaches an Engine must therefore pass the same
        // `binary::validation` the binary receiver relies on (exactly 64 steps,
        // 4 voices, a sane shuffle cursor): the binary paths index with those
        // bounds, and with `panic = "abort"` an out-of-bounds index is a WASM
        // trap that leaves every RefCell owner busy until re-instantiation.
        // Handles are also mirrored in `revisions` so stale-revision checks hold.
        fn call(&mut self, request: Request) -> Result<Reply, String> {
            if request.op == "create" {
                let patch = checked_patch(request.patch.ok_or("Missing patch")?)?;
                let from = match request.from {
                    Some(s) if s.is_object() => Some(checked_snapshot(s)?),
                    None => None,
                    _ => return Err("Expected snapshot".into()),
                };
                self.next = self.next.checked_add(1).ok_or("Engine handles exhausted")?;
                self.engines.insert(
                    self.next,
                    Engine::new(
                        patch,
                        request.seed.unwrap_or(1),
                        request.accent_amount.unwrap_or(20.0),
                        from,
                    ),
                );
                self.revisions.insert(self.next, 0.);
                return Ok(Reply {
                    ok: Payload::Id(self.next),
                    status: self.engines.get(&self.next).map(Status::of),
                });
            }
            let id = request.id.ok_or("Missing engine handle")?;
            if request.op == "dispose" {
                self.engines.remove(&id);
                self.revisions.remove(&id);
                return Ok(Reply {
                    ok: Payload::Null,
                    status: None,
                });
            }
            let e = self.engines.get_mut(&id).ok_or("Unknown engine handle")?;
            let ok = match request.op.as_str() {
                "patch" => {
                    e.set_patch(checked_patch(request.patch.ok_or("Missing patch")?)?);
                    Payload::Null
                }
                "restore" => {
                    e.state = checked_snapshot(request.snapshot.ok_or("Missing snapshot")?)?;
                    Payload::Null
                }
                "actions" => {
                    let actions = request.actions.ok_or("Missing actions")?;
                    if let Some(b) = actions.hold {
                        e.state.actions.hold = b;
                    }
                    if let Some(b) = actions.sync {
                        e.state.actions.sync = b;
                    }
                    if let Some(b) = actions.flip {
                        e.state.actions.flip = b;
                    }
                    if let Some(b) = actions.transpose {
                        e.state.actions.transpose = b;
                    }
                    if let Some(v) = request.selected_voice {
                        e.state.selected_voice = v;
                    }
                    if let Some(a) = request.accent_amount {
                        e.accent = a;
                    }
                    Payload::Null
                }
                "queue" => {
                    e.state.runtime.queued = request.step;
                    Payload::Null
                }
                "start" => {
                    let from = match request.from {
                        Some(s) => Some(
                            s.as_u64()
                                .and_then(|n| usize::try_from(n).ok())
                                .ok_or("Expected step")?,
                        ),
                        None => None,
                    };
                    e.start(number(request.beat, 0.0)?, from);
                    Payload::Null
                }
                "stop" => Payload::Events(e.stop(number(request.beat, 0.0)?)),
                "render" => {
                    // JS compares integer spent >= budget. NaN never stops a render;
                    // fractional budgets stop at their ceiling, negatives at zero.
                    let budget = number(request.budget, 4096.0)?;
                    #[allow(
                        clippy::cast_possible_truncation,
                        clippy::cast_sign_loss,
                        reason = "clamped to >= 0 first; `as usize` saturates, which is the intended cap"
                    )]
                    let budget = if budget.is_nan() {
                        usize::MAX
                    } else {
                        budget.ceil().max(0.0) as usize
                    };
                    Payload::Render(e.render(number(request.beat, 0.0)?, budget))
                }
                "snapshot" => Payload::Snapshot(e.state.clone()),
                "status" => Payload::Status(Status::of(e)),
                _ => return Err(format!("Unknown operation: {}", request.op)),
            };
            Ok(Reply {
                ok,
                status: Some(Status::of(e)),
            })
        }
        pub fn json(&mut self, bytes: &[u8]) -> Vec<u8> {
            match serde_json::from_slice(bytes)
                .map_err(|e| e.to_string())
                .and_then(|r| self.call(r))
            {
                Ok(reply) => serde_json::to_vec(&reply)
                    .unwrap_or_else(|_| json_error("Serialization failed")),
                Err(error) => json_error(&error),
            }
        }
    }
    pub(super) fn json_error(message: &str) -> Vec<u8> {
        // String-keyed object: serializing it cannot fail.
        serde_json::to_vec(&serde_json::json!({ "error": message })).unwrap_or_default()
    }
}

/// Exclusive per-instance boundary storage. Nested command/model/event allocations are separate.
struct IoBuffers {
    input: Vec<u8>,
    output: binary::Writer,
}
impl Default for IoBuffers {
    fn default() -> Self {
        Self {
            input: Vec::new(),
            output: binary::Writer::bounded(Vec::new(), 0),
        }
    }
}
impl IoBuffers {
    fn capacity(&self) -> usize {
        self.input.capacity() + self.output.bytes.capacity()
    }
    fn reserve(&mut self, input: usize, output: usize, legacy: usize) -> Result<(), u32> {
        if input > binary::MAX_BYTES || output > binary::MAX_BYTES {
            return Err(binary::io_status::CAPACITY);
        }
        // Check admission before allocating; count actual retained capacities, not requested lengths.
        let wanted_input = input.max(self.input.capacity());
        let wanted_output = output.max(self.output.bytes.capacity());
        if wanted_input
            .checked_add(wanted_output)
            .and_then(|n| n.checked_add(legacy))
            .is_none_or(|n| n > 2 * binary::MAX_BYTES)
        {
            return Err(binary::io_status::CAPACITY);
        }
        fn storage(size: usize) -> Result<Vec<u8>, u32> {
            let mut bytes = Vec::new();
            bytes
                .try_reserve_exact(size)
                .map_err(|_| binary::io_status::ALLOCATION)?;
            bytes.resize(size, 0);
            Ok(bytes)
        }
        // Stage both growths before replacing either owner; allocation refusal is atomic.
        let input_new = if input > self.input.capacity() {
            Some(storage(input)?)
        } else {
            None
        };
        let output_new = if output > self.output.bytes.capacity() {
            Some(storage(output)?)
        } else {
            None
        };
        let actual_input = input_new
            .as_ref()
            .map_or(self.input.capacity(), Vec::capacity);
        let actual_output = output_new
            .as_ref()
            .map_or(self.output.bytes.capacity(), Vec::capacity);
        if actual_input > binary::MAX_BYTES
            || actual_output > binary::MAX_BYTES
            || actual_input
                .checked_add(actual_output)
                .and_then(|n| n.checked_add(legacy))
                .is_none_or(|n| n > 2 * binary::MAX_BYTES)
        {
            return Err(binary::io_status::CAPACITY);
        }
        if let Some(bytes) = input_new {
            self.input = bytes;
        }
        self.input.resize(actual_input, 0);
        if let Some(mut bytes) = output_new {
            bytes.clear();
            self.output = binary::Writer::bounded(bytes, output);
        }
        self.output =
            binary::Writer::bounded(std::mem::take(&mut self.output.bytes), actual_output);
        Ok(())
    }
    fn input_mut(&mut self, len: usize) -> Result<&mut [u8], u32> {
        if len == 0 {
            return Err(binary::io_status::LENGTH);
        }
        self.input.get_mut(..len).ok_or(binary::io_status::LENGTH)
    }
}
thread_local! {
    static SESSION: RefCell<Session> = RefCell::new(Session::default());
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static ALLOCATIONS: RefCell<HashMap<usize,Box<[u8]>>> = RefCell::new(HashMap::new());
    static IO: RefCell<IoBuffers> = RefCell::new(IoBuffers::default());
    // Independent publication lets even a busy-owner refusal invalidate stale output.
    static PUBLISHED: Cell<(usize, usize)> = const { Cell::new((0, 0)) };
}
fn invalidate_response() {
    PUBLISHED.with(|out| out.set((0, 0)));
}
/// Additive reserved-IO status: 0 complete, 1 length, 2 capacity, 3 busy, 4 allocation.
#[no_mangle]
pub extern "C" fn reserve_io(input: usize, output: usize) -> u32 {
    invalidate_response();
    IO.with(|io| {
        let Ok(mut io) = io.try_borrow_mut() else {
            return binary::io_status::BUSY;
        };
        ALLOCATIONS.with(|allocations| {
            let Ok(allocations) = allocations.try_borrow() else {
                return binary::io_status::BUSY;
            };
            let legacy = allocations.values().map(|v| v.len()).sum();
            io.reserve(input, output, legacy)
                .err()
                .unwrap_or(binary::io_status::COMPLETE)
        })
    })
}
#[no_mangle]
pub extern "C" fn input_ptr() -> *mut u8 {
    IO.with(|io| {
        io.try_borrow_mut()
            .ok()
            .filter(|io| !io.input.is_empty())
            .map_or(std::ptr::null_mut(), |mut io| io.input.as_mut_ptr())
    })
}
#[no_mangle]
pub extern "C" fn invoke_reserved(len: usize) -> u32 {
    invalidate_response();
    IO.with(|io| {
        let Ok(mut io) = io.try_borrow_mut() else {
            return binary::io_status::BUSY;
        };
        if io.input_mut(len).is_err() {
            return binary::io_status::LENGTH;
        }
        // Minimum packet capacity is known before structural admission/sequence consumption.
        if io.output.bytes.capacity() < binary::wire::header::BYTES {
            return binary::io_status::CAPACITY;
        }
        SESSION.with(|session| {
            let Ok(mut session) = session.try_borrow_mut() else {
                return binary::io_status::BUSY;
            };
            let IoBuffers { input, output } = &mut *io;
            let Some(input) = input.get(..len) else {
                return binary::io_status::LENGTH;
            };
            match session.binary_into(input, output) {
                Ok(()) => {
                    PUBLISHED.with(|published| {
                        published.set((output.bytes.as_ptr() as usize, output.bytes.len()))
                    });
                    binary::io_status::COMPLETE
                }
                Err(_) => {
                    output.bytes.clear();
                    binary::io_status::CAPACITY
                }
            }
        })
    })
}
#[no_mangle]
pub extern "C" fn response_ptr() -> *const u8 {
    PUBLISHED.with(|out| out.get().0 as *const u8)
}
#[no_mangle]
pub extern "C" fn io_input_capacity() -> usize {
    IO.with(|io| io.try_borrow().map_or(0, |io| io.input.capacity()))
}
#[no_mangle]
pub extern "C" fn io_output_capacity() -> usize {
    IO.with(|io| io.try_borrow().map_or(0, |io| io.output.bytes.capacity()))
}
/// Idempotent idle release. Invalidates prior views even when the owner is busy.
#[no_mangle]
pub extern "C" fn release_io() -> u32 {
    invalidate_response();
    IO.with(|io| {
        let Ok(mut io) = io.try_borrow_mut() else {
            return binary::io_status::BUSY;
        };
        *io = IoBuffers::default();
        binary::io_status::COMPLETE
    })
}

#[no_mangle]
pub extern "C" fn abi_version() -> u32 {
    2
}
/// Registered, bounded allocations. Zero denotes admission/allocation failure.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 || len > binary::MAX_BYTES {
        return std::ptr::null_mut();
    }
    ALLOCATIONS.with(|a| {
        let mut a = a.borrow_mut();
        let reserved = IO.with(|io| io.try_borrow().ok().map(|io| io.capacity()));
        let Some(reserved) = reserved else {
            return std::ptr::null_mut();
        };
        let total: usize = a.values().map(|v| v.len()).sum::<usize>() + reserved;
        if total
            .checked_add(len)
            .is_none_or(|v| v > 2 * binary::MAX_BYTES)
        {
            return std::ptr::null_mut();
        }
        let mut bytes = Vec::new();
        if bytes.try_reserve_exact(len).is_err() {
            return std::ptr::null_mut();
        }
        bytes.resize(len, 0);
        let mut buffer = bytes.into_boxed_slice();
        let ptr = buffer.as_mut_ptr();
        a.insert(ptr as usize, buffer);
        ptr
    })
}
/// Invalid pointer/length pairs and double frees return zero without dereferencing.
#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) -> u32 {
    ALLOCATIONS.with(|a| {
        let mut a = a.borrow_mut();
        if a.get(&(ptr as usize)).is_some_and(|v| v.len() == len) {
            a.remove(&(ptr as usize));
            1
        } else {
            0
        }
    })
}
/// Legacy (registered-allocation) entry. Like the reserved entry points it
/// never panics on a busy owner: a held `SESSION`/`ALLOCATIONS` borrow answers
/// `error(message)` in the caller's own encoding instead of a RefCell panic,
/// which under `panic = "abort"` would trap and leave every owner busy.
fn invoke_registered(
    ptr: *const u8,
    len: usize,
    call: impl FnOnce(&mut Session, &[u8]) -> Vec<u8>,
    error: impl Fn(&str) -> Vec<u8>,
) -> *const u8 {
    invalidate_response();
    let output = ALLOCATIONS.with(|a| {
        let Ok(a) = a.try_borrow() else {
            return error("Busy allocation registry");
        };
        match a.get(&(ptr as usize)).filter(|v| v.len() == len) {
            Some(input) => SESSION.with(|s| match s.try_borrow_mut() {
                Ok(mut s) => call(&mut s, input),
                Err(_) => error("Busy session"),
            }),
            None => error("Unregistered input pointer/length"),
        }
    });
    OUTPUT.with(|out| {
        let Ok(mut out) = out.try_borrow_mut() else {
            return std::ptr::null();
        };
        *out = output;
        PUBLISHED.with(|published| published.set((out.as_ptr() as usize, out.len())));
        out.as_ptr()
    })
}
fn binary_error(message: &str) -> Vec<u8> {
    binary::error_packet(
        binary::Header::default(),
        binary::err(binary::code::MALFORMED, message),
        None,
    )
}
/// Response is borrowed until the next invoke; allocation/deallocation does not overwrite it.
#[no_mangle]
pub extern "C" fn invoke(ptr: *const u8, len: usize) -> *const u8 {
    invoke_registered(ptr, len, |s, input| s.binary(input), binary_error)
}
/// Explicit compatibility/debug comparison only. Never used by the engine facade.
#[cfg(feature = "json-debug")]
#[no_mangle]
pub extern "C" fn invoke_json_debug(ptr: *const u8, len: usize) -> *const u8 {
    invoke_registered(ptr, len, |s, input| s.json(input), json_debug::json_error)
}
#[no_mangle]
pub extern "C" fn response_len() -> usize {
    PUBLISHED.with(|out| out.get().1)
}

#[cfg(test)]
pub(crate) mod io_allocation_tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    use super::*;
    use std::alloc::{GlobalAlloc, Layout, System};
    use std::cell::Cell;

    thread_local! {
        static FAIL_AFTER: Cell<Option<usize>> = const { Cell::new(None) };
        static TRACK: Cell<bool> = const { Cell::new(false) };
        static COUNTS: Cell<(usize, usize, usize)> = const { Cell::new((0, 0, 0)) };
    }
    struct Counting;
    #[global_allocator]
    static ALLOCATOR: Counting = Counting;
    unsafe impl GlobalAlloc for Counting {
        unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
            TRACK.with(|active| {
                if active.get() {
                    COUNTS.with(|counts| {
                        let (a, r, d) = counts.get();
                        counts.set((a + 1, r, d));
                    });
                }
            });
            if FAIL_AFTER.with(|fail| match fail.get() {
                Some(0) => true,
                Some(n) => {
                    fail.set(Some(n - 1));
                    false
                }
                None => false,
            }) {
                return std::ptr::null_mut();
            }
            System.alloc(layout)
        }
        unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
            TRACK.with(|active| {
                if active.get() {
                    COUNTS.with(|counts| {
                        let (a, r, d) = counts.get();
                        counts.set((a, r + 1, d));
                    });
                }
            });
            System.realloc(ptr, layout, size)
        }
        unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
            TRACK.with(|active| {
                if active.get() {
                    COUNTS.with(|counts| {
                        let (a, r, d) = counts.get();
                        counts.set((a, r, d + 1));
                    });
                }
            });
            System.dealloc(ptr, layout)
        }
    }
    pub(crate) fn measured(f: impl FnOnce()) -> (usize, usize, usize) {
        COUNTS.with(|counts| counts.set((0, 0, 0)));
        TRACK.with(|active| active.set(true));
        f();
        TRACK.with(|active| active.set(false));
        COUNTS.with(Cell::get)
    }
    #[test]
    fn repeated_boundary_storage_does_not_allocate_reallocate_or_free_after_warmup() {
        let mut io = IoBuffers::default();
        io.reserve(1024, 1024, 0).unwrap();
        let input_ptr = io.input.as_ptr();
        let output_ptr = io.output.bytes.as_ptr();
        let counts = measured(|| {
            for _ in 0..8 {
                io.input_mut(1024).unwrap().fill(1);
                io.output.bytes.clear();
                io.output.raw(&[7; 1024]).unwrap();
            }
        });
        assert_eq!(input_ptr, io.input.as_ptr());
        assert_eq!(output_ptr, io.output.bytes.as_ptr());
        assert_eq!(
            counts,
            (0, 0, 0),
            "IO storage allocation/reallocation/free counts"
        );
    }
    #[test]
    fn one_byte_overflow_cannot_reallocate_or_publish_a_partial_record() {
        let mut io = IoBuffers::default();
        io.reserve(64, 64, 0).unwrap();
        io.output.raw(&[1; 64]).unwrap();
        let counts = measured(|| assert!(io.output.raw(&[1]).unwrap_err().io_capacity));
        assert_eq!(counts.1, 0);
        assert_eq!(io.output.bytes.len(), 64);
    }
    #[test]
    fn reserve_failure_preserves_both_owners_and_actual_capacity_budget() {
        let mut io = IoBuffers::default();
        io.reserve(64, 64, 0).unwrap();
        io.input[0] = 91;
        let old = (io.input.as_ptr(), io.output.bytes.as_ptr(), io.capacity());
        FAIL_AFTER.with(|fail| fail.set(Some(1)));
        let result = io.reserve(128, 128, 0);
        FAIL_AFTER.with(|fail| fail.set(None));
        assert_eq!(result, Err(4));
        assert_eq!(
            old,
            (io.input.as_ptr(), io.output.bytes.as_ptr(), io.capacity())
        );
        assert_eq!(io.input[0], 91);
        assert_eq!(
            io.reserve(64, 64, 2 * binary::MAX_BYTES - old.2 + 1),
            Err(2)
        );
        assert_eq!(io.reserve(binary::MAX_BYTES + 1, 64, 0), Err(2));
        assert!(io.input_mut(64).is_ok());
        assert_eq!(io.input_mut(65).unwrap_err(), 1);
        assert_eq!(io.input_mut(0).unwrap_err(), 1);
    }
    #[test]
    fn busy_io_and_session_refusals_clear_publication_without_panicking() {
        release_io();
        assert_eq!(reserve_io(64, 128), 0);
        IO.with(|owner| {
            let _held = owner.borrow_mut();
            let calls: [fn(usize) -> u32; 2] = [|n| invoke_reserved(n), |n| reserve_io(n, 128)];
            for call in calls {
                PUBLISHED.with(|p| p.set((123, 99)));
                assert_eq!(call(64), 3);
                assert!(response_ptr().is_null());
                assert_eq!(response_len(), 0);
            }
            PUBLISHED.with(|p| p.set((123, 99)));
            assert_eq!(release_io(), 3);
            assert!(response_ptr().is_null());
        });
        SESSION.with(|session| {
            let _held = session.borrow_mut();
            PUBLISHED.with(|p| p.set((123, 99)));
            assert_eq!(invoke_reserved(64), 3);
            assert_eq!(response_len(), 0);
        });
        assert_eq!(invoke_reserved(65), 1);
        assert_eq!(release_io(), 0);
        assert_eq!(release_io(), 0);
        assert!(input_ptr().is_null());
    }
    #[test]
    fn legacy_allocations_share_reserved_budget_and_preserve_response_lifetime() {
        release_io();
        let input = alloc(64);
        let response = invoke(input, 64);
        let length = response_len();
        let copy = unsafe { std::slice::from_raw_parts(response, length) }.to_vec();
        let other = alloc(8);
        assert_eq!(dealloc(other, 8), 1);
        assert_eq!(response_ptr(), response);
        assert_eq!(copy, unsafe {
            std::slice::from_raw_parts(response, length)
        });
        assert_eq!(reserve_io(binary::MAX_BYTES, binary::MAX_BYTES), 2);
        assert!(response_ptr().is_null());
        assert_eq!(dealloc(input, 64), 1);
        assert_eq!(reserve_io(binary::MAX_BYTES, binary::MAX_BYTES), 0);
        assert!(alloc(1).is_null());
        assert_eq!(release_io(), 0);
    }
}

#[cfg(test)]
mod shared_session_tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    use super::*;
    use binary::value::Value;
    use binary::{decode, encode, Header, Packet, Record, Writer};

    /// Wire `Value` to JSON, as the app would have sent it (lossy UTF-16).
    #[cfg(feature = "json-debug")]
    fn json(value: Value) -> serde_json::Value {
        match value {
            Value::Null | Value::Undefined => serde_json::Value::Null,
            Value::Bool(b) => b.into(),
            Value::Number(n) => n.into(),
            Value::String(s) => String::from_utf16_lossy(&s).into(),
            Value::Array(a) => a.into_iter().map(json).collect(),
            Value::Points(p) => p
                .into_iter()
                .map(|[time, value]| serde_json::json!({ "time": time, "value": value }))
                .collect(),
            Value::Object(o) => o
                .into_iter()
                .map(|(k, v)| (String::from_utf16_lossy(&k), json(v)))
                .collect(),
            Value::Bytes(_) => panic!("bytes in a patch"),
        }
    }
    /// The golden v1 patch as JSON, read from the core's binary fixture.
    #[cfg(feature = "json-debug")]
    fn golden_patch() -> serde_json::Value {
        let source = include_str!("../../core/src/binary/fixtures/v1.json");
        for hex in source.lines().filter_map(|line| {
            line.trim()
                .strip_prefix("\"hex\": \"")
                .map(|v| v.trim_end_matches(',').trim_end_matches('"'))
        }) {
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            for record in decode(&bytes).unwrap().records {
                if matches!(record.tag, 1 | 2) {
                    return json(record.cold.unwrap().take("patch").unwrap());
                }
            }
        }
        panic!("No golden patch")
    }
    /// Binary `envelopePoints` (tag 18) for `step` on engine 1 at revision 0.
    fn points_packet(step: u8) -> Vec<u8> {
        let mut w = Writer::new();
        w.f64(0.).unwrap();
        w.u8(step).unwrap();
        w.f64(1.).unwrap();
        w.u32(0).unwrap();
        encode(&Packet {
            header: Header {
                group: 1,
                sequence: 1.,
                engine: 1.,
                ..Header::default()
            },
            records: vec![Record {
                tag: 18,
                payload: w.bytes,
                cold: None,
            }],
        })
        .unwrap()
    }
    fn error_code(packet: &[u8]) -> Option<u8> {
        let packet = decode(packet).unwrap();
        (packet.header.group == 3).then(|| packet.records[0].payload[0])
    }
    // The JSON tests need the feature; the busy-owner test below runs in both
    // builds so `cargo test --no-default-features` keeps the legacy path covered.
    #[cfg(feature = "json-debug")]
    #[test]
    fn json_created_short_patch_then_binary_points_answers_error_not_trap() {
        let mut patch = golden_patch();
        patch["size"] = serde_json::json!(2);
        patch["steps"].as_array_mut().unwrap().truncate(2);
        let request = serde_json::json!({ "op": "create", "patch": patch });
        let mut session = Session::default();
        let reply = session.json(&serde_json::to_vec(&request).unwrap());
        let reply: serde_json::Value = serde_json::from_slice(&reply).unwrap();
        assert!(
            reply.get("error").is_some(),
            "JSON create accepted a 2-step patch: {reply}"
        );
        assert!(error_code(&session.binary(&points_packet(63))).is_some());
    }
    #[cfg(feature = "json-debug")]
    #[test]
    fn json_created_engine_is_addressable_by_binary_handle_with_revision_tracking() {
        let request = serde_json::json!({ "op": "create", "patch": golden_patch() });
        let mut session = Session::default();
        let reply = session.json(&serde_json::to_vec(&request).unwrap());
        let reply: serde_json::Value = serde_json::from_slice(&reply).unwrap();
        assert_eq!(reply["ok"], 1, "{reply}");
        assert_eq!(session.revisions.get(&1), Some(&0.));
        // A missing envelope id is a preflight rejection (code 4), not an unknown engine (6).
        assert_eq!(error_code(&session.binary(&points_packet(0))), Some(4));
        let dispose = serde_json::json!({ "op": "dispose", "id": 1 });
        session.json(&serde_json::to_vec(&dispose).unwrap());
        assert!(session.revisions.is_empty());
    }
    #[test]
    fn busy_session_legacy_invoke_answers_error_packet_instead_of_panicking() {
        release_io();
        let packet = points_packet(0);
        let input = alloc(packet.len());
        unsafe { std::slice::from_raw_parts_mut(input, packet.len()) }.copy_from_slice(&packet);
        SESSION.with(|session| {
            let _held = session.borrow_mut();
            let response = invoke(input, packet.len());
            let bytes = unsafe { std::slice::from_raw_parts(response, response_len()) };
            assert!(error_code(bytes).is_some());
            #[cfg(feature = "json-debug")]
            {
                let response = invoke_json_debug(input, packet.len());
                let bytes = unsafe { std::slice::from_raw_parts(response, response_len()) };
                let reply: serde_json::Value = serde_json::from_slice(bytes).unwrap();
                assert!(reply.get("error").is_some(), "{reply}");
            }
        });
        assert_eq!(dealloc(input, packet.len()), 1);
    }
}
