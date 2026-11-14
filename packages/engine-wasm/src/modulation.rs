// The patch's modulation index: what a step's envelopes make of each voice,
// dot and sequencer setting at a given time.
//
// Invariants (#424):
// - Building an Index (`new`) allocates and runs on the control side. Every
//   lookup the engine makes while rendering (`voice`, `dot`, `sequencer`,
//   `action`, `voice_program`) allocates nothing: the results borrow from
//   the Index, and modulation values are typed `Choice`s, not serde Values.
// - `patch.modulations` never changes after `new` (patch deltas in
//   binary/patch.rs touch steps, voices, mod outputs and root fields; a
//   modulation edit builds a new Index), so the caches derived from them
//   stay valid. Caches derived from steps are refreshed by `refresh_step`.
use crate::{model::*, rules::*};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

pub const VOICE_RULES: [&str; 18] = [
    "nth",
    "lowest",
    "highest",
    "random",
    "up",
    "down",
    "updown",
    "downup",
    "updown+",
    "downup+",
    "rise",
    "fall",
    "outsidein",
    "insideout",
    "ends",
    "shuffle",
    "walk",
    "norepeat",
];
const SCALE_NAMES: [&str; 10] = [
    "major",
    "minor",
    "dorian",
    "phrygian",
    "lydian",
    "mixolydian",
    "harmonicMinor",
    "majorPentatonic",
    "minorPentatonic",
    "minorBlues",
];
const SCALE_STEPS: [&[f64]; 10] = [
    &[0., 2., 4., 5., 7., 9., 11.],
    &[0., 2., 3., 5., 7., 8., 10.],
    &[0., 2., 3., 5., 7., 9., 10.],
    &[0., 1., 3., 5., 7., 8., 10.],
    &[0., 2., 4., 6., 7., 9., 11.],
    &[0., 2., 4., 5., 7., 9., 10.],
    &[0., 2., 3., 5., 7., 8., 11.],
    &[0., 2., 4., 7., 9.],
    &[0., 3., 5., 7., 10.],
    &[0., 3., 5., 6., 7., 10.],
];

