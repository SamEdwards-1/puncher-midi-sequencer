mod binary;
mod engine;
mod model;
mod modulation;
mod rules;

use engine::Engine;
use model::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
};

// A struct (rather than an internally tagged enum) lets serde stream a large
// patch directly into typed storage, without buffering a tree to find its tag.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    op: String,
    id: Option<u32>,
    patch: Option<Patch>,
    seed: Option<u32>,
    accent_amount: Option<f64>,
    from: Option<From>,
    snapshot: Option<Snapshot>,
    actions: Option<ActionUpdate>,
    selected_voice: Option<usize>,
    step: Option<usize>,
    beat: Option<Value>,
    budget: Option<Value>,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum From {
    Snapshot(Snapshot),
    Step(usize),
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

#[derive(Default)]
pub struct Session {
    engines: HashMap<u32, Engine>,
    next: u32,
    binary_sequence: f64,
    revisions: HashMap<u32, f64>,
}
impl Session {
    fn call(&mut self, request: Request) -> Result<Reply, String> {
        if request.op == "create" {
            let patch = request.patch.ok_or("Missing patch")?;
            let from = match request.from {
                Some(From::Snapshot(s)) => Some(s),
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
            return Ok(Reply {
                ok: Payload::Id(self.next),
                status: self.engines.get(&self.next).map(Status::of),
            });
        }
        let id = request.id.ok_or("Missing engine handle")?;
        if request.op == "dispose" {
            self.engines.remove(&id);
            return Ok(Reply {
                ok: Payload::Null,
                status: None,
            });
        }
        let e = self.engines.get_mut(&id).ok_or("Unknown engine handle")?;
        let ok = match request.op.as_str() {
            "patch" => {
                e.set_patch(request.patch.ok_or("Missing patch")?);
                Payload::Null
            }
            "restore" => {
                e.state = request.snapshot.ok_or("Missing snapshot")?;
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
                    Some(From::Step(s)) => Some(s),
                    None => None,
                    _ => return Err("Expected step".into()),
                };
                e.start(number(request.beat, 0.0)?, from);
                Payload::Null
            }
            "stop" => Payload::Events(e.stop(number(request.beat, 0.0)?)),
            "render" => {
                // JS compares integer spent >= budget. NaN never stops a render;
                // fractional budgets stop at their ceiling, negatives at zero.
                let budget = number(request.budget, 4096.0)?;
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
            Ok(reply) => serde_json::to_vec(&reply).unwrap(),
            Err(error) => serde_json::to_vec(&serde_json::json!({"error":error})).unwrap(),
        }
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
            return Err(2);
        }
        // Check admission before allocating; count actual retained capacities, not requested lengths.
        let wanted_input = input.max(self.input.capacity());
        let wanted_output = output.max(self.output.bytes.capacity());
        if wanted_input
            .checked_add(wanted_output)
            .and_then(|n| n.checked_add(legacy))
            .is_none_or(|n| n > 2 * binary::MAX_BYTES)
        {
            return Err(2);
        }
        fn storage(size: usize) -> Result<Vec<u8>, u32> {
            let mut bytes = Vec::new();
            bytes.try_reserve_exact(size).map_err(|_| 4u32)?;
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
            return Err(2);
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
        if len == 0 || len > self.input.len() {
            return Err(1);
        }
        Ok(&mut self.input[..len])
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
            return 3;
        };
        ALLOCATIONS.with(|allocations| {
            let Ok(allocations) = allocations.try_borrow() else {
                return 3;
            };
            let legacy = allocations.values().map(|v| v.len()).sum();
            io.reserve(input, output, legacy).err().unwrap_or(0)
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
            return 3;
        };
        if io.input_mut(len).is_err() {
            return 1;
        }
        // Minimum packet capacity is known before structural admission/sequence consumption.
        if io.output.bytes.capacity() < 64 {
            return 2;
        }
        SESSION.with(|session| {
            let Ok(mut session) = session.try_borrow_mut() else {
                return 3;
            };
            let IoBuffers { input, output } = &mut *io;
            match session.binary_into(&input[..len], output) {
                Ok(()) => {
                    PUBLISHED.with(|published| {
                        published.set((output.bytes.as_ptr() as usize, output.bytes.len()))
                    });
                    0
                }
                Err(_) => {
                    output.bytes.clear();
                    2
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
            return 3;
        };
        *io = IoBuffers::default();
        0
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
fn invoke_registered(ptr: *const u8, len: usize, debug: bool) -> *const u8 {
    invalidate_response();
    let output = ALLOCATIONS.with(|a| {
        let a = a.borrow();
        match a.get(&(ptr as usize)).filter(|v| v.len() == len) {
            Some(input) => SESSION.with(|s| {
                if debug {
                    s.borrow_mut().json(input)
                } else {
                    s.borrow_mut().binary(input)
                }
            }),
            None => binary::error_packet(
                binary::Header::default(),
                binary::err(0, "Unregistered input pointer/length"),
                None,
            ),
        }
    });
    OUTPUT.with(|out| {
        let mut out = out.borrow_mut();
        *out = output;
        PUBLISHED.with(|published| published.set((out.as_ptr() as usize, out.len())));
        out.as_ptr()
    })
}
/// Response is borrowed until the next invoke; allocation/deallocation does not overwrite it.
#[no_mangle]
pub extern "C" fn invoke(ptr: *const u8, len: usize) -> *const u8 {
    invoke_registered(ptr, len, false)
}
/// Explicit compatibility/debug comparison only. Never used by the engine facade.
#[no_mangle]
pub extern "C" fn invoke_json_debug(ptr: *const u8, len: usize) -> *const u8 {
    invoke_registered(ptr, len, true)
}
#[no_mangle]
pub extern "C" fn response_len() -> usize {
    PUBLISHED.with(|out| out.get().1)
}

#[cfg(test)]
mod io_allocation_tests {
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
    fn measured(f: impl FnOnce()) -> (usize, usize, usize) {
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
