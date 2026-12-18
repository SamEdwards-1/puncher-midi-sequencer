use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::ops::{Deref, DerefMut};

// === Fixed bounds ===
// Validation (binary::validation::patch / snapshot) fixes these sizes, so the
// process-side storage below is inline or reserved once on the control side
// (#424: a warm render, start, stop or panic allocates and frees nothing).
/// Voices per patch (validation: exactly 4).
pub const VOICES: usize = 4;
/// Steps per patch and jump counters per runtime (validation: exactly 64).
pub const STEPS: usize = 64;
/// Notes per step and shuffle-order entries (validation: at most 16).
pub const MAX_NOTES: usize = 16;
/// Condition counters per voice, one per pattern dot (validation: 16).
pub const DOTS: usize = 16;
/// The most envelopes one step may hold in a native instance: one per CC and
/// channel (128 x 16), the most the editor makes (patchCommands.ts keeps one
/// envelope per CC and channel). Validation itself has no cap; the native
/// `instance::prepare_patch` refuses a patch past this one (LIMIT), so the
/// envelope dedupe map below never needs to grow while rendering.
pub const MAX_STEP_ENVELOPES: usize = 128 * 16;
/// Time signatures per patch (validation: at most 64; signatures.ts
/// MAX_SIGNATURES). meter.rs walks them in place, so nothing is reserved.
pub const MAX_SIGNATURES: usize = 64;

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
        voice_dots: VoiceDots,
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
    // The time signature from each bar where it changes (#457, meter.rs);
    // absent, as in every patch from before them, is 4/4 throughout.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub signatures: Vec<Signature>,
}
/// A time signature from `bar` (from 1) on. Numbers as the wire carries
/// them; validation bounds them (bar 1..=9999, numerator 1..=99,
/// denominator a power of two to 32).
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
pub struct Signature {
    pub bar: f64,
    pub numerator: f64,
    pub denominator: f64,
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
    pub navigation_direction: Direction,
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
    pub order: Order,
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
    // Sorted by key, as the BTreeMap it replaced: the serializer streams
    // entries in iteration order and the wire needs them ascending.
    pub sent: SentMap,
    pub start_beat: f64,
    pub step: usize,
}

impl VoiceRuntime {
    fn fresh() -> Self {
        Self {
            next_beat: 0.0,
            pattern_index: 0,
            cursor: None,
            condition_counts: vec![0.0; DOTS],
            last_played: None,
            active_note: None,
            program: None,
        }
    }
    /// Back to `fresh()` without touching the counters' storage.
    fn clear(&mut self) {
        self.next_beat = 0.0;
        self.pattern_index = 0;
        self.cursor = None;
        self.condition_counts.clear();
        self.condition_counts.resize(DOTS, 0.0);
        self.last_played = None;
        self.active_note = None;
        self.program = None;
    }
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
            voices: p.voices.iter().map(|_| VoiceRuntime::fresh()).collect(),
        }
    }
    /// Sets this runtime to `Runtime::new(p)` in place, reusing its vectors,
    /// and hands back the envelope runtime it dropped (whose `sent` storage
    /// the engine keeps; see Engine::start). Allocates nothing once
    /// `reserve` has run and the patch keeps the validated sizes.
    pub fn restart(&mut self, p: &Patch) -> Option<EnvelopeRuntime> {
        self.started = false;
        self.position = 0;
        self.pending_first_step = true;
        self.next_seq_beat = 0.0;
        self.seq_beat = f64::NEG_INFINITY;
        self.direction_state = DirectionState::new(&p.direction);
        self.jump_counts.clear();
        self.jump_counts.resize(p.steps.len(), 0.0);
        self.queued = None;
        self.voices.truncate(p.voices.len());
        for v in &mut self.voices {
            v.clear();
        }
        while self.voices.len() < p.voices.len() {
            self.voices.push(VoiceRuntime::fresh());
        }
        self.envelope.take()
    }
    /// Control side: reserves every vector `restart` and rendering fill to
    /// the validated bounds, and bounds the envelope dedupe map.
    pub fn reserve(&mut self) {
        reserve_total(&mut self.jump_counts, STEPS);
        reserve_total(&mut self.voices, VOICES);
        for v in &mut self.voices {
            reserve_total(&mut v.condition_counts, DOTS);
        }
        if let Some(e) = &mut self.envelope {
            e.sent.reserve_bounded(MAX_STEP_ENVELOPES);
        }
    }
}
/// Grows `v`'s capacity to at least `total` elements.
pub fn reserve_total<T>(v: &mut Vec<T>, total: usize) {
    v.reserve(total.saturating_sub(v.len()));
}
impl DirectionState {
    pub fn new(d: &str) -> Self {
        Self {
            forward: d != "bwd" && d != "bwdfwd",
        }
    }
}

