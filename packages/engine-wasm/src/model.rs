use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Event {
    NoteOn {
        beat: f64,
        voice: usize,
        note: f64,
        velocity: f64,
        channel: usize,
    },
    NoteOff {
        beat: f64,
        voice: usize,
        note: f64,
        channel: usize,
    },
    Program {
        beat: f64,
        voice: usize,
        channel: usize,
        program: usize,
    },
    Cc {
        beat: f64,
        cc: usize,
        value: f64,
        channel: usize,
        output: &'static str,
        source: &'static str,
    },
    Step {
        beat: f64,
        position: usize,
        step: usize,
        voice_dots: Vec<usize>,
    },
    Dot {
        beat: f64,
        voice: usize,
        dot: usize,
    },
}

#[cfg(feature = "json-debug")]
#[derive(Serialize)]
pub struct Render {
    pub events: Vec<Event>,
    pub done: bool,
    #[serde(with = "beat")]
    pub beat: f64,
    pub spent: usize,
}
/// What a render returns besides its events (which go to the caller's buffer).
pub struct Rendered {
    pub done: bool,
    pub beat: f64,
    pub spent: usize,
}

// JSON cannot represent these runtime sentinels. The JS adapter uses the same
// tagged strings, without changing finite beat values or optional fields.
pub mod beat {
    use serde::{
        de::{self, Visitor},
        Deserializer, Serializer,
    };
    use std::fmt;
    pub fn serialize<S: Serializer>(v: &f64, s: S) -> Result<S::Ok, S::Error> {
        if !s.is_human_readable() || v.is_finite() {
            s.serialize_f64(*v)
        } else {
            s.serialize_str(if v.is_nan() {
                "#NaN"
            } else if *v == f64::INFINITY {
                "#Infinity"
            } else {
                "#-Infinity"
            })
        }
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
        struct Number;
        impl<'de> Visitor<'de> for Number {
            type Value = f64;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                write!(f, "number or debug sentinel")
            }
            fn visit_f64<E: de::Error>(self, n: f64) -> Result<f64, E> {
                Ok(n)
            }
            // A beat is a JS number: an integer past 2^53 rounds as it would there.
            #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
            fn visit_i64<E: de::Error>(self, n: i64) -> Result<f64, E> {
                Ok(n as f64)
            }
            #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
            fn visit_u64<E: de::Error>(self, n: u64) -> Result<f64, E> {
                Ok(n as f64)
            }
            fn visit_str<E: de::Error>(self, s: &str) -> Result<f64, E> {
                match s {
                    "#Infinity" => Ok(f64::INFINITY),
                    "#-Infinity" => Ok(f64::NEG_INFINITY),
                    "#NaN" => Ok(f64::NAN),
                    _ => Err(E::custom("invalid beat")),
                }
            }
        }
        d.deserialize_any(Number)
    }
}
pub fn envelope_id<'de, D: serde::Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    struct Identity;
    impl<'de> serde::de::Visitor<'de> for Identity {
        type Value = String;
        fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
            write!(f, "numeric envelope identity")
        }
        fn visit_str<E: serde::de::Error>(self, s: &str) -> Result<String, E> {
            Ok(s.to_owned())
        }
        fn visit_string<E: serde::de::Error>(self, s: String) -> Result<String, E> {
            Ok(s)
        }
        fn visit_f64<E: serde::de::Error>(self, n: f64) -> Result<String, E> {
            if n.is_finite() && n.fract() == 0. {
                Ok(ryu_js::Buffer::new().format(n).to_owned())
            } else {
                Err(E::custom("invalid envelope ID"))
            }
        }
        // The ID is spelled as JS spells the number, so it rounds past 2^53 as JS does.
        #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
        fn visit_u64<E: serde::de::Error>(self, n: u64) -> Result<String, E> {
            self.visit_f64(n as f64)
        }
        #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
        fn visit_i64<E: serde::de::Error>(self, n: i64) -> Result<String, E> {
            self.visit_f64(n as f64)
        }
    }
    d.deserialize_any(Identity)
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    pub size: usize,
    pub r#loop: Loop,
    pub max_notes_per_step: usize,
    pub sync_voices: bool,
    pub pace: String,
    pub direction: String,
    pub transpose_amt: f64,
    pub transpose_fit: String,
    pub scale: Option<Scale>,
    pub steps: Vec<Step>,
    pub voices: Vec<Voice>,
    pub mod_outs: Vec<ModOut>,
    pub modulations: Vec<Modulation>,
    // Not part of a saved patch: WasmEngine.ts (enginePatch) adds these two.
    // Presets, the Euclidean generator and the hand-edit rule live in the
    // core's rhythmModulation.ts only; working them out there keeps the two
    // engines from drifting.
    // By voice then step, the dots and length each step's Euclidean
    // modulations (hits, length, rotate) draw, as the step lands, or null
    // where the step plays the voice as drawn.
    #[serde(default)]
    pub rhythms: Vec<Vec<Option<Rhythm>>>,
    // By voice, its modulated Preset, read dot by dot (Index::dot), or null.
    #[serde(default)]
    pub presets: Vec<Option<PresetRhythm>>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rhythm {
    pub pattern: Vec<Dot>,
    pub pattern_length: usize,
}
// A voice's Preset modulation as the core draws it. A dot starting `time`
// beats into a step with an envelope for `cc` reads that envelope at
// `time`, or at 0 once `time` reaches `loops[step]` (one loop of the
// pattern: past it the automation is back at its starting value); the CC
// value there picks a place in `dots` as any modulation picks a value in
// its range, and that place's dots, if not null, give the dot.
#[derive(Clone, Deserialize, Serialize)]
pub struct PresetRhythm {
    pub cc: usize,
    pub dots: Vec<Option<Vec<Dot>>>,
    pub loops: Vec<f64>,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Loop {
    pub mode: String,
    pub end: usize,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Scale {
    pub tonic: f64,
    pub name: String,
    pub steps: Vec<f64>,
    pub fit: String,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Step {
    pub notes: Vec<f64>,
    pub envelopes: Vec<Envelope>,
    pub state: String,
    pub jump: Jump,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Jump {
    pub rule: JumpRule,
    pub probability: f64,
    pub dest: Option<usize>,
    pub normal: Option<usize>,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct JumpRule {
    pub kind: String,
    pub n: Option<usize>,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Envelope {
    #[serde(deserialize_with = "envelope_id")]
    pub id: String,
    pub cc: usize,
    pub channel: usize,
    pub shape: Option<String>,
    pub points: Vec<Point>,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Point {
    pub time: f64,
    pub value: f64,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Voice {
    pub enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<Scale>,
    pub pace: String,
    pub gate: f64,
    pub rule: String,
    pub transpose_amt: f64,
    pub transpose_fit: String,
    pub pattern_length: usize,
    pub pattern: Vec<Dot>,
    pub velocity: f64,
    pub channel: usize,
    pub program: usize,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dot {
    pub on: bool,
    pub articulation: String,
    pub accent: String,
    pub velocity_offset: f64,
    pub ratchet: usize,
    pub probability: f64,
    pub condition: String,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct ModOut {
    pub source: String,
    pub enabled: bool,
    pub cc: usize,
    pub min: f64,
    pub max: f64,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Modulation {
    pub target: Target,
    pub cc: usize,
    pub from: Value,
    pub to: Value,
}
#[derive(Clone, Deserialize, Serialize, PartialEq, Eq, Hash)]
pub struct Target {
    pub kind: String,
    pub setting: String,
    pub voice: Option<usize>,
    pub dot: Option<usize>,
}

// === Snapshot ===
// Field order is the wire order: binary::stream serializes a snapshot
// straight into the result record, and the cold-value codec requires object
// keys in ascending UTF-16 order (as the camelCase wire key). Keep every
// struct below sorted by its wire key; the serializer rejects a misordered
// struct ("Nonascending key") and session.rs' snapshot tests catch it.
#[derive(Clone, Default, Deserialize, Serialize)]
pub struct Actions {
    pub flip: bool,
    pub hold: bool,
    pub sync: bool,
    pub transpose: bool,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub actions: Actions,
    pub navigation_direction: String,
    pub rng: u32,
    pub runtime: Runtime,
    pub selected_voice: usize,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Runtime {
    pub direction_state: DirectionState,
    pub envelope: Option<EnvelopeRuntime>,
    pub jump_counts: Vec<f64>,
    #[serde(with = "beat")]
    pub next_seq_beat: f64,
    pub pending_first_step: bool,
    pub position: usize,
    pub queued: Option<usize>,
    #[serde(with = "beat")]
    pub seq_beat: f64,
    pub started: bool,
    pub voices: Vec<VoiceRuntime>,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct DirectionState {
    pub forward: bool,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceRuntime {
    pub active_note: Option<ActiveNote>,
    pub condition_counts: Vec<f64>,
    pub cursor: Option<Cursor>,
    pub last_played: Option<bool>,
    #[serde(with = "beat")]
    pub next_beat: f64,
    pub pattern_index: usize,
    pub program: Option<Program>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cursor {
    pub forward: bool,
    pub index: i32,
    pub last_index: Option<usize>,
    pub last_note: Option<f64>,
    pub long_step: bool,
    pub order: Vec<usize>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveNote {
    pub channel: usize,
    pub note: f64,
    #[serde(with = "beat")]
    pub off_beat: f64,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct Program {
    pub channel: usize,
    pub program: usize,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvelopeRuntime {
    pub length_beats: f64,
    #[serde(with = "beat")]
    pub next_beat: f64,
    // BTreeMap, not HashMap: the serializer streams entries in iteration
    // order and the wire needs them ascending.
    pub sent: BTreeMap<String, f64>,
    pub start_beat: f64,
    pub step: usize,
}

impl Runtime {
    pub fn new(p: &Patch) -> Self {
        Self {
            started: false,
            position: 0,
            pending_first_step: true,
            next_seq_beat: 0.0,
            seq_beat: f64::NEG_INFINITY,
            direction_state: DirectionState::new(&p.direction),
            jump_counts: vec![0.0; p.steps.len()],
            queued: None,
            envelope: None,
            voices: p
                .voices
                .iter()
                .map(|_| VoiceRuntime {
                    next_beat: 0.0,
                    pattern_index: 0,
                    cursor: None,
                    condition_counts: vec![0.0; 16],
                    last_played: None,
                    active_note: None,
                    program: None,
                })
                .collect(),
        }
    }
}
impl DirectionState {
    pub fn new(d: &str) -> Self {
        Self {
            forward: d != "bwd" && d != "bwdfwd",
        }
    }
}
