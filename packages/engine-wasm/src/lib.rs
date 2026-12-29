// midiseq-engine: the sequencer engine shared by the browser (WASM) and the
// VST3 plugin (native, `native/` crate, #423).
//
// Layers:
// - Portable engine logic: `engine`, `model`, `modulation`, `rules`, the
//   MSQB codec in `binary`, and `Session` (the binary command session).
// - `instance`: the portable per-instance API the native C ABI wraps. It
//   owns all its state per value; nothing in it is thread-local or global.
// - `document`: the browser's patch-file parsing, migrations and rhythm
//   derivation, ported for native state restore (#429); held to the
//   TypeScript by generated fixtures (see its header).
// - `wasm_abi`: the browser's exports over thread-local state, compiled only
//   for wasm32 (and host unit tests). See its header for why.
// - `json_debug` (feature `json-debug`): comparison tooling only.
mod binary;
pub mod document;
mod engine;
pub mod instance;
pub mod meter;
mod model;
mod modulation;
mod rules;
#[cfg(any(target_arch = "wasm32", test))]
#[cfg_attr(
    not(target_arch = "wasm32"),
    allow(
        dead_code,
        reason = "wasm32 exports; host unit tests compile them as plain Rust"
    )
)]
mod wasm_abi;
#[cfg(test)]
pub(crate) use wasm_abi::io_allocation_tests;

use engine::Engine;
use model::Event;
use std::collections::HashMap;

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
    pub(crate) fn json_error(message: &str) -> Vec<u8> {
        // String-keyed object: serializing it cannot fail.
        serde_json::to_vec(&serde_json::json!({ "error": message })).unwrap_or_default()
    }
}
