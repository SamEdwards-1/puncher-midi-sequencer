// enginePatch, ported (#429): packages/core/src/wasm/enginePatch.ts and
// what it calls: entities/modulation.ts (rhythmVoice, modulatedVoice as
// presetLoopBeats reads it, envelopeCC), entities/envelope.ts valueAt,
// entities/lookup.ts modulationLookup, entities/rhythmModulation.ts
// (presetDot, presetLoopBeats, withEuclidValues) and customPresets.ts
// customPreset. See mod.rs for the contract.
//
// Invariants: the output is the input patch plus `rhythms` and `presets`
// exactly as TypeScript builds them, null where it puts null; a patch with
// no voice rhythm modulation is returned as it is. A patch that doesn't
// have the shape parse_file gives (it is a public function) comes back
// unchanged rather than panicking. TypeScript's WeakMap caches are left
// out: they change how often values are worked out, never what they are.
use super::choices::Range;
use super::euclid::{own_preset, read_euclid, with_euclidean};
use super::json::{count_f64, num};
use super::tables::{Dot, C, PACE_BEATS, PRESETS};
use crate::rules::round;
use serde_json::{Map, Value};

pub(super) fn engine_patch(patch: &Value) -> Value {
    if !modulates_rhythm(patch) {
        return patch.clone();
    }
    derived(patch).unwrap_or_else(|| patch.clone())
}

const EUCLID_SETTINGS: &[&str] = &["euclidHits", "euclidLength", "euclidRotate"];

fn target_field<'a>(modulation: &'a Value, key: &str) -> Option<&'a Value> {
    modulation.get("target")?.get(key)
}

fn voice_setting(modulation: &Value) -> Option<&str> {
    if target_field(modulation, "kind")?.as_str()? != "voice" {
        return None;
    }
    target_field(modulation, "setting")?.as_str()
}

fn is_rhythm_setting(setting: &str) -> bool {
    setting == "preset" || EUCLID_SETTINGS.contains(&setting)
}

fn modulations(patch: &Value) -> &[Value] {
    patch
        .get("modulations")
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn modulates_rhythm(patch: &Value) -> bool {
    modulations(patch)
        .iter()
        .any(|m| voice_setting(m).is_some_and(is_rhythm_setting))
}

/// modulationLookup, for one voice: its Preset modulation (the first), its
/// Euclidean ones and its other settings', each in list order.
struct VoiceModulations<'a> {
    preset: Option<&'a Value>,
    euclids: Vec<&'a Value>,
    settings: Vec<&'a Value>,
}

fn voice_modulations(patch: &Value, voice: usize) -> VoiceModulations<'_> {
    let mut found = VoiceModulations {
        preset: None,
        euclids: Vec::new(),
        settings: Vec::new(),
    };
    let index = count_f64(voice);
    for modulation in modulations(patch) {
        let Some(setting) = voice_setting(modulation) else {
            continue;
        };
        if target_field(modulation, "voice").and_then(Value::as_f64) != Some(index) {
            continue;
        }
        if setting == "preset" {
            found.preset = found.preset.or(Some(modulation));
        } else if is_rhythm_setting(setting) {
            found.euclids.push(modulation);
        } else {
            found.settings.push(modulation);
        }
    }
    found
}

fn point(p: &Value) -> Option<(f64, f64)> {
    Some((p.get("time")?.as_f64()?, p.get("value")?.as_f64()?))
}

