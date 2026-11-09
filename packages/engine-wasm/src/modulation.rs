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

fn strings(items: &[&str]) -> Vec<Value> {
    items.iter().map(|s| json!(s)).collect()
}
fn numbers(from: i32, to: i32) -> Vec<Value> {
    (from..=to).map(|i| json!(i)).collect()
}
fn choices(t: &Target) -> Vec<Value> {
    match t.setting.as_str() {
        // shortest first, so an envelope's line goes up as the pace lengthens
        // (entities/modulation.ts): PACES itself runs longest first
        "pace" => strings(&PACES).into_iter().rev().collect(),
        "gate" => (0..19)
            .map(|i| json!((10 + i * 5) as f64 / 100.0))
            .collect(),
        "rule" => strings(&VOICE_RULES),
        "transposeAmt" => numbers(-24, 24),
        "size" => numbers(1, 64),
        "maxNotesPerStep" => numbers(1, 4),
        "direction" => strings(&["fwd", "bwd", "fwdbwd", "bwdfwd", "random", "random+"]),
        "loop" => strings(&["recorded", "all", "custom"]),
        "transposeFit" => strings(&["up", "down", "exclude", "ignore"]),
        "patternLength" => numbers(1, 16),
        "tonic" => numbers(0, 11),
        "scale" => {
            let mut c = vec![Value::Null];
            c.extend(strings(&SCALE_NAMES));
            c
        }
        "channel" => numbers(1, 16),
        "program" => numbers(0, 127),
        "articulation" => strings(&["none", "hold", "tie"]),
        "ratchet" => numbers(1, 4),
        "probability" => [10, 25, 33, 50, 67, 75, 90, 100]
            .iter()
            .map(|i| json!(i))
            .collect(),
        "condition" => strings(&[
            "always", "2:2", "3:3", "4:4", "5:5", "6:6", "7:7", "8:8", "1x", "2x", "3x", "4x",
            "5x", "6x", "7x", "last", "notLast",
        ]),
        _ => vec![json!(false), json!(true)],
    }
}
fn key(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => "none".into(),
        _ => v.to_string(),
    }
}
// choices() builds every range with the JSON type its setting reads back
// (numbers() for the integer settings, strings() for the names), so a
// mismatch here is a programming error, not bad input.
fn as_bool(v: &Value) -> bool {
    v.as_bool().expect("choices() typed a bool")
}
fn as_str(v: &Value) -> &str {
    v.as_str().expect("choices() typed a string")
}
fn as_f64(v: &Value) -> f64 {
    v.as_f64().expect("choices() typed a number")
}
fn as_usize(v: &Value) -> usize {
    usize::try_from(v.as_u64().expect("choices() typed a non-negative integer"))
        .expect("choices() integers are at most 127")
}
fn choice_index(c: &[Value], v: &Value) -> Option<usize> {
    if let Some(i) = c.iter().position(|x| key(x) == key(v)) {
        return Some(i);
    }
    let n = v.as_f64()?;
    let mut best = None;
    let mut distance = f64::INFINITY;
    for (i, c) in c.iter().enumerate() {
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
pub struct Index {
    pub patch: Patch,
    envelopes: Vec<HashMap<usize, usize>>,
    pub has_points: Vec<bool>,
    targets: HashMap<Target, usize>,
    pub mod_ccs: HashSet<usize>,
    voices: Vec<Vec<usize>>,
    sequencer: Vec<usize>,
    dots: HashMap<(usize, usize), Vec<usize>>,
    ranges: Vec<Vec<Value>>,
}
#[derive(Clone)]
pub struct Settings {
    pub size: usize,
    pub direction: String,
    pub loop_mode: String,
    pub transpose_amt: f64,
    pub max_notes_per_step: usize,
    pub pace: String,
    pub scale: Option<Scale>,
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
            targets: HashMap::new(),
            mod_ccs: HashSet::new(),
            voices: vec![vec![]; 4],
            sequencer: vec![],
            dots: HashMap::new(),
            ranges: vec![],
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
        for (i, m) in s.patch.modulations.iter().enumerate() {
            s.targets.entry(m.target.clone()).or_insert(i);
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
            s.ranges.push(c[from.min(to)..=from.max(to)].to_vec());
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
    fn value(&self, i: usize, step: usize, time: f64) -> Option<&Value> {
        let m = &self.patch.modulations[i];
        let e = self.envelopes[step].get(&m.cc)?;
        let cc = round(value_at(&self.patch.steps[step].envelopes[*e], time)?).clamp(0., 127.);
        let range = &self.ranges[i];
        let at = round(cc / 127.0 * (range.len() - 1) as f64) as usize;
        Some(&range[at])
    }
    pub fn has_target(&self, kind: &str, setting: &str, voice: Option<usize>) -> bool {
        self.targets.contains_key(&Target {
            kind: kind.into(),
            setting: setting.into(),
            voice,
            dot: None,
        })
    }
    pub fn action(
        &self,
        setting: &str,
        voice: Option<usize>,
        step: usize,
        time: f64,
    ) -> Option<bool> {
        let i = self.targets.get(&Target {
            kind: "action".into(),
            setting: setting.into(),
            voice,
            dot: None,
        })?;
        self.value(*i, step, time)?.as_bool()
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
    pub fn voice(&self, voice: usize, step: Option<usize>, time: f64) -> Voice {
        let mut v = self.patch.voices[voice].clone();
        let Some(step) = step else {
            return v;
        };
        // its Euclidean rhythm first, so a step driving its pattern length as
        // well has the last word; a Preset changes dots only (dot below)
        if let Some(r) = self.rhythm(voice, step) {
            v.pattern = r.pattern.clone();
            v.pattern_length = r.pattern_length;
        }
        for i in &self.voices[voice] {
            let Some(value) = self.value(*i, step, time) else {
                continue;
            };
            match self.patch.modulations[*i].target.setting.as_str() {
                "enabled" => v.enabled = as_bool(value),
                "pace" => v.pace = as_str(value).into(),
                "gate" => v.gate = as_f64(value),
                "rule" => v.rule = as_str(value).into(),
                "transposeAmt" => v.transpose_amt = as_f64(value),
                "transposeFit" => v.transpose_fit = as_str(value).into(),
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
    pub fn dot(&self, voice: usize, dot: usize, step: Option<usize>, time: f64) -> Dot {
        let mut d = self.patch.voices[voice].pattern[dot].clone();
        let Some(step) = step else {
            return d;
        };
        if let Some(p) = self.preset_dot(voice, dot, step, time) {
            d = p.clone();
        } else if let Some(r) = self.rhythm(voice, step) {
            d = r.pattern[dot].clone();
        }
        if let Some(mods) = self.dots.get(&(voice, dot)) {
            for i in mods {
                let Some(value) = self.value(*i, step, time) else {
                    continue;
                };
                match self.patch.modulations[*i].target.setting.as_str() {
                    "articulation" => d.articulation = as_str(value).into(),
                    "condition" => d.condition = as_str(value).into(),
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
    pub fn sequencer(&self, step: Option<usize>, time: f64) -> Settings {
        let p = &self.patch;
        let mut s = Settings {
            size: p.size,
            direction: p.direction.clone(),
            loop_mode: p.r#loop.mode.clone(),
            transpose_amt: p.transpose_amt,
            max_notes_per_step: p.max_notes_per_step,
            pace: p.pace.clone(),
            scale: p.scale.clone(),
            sync_voices: p.sync_voices,
        };
        let Some(step) = step else {
            return s;
        };
        let mut tonic = p.scale.as_ref().map(|s| s.tonic);
        let mut name = p.scale.as_ref().map(|s| s.name.clone());
        for i in &self.sequencer {
            let Some(v) = self.value(*i, step, time) else {
                continue;
            };
            match p.modulations[*i].target.setting.as_str() {
                "tonic" => tonic = v.as_f64(),
                "scale" => name = v.as_str().map(String::from),
                "pace" => s.pace = as_str(v).into(),
                "direction" => s.direction = as_str(v).into(),
                "loop" => s.loop_mode = as_str(v).into(),
                "syncVoices" => s.sync_voices = as_bool(v),
                "size" => s.size = as_usize(v),
                "maxNotesPerStep" => s.max_notes_per_step = as_usize(v),
                "transposeAmt" => s.transpose_amt = as_f64(v),
                _ => (),
            }
        }
        if name == p.scale.as_ref().map(|s| s.name.clone()) {
            if let Some(scale) = &mut s.scale {
                scale.tonic = tonic.unwrap_or(scale.tonic);
            }
        } else {
            s.scale = name.and_then(|name| {
                SCALE_NAMES.iter().position(|n| *n == name).map(|i| Scale {
                    name,
                    tonic: tonic.unwrap_or(0.0),
                    steps: SCALE_STEPS[i].to_vec(),
                    fit: p
                        .scale
                        .as_ref()
                        .map(|s| s.fit.clone())
                        .unwrap_or("up".into()),
                })
            });
        }
        s
    }
}
