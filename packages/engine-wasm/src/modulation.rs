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
        "pace" => strings(&PACES),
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
        "probability" => [100, 90, 75, 67, 50, 33, 25, 10]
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
            let mut range = c[from.min(to)..=from.max(to)].to_vec();
            if from > to {
                range.reverse();
            }
            s.ranges.push(range);
        }
        s
    }
    pub fn refresh_step(&mut self, step: usize) {
        let own = &self.patch.steps[step];
        let mut by_cc = HashMap::new();
        for (i, e) in own.envelopes.iter().enumerate() {
            by_cc.entry(e.cc).or_insert(i);
        }
        self.envelopes[step] = by_cc;
        self.has_points[step] = own.envelopes.iter().any(|e| !e.points.is_empty());
    }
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
                "enabled" => v.enabled = value.as_bool().unwrap(),
                "pace" => v.pace = value.as_str().unwrap().into(),
                "gate" => v.gate = value.as_f64().unwrap(),
                "rule" => v.rule = value.as_str().unwrap().into(),
                "transposeAmt" => v.transpose_amt = value.as_f64().unwrap(),
                "transposeFit" => v.transpose_fit = value.as_str().unwrap().into(),
                "patternLength" => v.pattern_length = value.as_u64().unwrap() as usize,
                "channel" => v.channel = value.as_u64().unwrap() as usize,
                "program" => v.program = value.as_u64().unwrap() as usize,
                // preset, euclidHits, euclidLength, euclidRotate: already
                // drawn into Patch::rhythms, read above
                _ => (),
            }
        }
        v
    }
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
                    "articulation" => d.articulation = value.as_str().unwrap().into(),
                    "condition" => d.condition = value.as_str().unwrap().into(),
                    "ratchet" => d.ratchet = value.as_u64().unwrap() as usize,
                    "probability" => d.probability = value.as_f64().unwrap(),
                    _ => (),
                }
            }
        }
        d
    }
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
                "pace" => s.pace = v.as_str().unwrap().into(),
                "direction" => s.direction = v.as_str().unwrap().into(),
                "loop" => s.loop_mode = v.as_str().unwrap().into(),
                "syncVoices" => s.sync_voices = v.as_bool().unwrap(),
                "size" => s.size = v.as_u64().unwrap() as usize,
                "maxNotesPerStep" => s.max_notes_per_step = v.as_u64().unwrap() as usize,
                "transposeAmt" => s.transpose_amt = v.as_f64().unwrap(),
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