/// valueAt: each point's value held to the next ("steps") or ramped to it;
/// the first's before it and the last's after; at a shared time the later
/// point wins. None for no points (or one that can't be read).
fn value_at(points: &[Value], time: f64, steps: bool) -> Option<f64> {
    let (first_time, first_value) = point(points.first()?)?;
    if time < first_time {
        return Some(first_value);
    }
    // upper bound: the last point at a duplicate timestamp wins
    let (mut low, mut high) = (0, points.len());
    while low < high {
        let middle = low + (high - low) / 2;
        if point(points.get(middle)?)?.0 <= time {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    let Some(before) = low.checked_sub(1) else {
        return Some(first_value);
    };
    let (at, value) = point(points.get(before)?)?;
    let next = match points.get(low) {
        Some(next) => Some(point(next)?),
        None => None,
    };
    match next {
        Some((next_time, next_value)) if !steps && next_time != at => {
            let along = (time - at) / (next_time - at);
            Some(value + (next_value - value) * along)
        }
        _ => Some(value),
    }
}

/// envelopeCC: what a step's first envelope for `cc` sends `time` beats in,
/// rounded; None where the step has none, or it has no points.
fn envelope_cc(step: &Value, cc: f64, time: f64) -> Option<f64> {
    let envelope = step
        .get("envelopes")?
        .as_array()?
        .iter()
        .find(|e| e.get("cc").and_then(Value::as_f64) == Some(cc))?;
    let steps = envelope.get("shape").and_then(Value::as_str) == Some("steps");
    let points = envelope.get("points")?.as_array()?;
    value_at(points, time, steps).map(round)
}

// a modulation's value on a step as it lands: the choice its CC stands for
fn landed_value(modulation: &Value, step: &Value) -> Option<&'static C> {
    let cc = envelope_cc(step, modulation.get("cc")?.as_f64()?, 0.0)?;
    Range::of(modulation)?.value_at(cc)
}

/// A voice's dots and length as a step's Euclidean values draw them.
struct Drawn {
    pattern: Vec<Value>,
    pattern_length: f64,
}

/// rhythmVoice: the voice as `step`'s Euclidean Hits, Length and Rotate
/// draw it, by withEuclidValues; None where it plays as drawn.
fn rhythm_voice(own: &Value, euclids: &[&Value], step: &Value) -> Option<Drawn> {
    let mut values: [Option<Option<f64>>; 3] = [None; 3];
    for modulation in euclids {
        let setting = voice_setting(modulation).unwrap_or("");
        let Some(slot) = EUCLID_SETTINGS
            .iter()
            .position(|s| *s == setting)
            .and_then(|i| values.get_mut(i))
        else {
            continue;
        };
        let Some(value) = landed_value(modulation, step) else {
            continue;
        };
        *slot = Some(match value {
            C::Num(n) => Some(*n),
            _ => None,
        });
    }
    if values.iter().all(Option::is_none) {
        return None;
    }
    let pattern = own.get("pattern")?.as_array()?;
    let pattern_length = own.get("patternLength")?.as_f64()?;
    // withEuclidValues: a value that isn't a number is the dots' own
    let (own_hits, own_length, own_rotate) = read_euclid(pattern, pattern_length);
    let [hits, length, rotate] = values.map(Option::flatten);
    let length = length.unwrap_or(own_length);
    let hits = hits.unwrap_or(own_hits);
    let rotate = rotate.unwrap_or(own_rotate);
    if length == own_length && hits == own_hits && rotate == own_rotate {
        return None;
    }
    let (pattern, pattern_length) = with_euclidean(pattern, hits.min(length), length, rotate);
    Some(Drawn {
        pattern,
        pattern_length,
    })
}

fn dot_value(dot: &Dot) -> Value {
    let mut fields = Map::new();
    fields.insert("on".to_owned(), Value::Bool(dot.on));
    fields.insert("articulation".to_owned(), dot.articulation.into());
    fields.insert("accent".to_owned(), dot.accent.into());
    fields.insert("velocityOffset".to_owned(), dot.velocity_offset.into());
    fields.insert("ratchet".to_owned(), dot.ratchet.into());
    fields.insert("probability".to_owned(), dot.probability.into());
    fields.insert("condition".to_owned(), dot.condition.into());
    Value::Object(fields)
}

/// presetDot: a voice's dot `dot` as a Preset value draws it, the preset's
/// dots repeated over the voice's, a custom preset's from `custom` (the
/// patch's customPresets, customPreset). None for As drawn, the preset the
/// dots already are, or an id no preset has (an empty custom slot).
fn preset_dot(own: Option<&str>, value: &C, dot: usize, custom: Option<&Value>) -> Option<Value> {
    let C::Str(id) = value else {
        return None;
    };
    if own == Some(*id) {
        return None;
    }
    if let Some(preset) = PRESETS.iter().find(|p| p.id == *id) {
        let len = preset.dots.len();
        return preset.dots.get(dot.checked_rem(len)?).map(dot_value);
    }
    let dots = custom?
        .as_array()?
        .iter()
        .find(|p| p.get("id").and_then(Value::as_str) == Some(*id))?
        .get("dots")?
        .as_array()?;
    dots.get(dot.checked_rem(dots.len())?).cloned()
}

// paceBeats; NaN for a pace that isn't one, which JSON writes as null
fn pace_beats(pace: Option<&str>) -> f64 {
    PACE_BEATS
        .iter()
        .find(|(id, _)| Some(*id) == pace)
        .map_or(f64::NAN, |&(_, beats)| beats)
}

/// presetLoopBeats of modulatedVoice(patch, voice, step, 0): the voice's
/// pattern length times its pace as the step lands, the Euclidean rhythm
/// first, then its own settings' modulations (the last has the last word).
fn loop_beats(own: &Value, drawn: Option<&Drawn>, settings: &[&Value], step: &Value) -> Value {
    let mut length = drawn
        .map(|d| d.pattern_length)
        .or_else(|| own.get("patternLength").and_then(Value::as_f64))
        .unwrap_or(f64::NAN);
    let mut pace = own.get("pace").and_then(Value::as_str);
    for modulation in settings {
        let Some(value) = landed_value(modulation, step) else {
            continue;
        };
        match (voice_setting(modulation), value) {
            (Some("patternLength"), C::Num(n)) => length = *n,
            (Some("pace"), C::Str(id)) => pace = Some(id),
            _ => {}
        }
    }
    num(length * pace_beats(pace))
}

fn derived(patch: &Value) -> Option<Value> {
    let voices = patch.get("voices")?.as_array()?;
    let steps = patch.get("steps")?.as_array()?;
    let custom = patch.get("customPresets");
    let mut rhythms = Vec::with_capacity(voices.len());
    let mut presets = Vec::with_capacity(voices.len());
    for (index, own) in voices.iter().enumerate() {
        let lookup = voice_modulations(patch, index);
        let drawn: Vec<Option<Drawn>> = steps
            .iter()
            .map(|step| rhythm_voice(own, &lookup.euclids, step))
            .collect();
        rhythms.push(Value::Array(
            drawn
                .iter()
                .map(|d| match d {
                    None => Value::Null,
                    Some(d) => {
                        let mut fields = Map::new();
                        fields.insert("pattern".to_owned(), Value::Array(d.pattern.clone()));
                        fields.insert("patternLength".to_owned(), num(d.pattern_length));
                        Value::Object(fields)
                    }
                })
                .collect(),
        ));
        let Some(modulation) = lookup.preset else {
            presets.push(Value::Null);
            continue;
        };
        let pattern = own.get("pattern")?.as_array()?;
        let mine = own_preset(pattern, own.get("patternLength")?.as_f64()?);
        let dots: Vec<Value> = Range::of(modulation)?
            .values()
            .map(|value| match preset_dot(mine, value, 0, custom) {
                None => Value::Null,
                Some(_) => Value::Array(
                    (0..pattern.len())
                        .map(|dot| preset_dot(mine, value, dot, custom).unwrap_or(Value::Null))
                        .collect(),
                ),
            })
            .collect();
        let loops: Vec<Value> = steps
            .iter()
            .zip(&drawn)
            .map(|(step, d)| loop_beats(own, d.as_ref(), &lookup.settings, step))
            .collect();
        let mut fields = Map::new();
        fields.insert("cc".to_owned(), modulation.get("cc")?.clone());
        fields.insert("dots".to_owned(), Value::Array(dots));
        fields.insert("loops".to_owned(), Value::Array(loops));
        presets.push(Value::Object(fields));
    }
    let mut out = patch.as_object()?.clone();
    out.insert("rhythms".to_owned(), Value::Array(rhythms));
    out.insert("presets".to_owned(), Value::Array(presets));
    Some(Value::Object(out))
}