// === Heap-free runtime values ===
// Each type below replaces an owned collection in the snapshot model and
// serializes exactly as that collection did (the wire and the JSON debug
// output are unchanged), but needs no allocation to update on the process
// thread.

/// Sequencer directions (validation DIRECTIONS).
pub const DIRECTIONS: [&str; 6] = ["fwd", "bwd", "fwdbwd", "bwdfwd", "random", "random+"];
/// A navigation direction: one of DIRECTIONS, serialized as its string.
/// Replaces a String so that changing it on the process thread is a copy.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Direction(&'static str);
impl Direction {
    pub fn of(s: &str) -> Option<Self> {
        DIRECTIONS.iter().find(|d| **d == s).map(|d| Self(d))
    }
    pub fn as_str(self) -> &'static str {
        self.0
    }
}
impl PartialEq<str> for Direction {
    fn eq(&self, other: &str) -> bool {
        self.0 == other
    }
}
impl Serialize for Direction {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.0)
    }
}
impl<'de> Deserialize<'de> for Direction {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = std::borrow::Cow::<str>::deserialize(d)?;
        Self::of(&s).ok_or_else(|| serde::de::Error::custom("Unknown direction"))
    }
}

/// Up to `N` numbers kept inline, serialized as a sequence of their count.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Inline<const N: usize> {
    len: u8,
    items: [usize; N],
}
/// A step event's dot per voice (one per voice, VOICES).
pub type VoiceDots = Inline<VOICES>;
/// A shuffle cursor's note order (at most MAX_NOTES).
pub type Order = Inline<MAX_NOTES>;
impl<const N: usize> Default for Inline<N> {
    fn default() -> Self {
        Self {
            len: 0,
            items: [0; N],
        }
    }
}
// N is VOICES or MAX_NOTES, so every length fits a u8.
#[allow(clippy::cast_possible_truncation, reason = "len <= N <= 16")]
impl<const N: usize> Inline<N> {
    /// Appends `item`; past N it is dropped. Callers stay within N: a step
    /// event has one dot per voice and an order one entry per note.
    pub fn push(&mut self, item: usize) {
        if let Some(slot) = self.items.get_mut(usize::from(self.len)) {
            *slot = item;
            self.len += 1;
        }
    }
    /// Sets the contents to 0..count (count capped at N).
    pub fn fill_range(&mut self, count: usize) {
        let count = count.min(N);
        for (i, slot) in self.items.iter_mut().take(count).enumerate() {
            *slot = i;
        }
        self.len = count as u8;
    }
}
impl<const N: usize> Deref for Inline<N> {
    type Target = [usize];
    fn deref(&self) -> &[usize] {
        self.items.get(..usize::from(self.len)).unwrap_or_default()
    }
}
impl<const N: usize> DerefMut for Inline<N> {
    fn deref_mut(&mut self) -> &mut [usize] {
        self.items
            .get_mut(..usize::from(self.len))
            .unwrap_or_default()
    }
}
impl<const N: usize> From<&[usize]> for Inline<N> {
    fn from(items: &[usize]) -> Self {
        let mut v = Self::default();
        for item in items {
            v.push(*item);
        }
        v
    }
}
impl<const N: usize, const M: usize> PartialEq<[usize; M]> for Inline<N> {
    fn eq(&self, other: &[usize; M]) -> bool {
        **self == *other
    }
}
impl<const N: usize> Serialize for Inline<N> {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_seq(self.iter())
    }
}
impl<'de, const N: usize> Deserialize<'de> for Inline<N> {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let items = Vec::<usize>::deserialize(d)?;
        if items.len() > N {
            return Err(serde::de::Error::custom("Too many entries"));
        }
        Ok(Self::from(items.as_slice()))
    }
}

