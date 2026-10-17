use super::{
    code, err,
    value::{self, Value},
    Result,
};
use crate::{model::*, modulation::Index};
// The four *Fields structs are exactly what a targeted delta (tag 23) can
// change on the resident patch. `deny_unknown_fields` makes a key that
// validation::delta admits but no struct applies a decode error instead of a
// silently dropped change; the metadata keys below are the one exception.
//
// Validated, then deliberately dropped (BINARY_ABI.md: not resident engine
// state, the TS facade keeps them): root `name` and `tempo`, modOut
// `smoothing`. `changes` strips them before deserializing. A delta of only
// those keys still advances the revision, as a full patch of them would.
const DROPPED: &[(&str, &[&str])] = &[("root", &["name", "tempo"]), ("modOut", &["smoothing"])];
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RootFields {
    pub size: Option<usize>,
    pub r#loop: Option<Loop>,
    pub max_notes_per_step: Option<usize>,
    pub sync_voices: Option<bool>,
    pub pace: Option<String>,
    pub direction: Option<String>,
    pub transpose_amt: Option<f64>,
    pub transpose_fit: Option<String>,
    pub scale: Option<Scale>,
    #[serde(skip)]
    pub has_scale: bool,
}
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct VoiceFields {
    pub enabled: Option<bool>,
    pub pace: Option<String>,
    pub gate: Option<f64>,
    pub rule: Option<String>,
    pub transpose_amt: Option<f64>,
    pub transpose_fit: Option<String>,
    pub pattern_length: Option<usize>,
    pub pattern: Option<Vec<Dot>>,
    pub velocity: Option<f64>,
    pub channel: Option<usize>,
    pub program: Option<usize>,
}
#[derive(Default, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StepFields {
    pub notes: Option<Vec<f64>>,
    pub state: Option<String>,
    pub jump: Option<Jump>,
}
#[derive(Default, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModOutFields {
    pub source: Option<String>,
    pub enabled: Option<bool>,
    pub cc: Option<usize>,
    pub min: Option<f64>,
    pub max: Option<f64>,
}
pub enum Change {
    ModOut(usize, ModOutFields),
    Root(Box<RootFields>),
    Voice(usize, Box<VoiceFields>),
    Step(usize, StepFields),
    Envelopes(usize, Vec<Envelope>),
}
pub fn changes(value: Value) -> Result<Vec<Change>> {
    let Value::Array(values) = value else {
        return Err(err(code::MALFORMED, "Changes array"));
    };
    // validation::delta admitted every index as an integer in range: voice
    // 0..=3, modOut 0..=7, step 0..=63, so `as usize` is exact.
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "validation::delta bounds every index to an integer in 0..=63"
    )]
    values
        .into_iter()
        .map(|mut v| {
            let kind = v.get("kind")?.string()?;
            if let Some((_, dropped)) = DROPPED.iter().find(|(k, _)| *k == kind) {
                if let Value::Object(fields) = v.get_mut("fields")? {
                    for key in *dropped {
                        fields.remove(&key.encode_utf16().collect::<Vec<_>>());
                    }
                }
            }
            Ok(match kind.as_str() {
                "root" => {
                    let fields = v.take("fields")?;
                    let has_scale = fields.optional("scale").is_some();
                    let mut fields: RootFields = value::from_value(fields)?;
                    fields.has_scale = has_scale;
                    Change::Root(Box::new(fields))
                }
                "voice" => {
                    let index = v.get("index")?.number()? as usize;
                    Change::Voice(index, Box::new(value::from_value(v.take("fields")?)?))
                }
                "modOut" => {
                    let index = v.get("index")?.number()? as usize;
                    Change::ModOut(index, value::from_value(v.take("fields")?)?)
                }
                "step" => {
                    let index = v.get("index")?.number()? as usize;
                    Change::Step(index, value::from_value(v.take("fields")?)?)
                }
                "envelopes" => {
                    let step = v.get("step")?.number()? as usize;
                    Change::Envelopes(step, value::from_value(v.take("value")?)?)
                }
                _ => return Err(err(code::MALFORMED, "Patch change kind")),
            })
        })
        .collect()
}
/// For each named field: move a supplied value into the target and the
/// target's previous value into `old`, so undo holds only what changed.
macro_rules! exchange {
    ($from:ident, $target:ident, $old:ident, $($field:ident),*) => {
        $(
            if let Some(value) = $from.$field.take() {
                $old.$field = Some(std::mem::replace(&mut $target.$field, value));
            }
        )*
    };
}
/// Move only supplied fields into undo; never clone an untouched point/index.
#[allow(
    clippy::indexing_slicing,
    reason = "validation::delta bounds each index to the patch's fixed arrays (4 voices, 8 modOuts, 64 steps)"
)]
pub fn apply(index: &mut Index, change: Change) -> Change {
    match change {
        Change::Root(mut f) => {
            let p = &mut index.patch;
            let mut old = RootFields::default();
            exchange!(
                f,
                p,
                old,
                size,
                r#loop,
                max_notes_per_step,
                sync_voices,
                pace,
                direction,
                transpose_amt,
                transpose_fit
            );
            if f.has_scale {
                old.has_scale = true;
                old.scale = std::mem::replace(&mut p.scale, f.scale)
            }
            Change::Root(Box::new(old))
        }
        Change::Voice(i, mut f) => {
            let p = &mut index.patch.voices[i];
            let mut old = VoiceFields::default();
            exchange!(
                f,
                p,
                old,
                enabled,
                pace,
                gate,
                rule,
                transpose_amt,
                transpose_fit,
                pattern_length,
                pattern,
                velocity,
                channel,
                program
            );
            Change::Voice(i, Box::new(old))
        }
        Change::ModOut(i, mut f) => {
            let p = &mut index.patch.mod_outs[i];
            let mut old = ModOutFields::default();
            exchange!(f, p, old, source, enabled, cc, min, max);
            Change::ModOut(i, old)
        }
        Change::Step(i, mut f) => {
            let p = &mut index.patch.steps[i];
            let mut old = StepFields::default();
            exchange!(f, p, old, notes, state, jump);
            Change::Step(i, old)
        }
        Change::Envelopes(step, value) => {
            let old = std::mem::replace(&mut index.patch.steps[step].envelopes, value);
            index.refresh_step(step);
            Change::Envelopes(step, old)
        }
    }
}
#[cfg(test)]
mod tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    use super::super::{keys, validation, value::Value};
    use super::*;
    fn string(s: &str) -> Value {
        Value::String(s.encode_utf16().collect())
    }
    fn dot(on: bool) -> Value {
        Value::object([
            ("on", Value::Bool(on)),
            ("articulation", string("none")),
            ("accent", string("none")),
            ("velocityOffset", Value::Number(0.)),
            ("ratchet", Value::Number(1.)),
            ("probability", Value::Number(100.)),
            ("condition", string("always")),
        ])
    }
    /// Values that, between them, satisfy every delta field validator, in
    /// pairs so one of each pair differs from the golden patch's value.
    fn candidates() -> Vec<Value> {
        vec![
            Value::Bool(true),
            Value::Bool(false),
            Value::Number(1.),
            Value::Number(2.),
            Value::Number(0.5),
            Value::Number(60.),
            Value::Number(100.),
            Value::Number(-3.),
            string("16th"),
            string("8th"),
            string("fwd"),
            string("bwd"),
            string("nth"),
            string("up"),
            string("down"),
            string("rest"),
            string("seqX"),
            string("seqY"),
            string("x"),
            Value::Null,
            Value::object([
                ("tonic", Value::Number(2.)),
                ("name", string("x")),
                ("fit", string("up")),
                (
                    "steps",
                    Value::Array(vec![Value::Number(0.), Value::Number(7.)]),
                ),
            ]),
            Value::object([("mode", string("all")), ("end", Value::Number(3.))]),
            Value::object([("mode", string("custom")), ("end", Value::Number(5.))]),
            Value::object([
                (
                    "rule",
                    Value::object([("kind", string("times")), ("n", Value::Number(3.))]),
                ),
                ("probability", Value::Number(50.)),
                ("dest", Value::Number(4.)),
                ("normal", Value::Null),
            ]),
            Value::Array(vec![Value::Number(60.)]),
            Value::Array(vec![Value::Number(61.)]),
            Value::Array((0..16).map(|_| dot(true)).collect()),
            Value::Array((0..16).map(|_| dot(false)).collect()),
        ]
    }
    fn delta(kind: &str, key: &str, value: Value) -> Value {
        let mut change = vec![
            ("kind", string(kind)),
            ("fields", Value::object([("", Value::Null)])),
        ];
        if kind != "root" {
            change.push(("index", Value::Number(0.)));
        }
        let mut change = Value::object(change);
        if let Value::Object(fields) = change.get_mut("fields").unwrap() {
            fields.clear();
            fields.insert(key.encode_utf16().collect(), value);
        }
        Value::object([
            ("baseRevision", Value::Number(0.)),
            ("changes", Value::Array(vec![change])),
        ])
    }
    fn golden() -> Patch {
        let source = include_str!("../../../core/src/binary/fixtures/v1.json");
        for hex in source.lines().filter_map(|line| {
            line.trim()
                .strip_prefix("\"hex\": \"")
                .map(|v| v.trim_end_matches(',').trim_end_matches('"'))
        }) {
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            for record in super::super::decode(&bytes).unwrap().records {
                if matches!(record.tag, 1 | 2) {
                    return value::from_value(record.cold.unwrap().take("patch").unwrap()).unwrap();
                }
            }
        }
        panic!("No golden patch")
    }
    #[test]
    fn every_delta_field_validation_accepts_changes_the_index_unless_deliberately_dropped() {
        let mut accepted = Vec::new();
        let mut silent = Vec::new();
        for kind in ["root", "voice", "modOut", "step"] {
            for key in keys::KEYS {
                let mut valid = Vec::new();
                for value in candidates() {
                    if validation::delta(&delta(kind, key, value.clone())).is_ok() {
                        valid.push(value);
                    }
                }
                if valid.is_empty() {
                    continue;
                }
                accepted.push((kind, *key));
                let mut changed = false;
                for value in valid {
                    let mut index = Index::new(golden());
                    let before = value::to_value(&index.patch).unwrap();
                    let fields = delta(kind, key, value).take("changes").unwrap();
                    let change = changes(fields)
                        .unwrap_or_else(|e| panic!("{kind}.{key} does not apply: {e}"))
                        .pop()
                        .unwrap();
                    apply(&mut index, change);
                    changed |= value::to_value(&index.patch).unwrap() != before;
                }
                let dropped = DROPPED
                    .iter()
                    .any(|(k, keys)| *k == kind && keys.contains(key));
                if changed == dropped {
                    silent.push((kind, *key, dropped));
                }
            }
        }
        assert!(accepted.len() > 30, "{accepted:?}");
        assert!(accepted.contains(&("modOut", "smoothing")));
        assert!(
            silent.is_empty(),
            "accepted but no effect on the Index (or dropped yet effective): {silent:?}"
        );
    }
}
