mod engine;
mod model;
mod modulation;
mod rules;

use engine::Engine;
use model::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{cell::RefCell, collections::HashMap};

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

thread_local! {
    static SESSION: RefCell<Session> = RefCell::new(Session::default());
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

// A versioned transport ABI independent of wasm-bindgen tooling. Buffers are
// bounded by each request/batch; handles retain the patch, runtime and indexes.
#[no_mangle]
pub extern "C" fn abi_version() -> u32 {
    1
}
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}
/// # Safety
/// ptr and len must describe the buffer returned by alloc, exactly once.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}
/// # Safety
/// ptr and len must describe a readable buffer in this module's memory.
#[no_mangle]
pub unsafe extern "C" fn invoke(ptr: *const u8, len: usize) -> *const u8 {
    let input = std::slice::from_raw_parts(ptr, len);
    let output = SESSION.with(|s| s.borrow_mut().json(input));
    OUTPUT.with(|out| {
        let mut out = out.borrow_mut();
        *out = output;
        out.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn response_len() -> usize {
    OUTPUT.with(|out| out.borrow().len())
}