/// An envelope ID as `sent` keys it. Validated IDs are integers spelled as
/// JS spells them (ryu_js), at most 24 bytes ("-1.7976931348623157e+308"),
/// so they are stored inline; a longer key (only the unvalidated JSON debug
/// path can make one) falls back to the heap.
#[derive(Clone, Debug)]
enum SentKey {
    Inline {
        len: u8,
        bytes: [u8; SentKey::INLINE],
    },
    Heap(Box<str>),
}
impl SentKey {
    const INLINE: usize = 24;
    #[allow(clippy::cast_possible_truncation, reason = "len <= INLINE = 24")]
    fn new(s: &str) -> Self {
        let mut bytes = [0; Self::INLINE];
        match bytes.get_mut(..s.len()) {
            Some(head) => {
                head.copy_from_slice(s.as_bytes());
                Self::Inline {
                    len: s.len() as u8,
                    bytes,
                }
            }
            None => Self::Heap(s.into()),
        }
    }
    fn as_str(&self) -> &str {
        match self {
            // A whole &str was copied in, so the bytes are valid UTF-8.
            Self::Inline { len, bytes } => bytes
                .get(..usize::from(*len))
                .and_then(|b| std::str::from_utf8(b).ok())
                .unwrap_or_default(),
            Self::Heap(s) => s,
        }
    }
}
/// The CC value last sent per envelope ID on the current step, sorted by ID
/// (String order, as the BTreeMap it replaced). Serialized as that map was.
///
/// Bounds: `reserve_bounded` (control side, `crate::instance`) reserves
/// MAX_STEP_ENVELOPES entries and marks the map bounded. A bounded map
/// never grows: an insert that finds it full records nothing, so that CC is
/// sent again at the next envelope sample instead of being deduplicated.
/// It cannot fill under a native patch (prepare_patch caps a step at
/// MAX_STEP_ENVELOPES, and `land` clears the map) unless a restored
/// snapshot or a mid-step patch swap leaves IDs of other envelopes in it.
/// It never affects notes. An unbounded map (the WASM session) grows.
#[derive(Debug, Default)]
pub struct SentMap {
    entries: Vec<(SentKey, f64)>,
    bounded: bool,
}
impl Clone for SentMap {
    // A clone has only the capacity it needs, so it is never bounded.
    fn clone(&self) -> Self {
        Self {
            entries: self.entries.clone(),
            bounded: false,
        }
    }
}
impl SentMap {
    fn find(&self, key: &str) -> Result<usize, usize> {
        self.entries.binary_search_by(|(k, _)| k.as_str().cmp(key))
    }
    pub fn get(&self, key: &str) -> Option<f64> {
        self.find(key)
            .ok()
            .and_then(|i| self.entries.get(i))
            .map(|(_, v)| *v)
    }
    /// Records `value` for `key`; returns false if a full bounded map
    /// refused a new key.
    pub fn insert(&mut self, key: &str, value: f64) -> bool {
        match self.find(key) {
            Ok(i) => {
                if let Some(entry) = self.entries.get_mut(i) {
                    entry.1 = value;
                }
                true
            }
            Err(_) if self.bounded && self.entries.len() == self.entries.capacity() => false,
            Err(i) => {
                self.entries.insert(i, (SentKey::new(key), value));
                true
            }
        }
    }
    /// Empties the map, keeping its storage.
    pub fn clear(&mut self) {
        self.entries.clear();
    }
    pub fn capacity(&self) -> usize {
        self.entries.capacity()
    }
    /// Control side: reserves room for `total` entries and stops growth.
    pub fn reserve_bounded(&mut self, total: usize) {
        reserve_total(&mut self.entries, total);
        self.bounded = true;
    }
    pub fn iter(&self) -> impl Iterator<Item = (&str, f64)> {
        self.entries.iter().map(|(k, v)| (k.as_str(), *v))
    }
}
impl<K: AsRef<str>> FromIterator<(K, f64)> for SentMap {
    fn from_iter<I: IntoIterator<Item = (K, f64)>>(items: I) -> Self {
        let mut map = Self::default();
        for (k, v) in items {
            map.insert(k.as_ref(), v);
        }
        map
    }
}
impl Serialize for SentMap {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_map(self.iter())
    }
}
impl<'de> Deserialize<'de> for SentMap {
    // As BTreeMap<String, f64> did: any key order, a repeated key keeps its
    // last value.
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Entries;
        impl<'de> serde::de::Visitor<'de> for Entries {
            type Value = SentMap;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                write!(f, "a map of envelope IDs to values")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(
                self,
                mut map: A,
            ) -> Result<SentMap, A::Error> {
                let mut sent = SentMap::default();
                while let Some((k, v)) = map.next_entry::<String, f64>()? {
                    sent.insert(&k, v);
                }
                Ok(sent)
            }
        }
        d.deserialize_map(Entries)
    }
}