// === Modulation ranges ===
/// A modulation range entry, as `choices` types it. Copy, so reading one
/// while rendering clones nothing (a serde Value would clone its string).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Choice {
    Null,
    Bool(bool),
    Num(f64),
    Str(&'static str),
}
impl Choice {
    pub fn as_bool(self) -> Option<bool> {
        match self {
            Self::Bool(b) => Some(b),
            _ => None,
        }
    }
    pub fn as_f64(self) -> Option<f64> {
        match self {
            Self::Num(n) => Some(n),
            _ => None,
        }
    }
    pub fn as_str(self) -> Option<&'static str> {
        match self {
            Self::Str(s) => Some(s),
            _ => None,
        }
    }
}
// Each entry pairs the JSON value `choice_index` matches a modulation's
// from/to against (the same values as before #424, so matching is
// unchanged) with the typed value the engine reads.
fn strings(items: &[&'static str]) -> Vec<(Value, Choice)> {
    items.iter().map(|s| (json!(s), Choice::Str(s))).collect()
}
fn numbers(from: i32, to: i32) -> Vec<(Value, Choice)> {
    (from..=to)
        .map(|i| (json!(i), Choice::Num(f64::from(i))))
        .collect()
}
fn choices(t: &Target) -> Vec<(Value, Choice)> {
    match t.setting.as_str() {
        // shortest first, so an envelope's line goes up as the pace lengthens
        // (entities/modulation.ts): PACES itself runs longest first
        "pace" => strings(&PACES).into_iter().rev().collect(),
        "gate" => (0..19)
            .map(|i| {
                let gate = f64::from(10 + i * 5) / 100.0;
                (json!(gate), Choice::Num(gate))
            })
            .collect(),
        "rule" => strings(&VOICE_RULES),
        "transposeAmt" => numbers(-24, 24),
        "size" => numbers(1, 64),
        "maxNotesPerStep" => numbers(1, 4),
        "direction" => strings(&DIRECTIONS),
        "loop" => strings(&["recorded", "all", "custom"]),
        "transposeFit" => strings(&["up", "down", "exclude", "ignore"]),
        "patternLength" => numbers(1, 16),
        "tonic" => numbers(0, 11),
        "scale" => {
            let mut c = vec![(Value::Null, Choice::Null)];
            c.extend(strings(&SCALE_NAMES));
            c
        }
        "channel" => numbers(1, 16),
        "program" => numbers(0, 127),
        "articulation" => strings(&["none", "hold", "tie"]),
        "ratchet" => numbers(1, 4),
        "probability" => [10, 25, 33, 50, 67, 75, 90, 100]
            .iter()
            .map(|i| (json!(i), Choice::Num(f64::from(*i))))
            .collect(),
        "condition" => strings(&[
            "always", "2:2", "3:3", "4:4", "5:5", "6:6", "7:7", "8:8", "1x", "2x", "3x", "4x",
            "5x", "6x", "7x", "last", "notLast",
        ]),
        _ => vec![
            (json!(false), Choice::Bool(false)),
            (json!(true), Choice::Bool(true)),
        ],
    }
}
fn key(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => "none".into(),
        _ => v.to_string(),
    }
}
// choices() types every range as its setting reads it back (numbers() for
// the integer settings, strings() for the names), so a mismatch here is a
// programming error, not bad input.
fn as_bool(v: Choice) -> bool {
    v.as_bool().expect("choices() typed a bool")
}
fn as_str(v: Choice) -> &'static str {
    v.as_str().expect("choices() typed a string")
}
fn as_f64(v: Choice) -> f64 {
    v.as_f64().expect("choices() typed a number")
}
#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "checked just before: an integer in 0..=127"
)]
fn as_usize(v: Choice) -> usize {
    match v {
        Choice::Num(n) if (0.0..=127.0).contains(&n) && n.fract() == 0.0 => n as usize,
        _ => panic!("choices() typed an integer in 0..=127"),
    }
}
fn choice_index(c: &[(Value, Choice)], v: &Value) -> Option<usize> {
    if let Some(i) = c.iter().position(|(x, _)| key(x) == key(v)) {
        return Some(i);
    }
    let n = v.as_f64()?;
    let mut best = None;
    let mut distance = f64::INFINITY;
    for (i, (c, _)) in c.iter().enumerate() {
        if let Some(c) = c.as_f64() {
            let d = (c - n).abs();
            if d < distance {
                distance = d;
                best = Some(i);
            }
        }
    }
    best
}

// === Index ===
/// An action a modulation can drive (`Index::action`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Hold,
    Flip,
    Transpose,
    /// The Sync of one voice (0..=3).
    Sync(usize),
}
pub struct Index {
    pub patch: Patch,
    envelopes: Vec<HashMap<usize, usize>>,
    pub has_points: Vec<bool>,
    pub mod_ccs: HashSet<usize>,
    voices: Vec<Vec<usize>>,
    sequencer: Vec<usize>,
    dots: HashMap<(usize, usize), Vec<usize>>,
    ranges: Vec<Vec<Choice>>,
    // The first modulation of each action target, as a lookup of
    // Target { kind: "action", setting, voice, dot: None } found it.
    hold: Option<usize>,
    flip: Option<usize>,
    transpose: Option<usize>,
    sync: [Option<usize>; VOICES],
    // Whether Target { kind: "voice", setting: "program", voice, dot: None }
    // exists, per voice.
    program: [bool; VOICES],
}
/// A voice's settings as modulated at one moment, borrowed from the Index.
#[derive(Clone, Copy)]
pub struct VoiceView<'a> {
    pub enabled: bool,
    pub pace: &'a str,
    pub gate: f64,
    pub rule: &'a str,
    pub transpose_amt: f64,
    pub transpose_fit: &'a str,
    pub pattern_length: usize,
    pub velocity: f64,
    pub channel: usize,
    pub program: usize,
}
impl<'a> From<&'a Voice> for VoiceView<'a> {
    fn from(v: &'a Voice) -> Self {
        Self {
            enabled: v.enabled,
            pace: &v.pace,
            gate: v.gate,
            rule: &v.rule,
            transpose_amt: v.transpose_amt,
            transpose_fit: &v.transpose_fit,
            pattern_length: v.pattern_length,
            velocity: v.velocity,
            channel: v.channel,
            program: v.program,
        }
    }
}
/// A pattern dot as modulated at one moment, borrowed from the Index.
#[derive(Clone, Copy)]
pub struct DotView<'a> {
    pub on: bool,
    pub articulation: &'a str,
    pub accent: &'a str,
    pub velocity_offset: f64,
    pub ratchet: usize,
    pub probability: f64,
    pub condition: &'a str,
}
impl<'a> From<&'a Dot> for DotView<'a> {
    fn from(d: &'a Dot) -> Self {
        Self {
            on: d.on,
            articulation: &d.articulation,
            accent: &d.accent,
            velocity_offset: d.velocity_offset,
            ratchet: d.ratchet,
            probability: d.probability,
            condition: &d.condition,
        }
    }
}
/// What `rules::voiced` reads of a scale.
#[derive(Clone, Copy)]
pub struct ScaleView<'a> {
    pub tonic: f64,
    pub steps: &'a [f64],
}
/// The sequencer settings as modulated at one moment, borrowed from the Index.
#[derive(Clone, Copy)]
pub struct Settings<'a> {
    pub size: usize,
    pub direction: &'a str,
    pub loop_mode: &'a str,
    pub transpose_amt: f64,
    pub max_notes_per_step: usize,
    pub pace: &'a str,
    pub scale: Option<ScaleView<'a>>,
    pub sync_voices: bool,
}
impl Index {
    // validation::patch admits a target's voice as 0..=3 and dot as 0..=15,
    // and target() requires both for kind "voice"/"dot"; choice_index returns
    // an index into `c` or None, so from..=to lies inside `c`.
    #[allow(
        clippy::indexing_slicing,
        clippy::unwrap_used,
        reason = "validation::target bounds voice (0..=3, 4 lanes) and dot, and requires them for these kinds; from/to are indexes into c"
    )]
    pub fn new(patch: Patch) -> Self {
        let mut s = Self {
            envelopes: vec![],
            has_points: vec![],
            mod_ccs: HashSet::new(),
            voices: vec![vec![]; VOICES],
            sequencer: vec![],
            dots: HashMap::new(),
            ranges: vec![],
            hold: None,
            flip: None,
            transpose: None,
            sync: [None; VOICES],
            program: [false; VOICES],
            patch,
        };
        for step in &s.patch.steps {
            let mut by_cc = HashMap::new();
            for (i, e) in step.envelopes.iter().enumerate() {
                by_cc.entry(e.cc).or_insert(i);
            }
            s.envelopes.push(by_cc);
            s.has_points
                .push(step.envelopes.iter().any(|e| !e.points.is_empty()));
        }
        let mut targets = HashMap::new();
        for (i, m) in s.patch.modulations.iter().enumerate() {
            targets.entry(m.target.clone()).or_insert(i);
            s.mod_ccs.insert(m.cc);
            match m.target.kind.as_str() {
                "voice" => s.voices[m.target.voice.unwrap()].push(i),
                "sequencer" => s.sequencer.push(i),
                "dot" => s
                    .dots
                    .entry((m.target.voice.unwrap(), m.target.dot.unwrap()))
                    .or_default()
                    .push(i),
                _ => (),
            }
            let c = choices(&m.target);
            let from = choice_index(&c, &m.from).unwrap_or(0);
            let to = choice_index(&c, &m.to).unwrap_or(c.len() - 1);
            // low to high whichever way round the ends are given
            s.ranges.push(
                c[from.min(to)..=from.max(to)]
                    .iter()
                    .map(|(_, choice)| *choice)
                    .collect(),
            );
        }
        let find = |kind: &str, setting: &str, voice: Option<usize>| {
            targets
                .get(&Target {
                    kind: kind.into(),
                    setting: setting.into(),
                    voice,
                    dot: None,
                })
                .copied()
        };
        s.hold = find("action", "hold", None);
        s.flip = find("action", "flip", None);
        s.transpose = find("action", "transpose", None);
        for voice in 0..VOICES {
            s.sync[voice] = find("action", "sync", Some(voice));
            s.program[voice] = find("voice", "program", Some(voice)).is_some();
        }
        s
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "step < 64 = steps.len() (validation::delta); envelopes and has_points have one entry per step"
    )]
    pub fn refresh_step(&mut self, step: usize) {
        let own = &self.patch.steps[step];
        let mut by_cc = HashMap::new();
        for (i, e) in own.envelopes.iter().enumerate() {
            by_cc.entry(e.cc).or_insert(i);
        }
        self.envelopes[step] = by_cc;
        self.has_points[step] = own.envelopes.iter().any(|e| !e.points.is_empty());
    }
    // cc is clamped to 0..=127, so `at` lands in 0..range.len(); a range has
    // at most 128 entries (choices "program").
    #[allow(
        clippy::indexing_slicing,
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "i indexes modulations and ranges (one per modulation); step < 64; at is in 0..range.len()"
    )]
    fn value(&self, i: usize, step: usize, time: f64) -> Option<Choice> {
        let m = &self.patch.modulations[i];
        let e = self.envelopes[step].get(&m.cc)?;
        let cc = round(value_at(&self.patch.steps[step].envelopes[*e], time)?).clamp(0., 127.);
        let range = &self.ranges[i];
        let at = round(cc / 127.0 * (range.len() - 1) as f64) as usize;
        Some(range[at])
    }
    /// Whether a modulation targets the voice's program.
    pub fn voice_program(&self, voice: usize) -> bool {
        self.program.get(voice).copied().unwrap_or(false)
    }
    pub fn action(&self, action: Action, step: usize, time: f64) -> Option<bool> {
        let i = match action {
            Action::Hold => self.hold,
            Action::Flip => self.flip,
            Action::Transpose => self.transpose,
            Action::Sync(voice) => self.sync.get(voice).copied().flatten(),
        }?;
        self.value(i, step, time)?.as_bool()
    }
    // The voice's dots as `step`'s Euclidean modulations draw them, if they
    // change them (see Patch::rhythms).
    fn rhythm(&self, voice: usize, step: usize) -> Option<&Rhythm> {
        self.patch.rhythms.get(voice)?.get(step)?.as_ref()
    }
    // The voice's dot as its Preset envelope on `step` draws it for a dot
    // starting `time` beats in, if it changes it (see Patch::presets; the
    // core's presetTime and presetValue).
    #[allow(
        clippy::indexing_slicing,
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "step < 64 = steps.len(); cc is clamped to 0..=127 so at is in 0..dots.len(), and dots is non-empty (validation::patch)"
    )]
    fn preset_dot(&self, voice: usize, dot: usize, step: usize, time: f64) -> Option<&Dot> {
        let p = self.patch.presets.get(voice)?.as_ref()?;
        let e = self.envelopes[step].get(&p.cc)?;
        let read = if time < *p.loops.get(step)? {
            time
        } else {
            0.0
        };
        let cc = round(value_at(&self.patch.steps[step].envelopes[*e], read)?).clamp(0., 127.);
        let at = round(cc / 127.0 * (p.dots.len() - 1) as f64) as usize;
        p.dots.get(at)?.as_ref()?.get(dot)
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "voice < 4 = voices.len() (validation::patch); i indexes modulations"
    )]
    pub fn voice(&self, voice: usize, step: Option<usize>, time: f64) -> VoiceView<'_> {
        let mut v = VoiceView::from(&self.patch.voices[voice]);
        let Some(step) = step else {
            return v;
        };
        // its Euclidean rhythm first, so a step driving its pattern length as
        // well has the last word; a Preset changes dots only (dot below)
        if let Some(r) = self.rhythm(voice, step) {
            v.pattern_length = r.pattern_length;
        }
        for i in &self.voices[voice] {
            let Some(value) = self.value(*i, step, time) else {
                continue;
            };
            match self.patch.modulations[*i].target.setting.as_str() {
                "enabled" => v.enabled = as_bool(value),
                "pace" => v.pace = as_str(value),
                "gate" => v.gate = as_f64(value),
                "rule" => v.rule = as_str(value),
                "transposeAmt" => v.transpose_amt = as_f64(value),
                "transposeFit" => v.transpose_fit = as_str(value),
                "patternLength" => v.pattern_length = as_usize(value),
                "channel" => v.channel = as_usize(value),
                "program" => v.program = as_usize(value),
                // preset, euclidHits, euclidLength, euclidRotate: already
                // drawn into Patch::rhythms, read above
                _ => (),
            }
        }
        v
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "voice < 4 and dot < 16 index the patch's fixed pattern arrays (validation::patch); i indexes modulations"
    )]
    pub fn dot(&self, voice: usize, dot: usize, step: Option<usize>, time: f64) -> DotView<'_> {
        let mut d = DotView::from(&self.patch.voices[voice].pattern[dot]);
        let Some(step) = step else {
            return d;
        };
        if let Some(p) = self.preset_dot(voice, dot, step, time) {
            d = DotView::from(p);
        } else if let Some(r) = self.rhythm(voice, step) {
            d = DotView::from(&r.pattern[dot]);
        }
        if let Some(mods) = self.dots.get(&(voice, dot)) {
            for i in mods {
                let Some(value) = self.value(*i, step, time) else {
                    continue;
                };
                match self.patch.modulations[*i].target.setting.as_str() {
                    "articulation" => d.articulation = as_str(value),
                    "condition" => d.condition = as_str(value),
                    "ratchet" => d.ratchet = as_usize(value),
                    "probability" => d.probability = as_f64(value),
                    _ => (),
                }
            }
        }
        d
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "i indexes modulations; SCALE_NAMES and SCALE_STEPS are parallel 10-entry tables"
    )]
    pub fn sequencer(&self, step: Option<usize>, time: f64) -> Settings<'_> {
        let p = &self.patch;
        let mut s = Settings {
            size: p.size,
            direction: &p.direction,
            loop_mode: &p.r#loop.mode,
            transpose_amt: p.transpose_amt,
            max_notes_per_step: p.max_notes_per_step,
            pace: &p.pace,
            scale: p.scale.as_ref().map(|s| ScaleView {
                tonic: s.tonic,
                steps: &s.steps,
            }),
            sync_voices: p.sync_voices,
        };
        let Some(step) = step else {
            return s;
        };
        let mut tonic = p.scale.as_ref().map(|s| s.tonic);
        let mut name = p.scale.as_ref().map(|s| s.name.as_str());
        for i in &self.sequencer {
            let Some(v) = self.value(*i, step, time) else {
                continue;
            };
            match p.modulations[*i].target.setting.as_str() {
                "tonic" => tonic = v.as_f64(),
                "scale" => name = v.as_str(),
                "pace" => s.pace = as_str(v),
                "direction" => s.direction = as_str(v),
                "loop" => s.loop_mode = as_str(v),
                "syncVoices" => s.sync_voices = as_bool(v),
                "size" => s.size = as_usize(v),
                "maxNotesPerStep" => s.max_notes_per_step = as_usize(v),
                "transposeAmt" => s.transpose_amt = as_f64(v),
                _ => (),
            }
        }
        if name == p.scale.as_ref().map(|s| s.name.as_str()) {
            if let Some(scale) = &mut s.scale {
                scale.tonic = tonic.unwrap_or(scale.tonic);
            }
        } else {
            s.scale = name.and_then(|name| {
                SCALE_NAMES
                    .iter()
                    .position(|n| *n == name)
                    .map(|i| ScaleView {
                        tonic: tonic.unwrap_or(0.0),
                        steps: SCALE_STEPS[i],
                    })
            });
        }
        s
    }
}
