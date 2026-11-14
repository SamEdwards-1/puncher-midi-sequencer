// The checks a file is read through (#429): packages/core/src/file/file.ts
// MidiseqFileSchema and entities/schema.ts PatchSchema, built from the
// combinators of entities/validate.ts (validate.rs), with what they
// normalise on the way (customPresets.ts presetNameOf and bySlot, scale.ts
// normalizeSteps, paces.ts migratePace, modulation.ts choiceIndex for a
// range's ends).
//
// Invariants:
// - Each check takes the value as JS would read it (None is undefined) and
//   returns a fresh value holding only the fields it knows, or the first
//   thing wrong. Fields are checked in schema.ts's order, so the error is
//   the one TypeScript reports, worded byte for byte as validate.ts words
//   it (numbers in JS spelling, choices as JSON.stringify writes them).
// - Linear in the input: dedupes that TypeScript does with findIndex go
//   through a set here, with the same keep-the-first result.
use super::choices::{choice_index, choice_value, choices};
use super::json::{index_of, js_number, num, J};
use super::tables::{C, CUSTOM_PRESET_IDS, MIGRATED_PACES, PACE_BEATS};
use super::validate::{
    array, boolean, exactly, fail, integer, midi, nullable, number, object, one_of, put,
    put_optional, string, whole, Check, Count, Invalid, Seg, Within, ANY,
};
use crate::rules::round;
use serde_json::{Map, Value};
use std::collections::HashSet;

// === PACES (paces.ts) ===

// Object.prototype's names: `id in GOLDEN_BEATS` is true for these too,
// and nearestPace of what they hold (not numbers) compares NaN, so keeps
// the slowest pace. A file naming one opens in TypeScript; so it does here.
const OBJECT_PROTOTYPE: &[&str] = &[
    "constructor",
    "__defineGetter__",
    "__defineSetter__",
    "hasOwnProperty",
    "__lookupGetter__",
    "__lookupSetter__",
    "isPrototypeOf",
    "propertyIsEnumerable",
    "toString",
    "valueOf",
    "__proto__",
    "toLocaleString",
];

// PACES[0]: the slowest pace
fn slowest_pace() -> &'static str {
    PACE_BEATS
        .iter()
        .fold(None::<(&str, f64)>, |best, &(id, beats)| match best {
            Some((_, most)) if most >= beats => best,
            _ => Some((id, beats)),
        })
        .map_or("", |(id, _)| id)
}

// MAX_PACE_BEATS
fn max_pace_beats() -> f64 {
    PACE_BEATS
        .iter()
        .map(|&(_, beats)| beats)
        .fold(0.0, f64::max)
}

/// migratePace: what a pace id from an older file means now.
fn migrate_pace(id: &str) -> &str {
    if let Some(&(_, now)) = MIGRATED_PACES.iter().find(|(old, _)| *old == id) {
        return now;
    }
    if OBJECT_PROTOTYPE.contains(&id) {
        return slowest_pace();
    }
    id
}

/// PaceIdSchema.
fn pace(value: Option<&J>) -> Check {
    let ids: Vec<C> = PACE_BEATS.iter().map(|&(id, _)| C::Str(id)).collect();
    match value {
        Some(J::Str(s)) => one_of(Some(&J::Str(migrate_pace(s).to_owned())), &ids),
        _ => one_of(value, &ids),
    }
}

// === PATCH PARTS (schema.ts) ===

const PROBABILITIES: &[C] = &[
    C::Num(10.0),
    C::Num(25.0),
    C::Num(33.0),
    C::Num(50.0),
    C::Num(67.0),
    C::Num(75.0),
    C::Num(90.0),
    C::Num(100.0),
];
const FITS: &[C] = &[
    C::Str("up"),
    C::Str("down"),
    C::Str("exclude"),
    C::Str("ignore"),
];
const VOICE_INDEXES: &[C] = &[C::Num(0.0), C::Num(1.0), C::Num(2.0), C::Num(3.0)];

// `fit`: files from before one was kept read as up
fn fit(value: Option<&J>) -> Check {
    match value {
        None => Ok(Value::String("up".to_owned())),
        _ => one_of(value, FITS),
    }
}

fn step_index(value: Option<&J>) -> Check {
    whole(value, 0.0, 63.0)
}

fn probability(value: Option<&J>) -> Check {
    one_of(value, PROBABILITIES)
}

// JumpRuleSchema: a variant by `kind`
fn jump_rule(value: Option<&J>) -> Check {
    let o = object(value)?;
    let kind = one_of(
        o.get("kind"),
        &[C::Str("always"), C::Str("times"), C::Str("every")],
    )
    .within(Seg::Key("kind"))?;
    let mut out = Map::new();
    match kind.as_str() {
        Some("times") => {
            put(&mut out, o, "kind", |v| one_of(v, &[C::Str("times")]))?;
            let n: Vec<C> = (1..=7).map(|n| C::Num(f64::from(n))).collect();
            put(&mut out, o, "n", |v| one_of(v, &n))?;
        }
        Some("every") => {
            put(&mut out, o, "kind", |v| one_of(v, &[C::Str("every")]))?;
            let n: Vec<C> = (2..=8).map(|n| C::Num(f64::from(n))).collect();
            put(&mut out, o, "n", |v| one_of(v, &n))?;
        }
        _ => put(&mut out, o, "kind", |v| one_of(v, &[C::Str("always")]))?,
    }
    Ok(Value::Object(out))
}

fn jump(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "rule", jump_rule)?;
    put(&mut out, o, "probability", probability)?;
    put(&mut out, o, "dest", |v| nullable(v, step_index))?;
    put(&mut out, o, "normal", |v| nullable(v, step_index))?;
    Ok(Value::Object(out))
}

// EnvelopePointSchema
fn point(value: Option<&J>) -> Check<(f64, Value)> {
    let o = object(value)?;
    let time = number(o.get("time"), 0.0, max_pace_beats()).within(Seg::Key("time"))?;
    let level = midi(o.get("value")).within(Seg::Key("value"))?;
    let mut out = Map::new();
    out.insert("time".to_owned(), num(time));
    out.insert("value".to_owned(), level);
    Ok((time, Value::Object(out)))
}

// EnvelopeSchema
fn envelope(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "id", |v| {
        whole(v, f64::NEG_INFINITY, f64::INFINITY)
    })?;
    put(&mut out, o, "cc", midi)?;
    // a file written when a CC could follow a voice's channel lands on 1
    put(&mut out, o, "channel", |v| match v {
        Some(J::Str(s)) if s == "voice" => whole(Some(&J::Num(1.0)), 1.0, 16.0),
        _ => whole(v, 1.0, 16.0),
    })?;
    put_optional(&mut out, o, "shape", |v| {
        one_of(v, &[C::Str("steps"), C::Str("ramps")])
    })?;
    put(&mut out, o, "points", |v| {
        let mut points = array(v, &ANY, point)?;
        // stable, so two points at one time keep the order that makes their jump
        points.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        Ok(Value::Array(points.into_iter().map(|(_, p)| p).collect()))
    })?;
    Ok(Value::Object(out))
}

/// envelopesFromCCs: a step from when steps held CC events, each event an
/// envelope with one point at the step's start. None for any other value.
fn envelopes_from_ccs(step: &J) -> Option<J> {
    let J::Obj(entries) = step else {
        return None;
    };
    let ccs = step.get("ccs")?;
    if step.get("envelopes").is_some() {
        return None;
    }
    let envelopes = match ccs {
        J::Arr(events) => J::Arr(
            events
                .iter()
                .map(|event| match event {
                    // typeof "object": an array too, whose fields are all undefined
                    J::Obj(_) | J::Arr(_) => {
                        let mut converted = Vec::new();
                        for key in ["id", "cc", "channel"] {
                            if let Some(field) = event.get(key) {
                                converted.push((key.to_owned(), field.clone()));
                            }
                        }
                        let mut point = vec![("time".to_owned(), J::Num(0.0))];
                        if let Some(level) = event.get("value") {
                            point.push(("value".to_owned(), level.clone()));
                        }
                        converted.push(("points".to_owned(), J::Arr(vec![J::Obj(point)])));
                        J::Obj(converted)
                    }
                    other => other.clone(),
                })
                .collect(),
        ),
        other => other.clone(),
    };
    let mut rest: Vec<(String, J)> = entries
        .iter()
        .filter(|(key, _)| key != "ccs")
        .cloned()
        .collect();
    rest.push(("envelopes".to_owned(), envelopes));
    Some(J::Obj(rest))
}

// StepSchema
fn step(value: Option<&J>) -> Check {
    let converted = value.and_then(envelopes_from_ccs);
    let o = object(converted.as_ref().or(value))?;
    let mut out = Map::new();
    put(&mut out, o, "notes", |v| {
        array(
            v,
            &Count {
                min: 0,
                max: Some(16),
            },
            midi,
        )
        .map(Value::Array)
    })?;
    put(&mut out, o, "envelopes", |v| {
        array(v, &ANY, envelope).map(Value::Array)
    })?;
    put(&mut out, o, "state", |v| {
        one_of(v, &[C::Str("normal"), C::Str("rest"), C::Str("skip")])
    })?;
    put(&mut out, o, "jump", jump)?;
    Ok(Value::Object(out))
}

/// PatternStepSchema: a dot.
fn pattern_step(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "on", boolean)?;
    put(&mut out, o, "articulation", |v| {
        one_of(v, &[C::Str("none"), C::Str("hold"), C::Str("tie")])
    })?;
    put(&mut out, o, "accent", |v| {
        one_of(v, &[C::Str("none"), C::Str("+"), C::Str("-")])
    })?;
    // dots saved before they had velocities of their own play the voice's
    put(&mut out, o, "velocityOffset", |v| match v {
        None => Ok(num(0.0)),
        _ => whole(v, -126.0, 126.0),
    })?;
    put(&mut out, o, "ratchet", |v| {
        one_of(v, &[C::Num(1.0), C::Num(2.0), C::Num(3.0), C::Num(4.0)])
    })?;
    put(&mut out, o, "probability", probability)?;
    put(&mut out, o, "condition", |v| {
        one_of(v, choices("dot", "condition"))
    })?;
    Ok(Value::Object(out))
}

// VoiceSchema (VOICE_FIELDS)
fn voice(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "enabled", boolean)?;
    put(&mut out, o, "pace", pace)?;
    put(&mut out, o, "gate", |v| number(v, 0.1, 1.0).map(num))?;
    put(&mut out, o, "rule", |v| one_of(v, choices("voice", "rule")))?;
    put(&mut out, o, "transposeAmt", |v| whole(v, -24.0, 24.0))?;
    put(&mut out, o, "transposeFit", fit)?;
    put(&mut out, o, "patternLength", |v| whole(v, 1.0, 16.0))?;
    put(&mut out, o, "pattern", |v| {
        array(v, &exactly(16), pattern_step).map(Value::Array)
    })?;
    put(&mut out, o, "velocity", |v| whole(v, 1.0, 127.0))?;
    put(&mut out, o, "channel", |v| whole(v, 1.0, 16.0))?;
    // older files predate the built-in sound
    put(&mut out, o, "program", |v| match v {
        None => Ok(num(0.0)),
        _ => midi(v),
    })?;
    Ok(Value::Object(out))
}

// JS's \s, which String.prototype.trim also strips: char::is_whitespace
// differs (it has U+0085, and lacks U+FEFF)
fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
    )
}

/// presetNameOf: trimmed, one space between words, at most
/// MAX_PRESET_NAME_LENGTH (40) UTF-16 code units, trimmed again. Where the
/// cut halves a surrogate pair, JS keeps a lone surrogate, which a Rust
/// string can't hold: U+FFFD stands in, as any UTF-8 encoding of that JS
/// string would write it.
fn preset_name_of(name: &str) -> String {
    const MAX_UNITS: usize = 40;
    let mut collapsed = String::new();
    let mut spaced = false;
    for c in name.trim_matches(is_js_space).chars() {
        if is_js_space(c) {
            if !spaced {
                collapsed.push(' ');
            }
            spaced = true;
        } else {
            collapsed.push(c);
            spaced = false;
        }
    }
    let mut cut = String::new();
    let mut units = 0;
    for c in collapsed.chars() {
        let width = c.len_utf16();
        if units + width > MAX_UNITS {
            if units < MAX_UNITS {
                cut.push('\u{fffd}');
            }
            break;
        }
        cut.push(c);
        units += width;
    }
    cut.trim_matches(is_js_space).to_owned()
}

// CustomPresetSchema
fn custom_preset(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    let ids: Vec<C> = CUSTOM_PRESET_IDS.iter().map(|id| C::Str(id)).collect();
    put(&mut out, o, "id", |v| one_of(v, &ids))?;
    put(&mut out, o, "name", |v| {
        string(v).map(|name| Value::String(preset_name_of(&name)))
    })?;
    put(&mut out, o, "pace", pace)?;
    put(&mut out, o, "dots", |v| {
        array(
            v,
            &Count {
                min: 1,
                max: Some(16),
            },
            pattern_step,
        )
        .map(Value::Array)
    })?;
    Ok(Value::Object(out))
}

// customPresets: a slot held twice keeps the first, and they're kept in
// slot order (bySlot)
fn custom_presets(value: Option<&J>) -> Check {
    let presets = array(
        value,
        &Count {
            min: 0,
            max: Some(CUSTOM_PRESET_IDS.len()),
        },
        custom_preset,
    )?;
    let slot = |preset: &Value| {
        preset
            .get("id")
            .and_then(Value::as_str)
            .and_then(|id| CUSTOM_PRESET_IDS.iter().position(|slot| *slot == id))
    };
    let mut held = HashSet::new();
    let mut kept: Vec<Value> = presets
        .into_iter()
        .filter(|preset| held.insert(slot(preset)))
        .collect();
    kept.sort_by_key(slot);
    Ok(Value::Array(kept))
}

// SignatureSchema (signatures.ts limits: MAX_SIGNATURE_BAR, MAX_NUMERATOR,
// SIGNATURE_DENOMINATORS)
fn signature(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "bar", |v| whole(v, 1.0, 9999.0))?;
    put(&mut out, o, "numerator", |v| whole(v, 1.0, 99.0))?;
    put(&mut out, o, "denominator", |v| {
        one_of(
            v,
            &[
                C::Num(1.0),
                C::Num(2.0),
                C::Num(4.0),
                C::Num(8.0),
                C::Num(16.0),
                C::Num(32.0),
            ],
        )
    })?;
    Ok(Value::Object(out))
}

// signatures: a bar given twice keeps the first, and they're kept in bar
// order (MAX_SIGNATURES, 64, at most)
fn signatures(value: Option<&J>) -> Check {
    let all = array(
        value,
        &Count {
            min: 1,
            max: Some(64),
        },
        signature,
    )?;
    let bar = |s: &Value| s.get("bar").and_then(Value::as_f64).unwrap_or(0.0);
    let mut held = HashSet::new();
    let mut kept: Vec<Value> = all
        .into_iter()
        .filter(|s| held.insert(bar(s).to_bits()))
        .collect();
    // stable, as Array.prototype.sort is; bars are whole numbers, never NaN
    kept.sort_by(|a, b| bar(a).total_cmp(&bar(b)));
    Ok(Value::Array(kept))
}

// ModOutSchema
fn mod_out(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "source", |v| {
        one_of(
            v,
            &[
                C::Str("seqX"),
                C::Str("seqY"),
                C::Str("phase"),
                C::Str("actionOr"),
                C::Str("voice1Random"),
                C::Str("voice2Random"),
                C::Str("voice3Random"),
                C::Str("voice4Random"),
            ],
        )
    })?;
    put(&mut out, o, "enabled", boolean)?;
    put(&mut out, o, "cc", midi)?;
    put(&mut out, o, "min", midi)?;
    put(&mut out, o, "max", midi)?;
    put(&mut out, o, "smoothing", |v| number(v, 0.0, 1.0).map(num))?;
    Ok(Value::Object(out))
}

// === MODULATIONS (schema.ts ModulationSchema and its target) ===

const VOICE_SETTINGS: &[C] = &[
    C::Str("enabled"),
    C::Str("pace"),
    C::Str("gate"),
    C::Str("rule"),
    C::Str("transposeAmt"),
    C::Str("transposeFit"),
    C::Str("patternLength"),
    C::Str("channel"),
    C::Str("program"),
    // its rhythm, since file version 8
    C::Str("preset"),
    C::Str("euclidHits"),
    C::Str("euclidLength"),
    C::Str("euclidRotate"),
];

// a target field and its check
type Field<'a> = (&'static str, &'a dyn Fn(Option<&J>) -> Check);

// target fields in the order each variant's object lists them
fn target_fields(o: &J, fields: &[Field]) -> Check {
    let mut out = Map::new();
    for (key, check) in fields {
        put(&mut out, o, key, check)?;
    }
    Ok(Value::Object(out))
}

// renamedAction: Hold and Sync were Hang and Bump
fn renamed_action(value: &J) -> Option<J> {
    if value.get("kind").and_then(J::as_str) != Some("action") {
        return None;
    }
    let now = match value.get("setting").and_then(J::as_str)? {
        "hang" => "hold",
        "bump" => "sync",
        _ => return None,
    };
    let mut renamed = value.clone();
    renamed.set("setting", J::Str(now.to_owned()));
    Some(renamed)
}

// ModulationTargetSchema
fn target(value: Option<&J>) -> Check {
    let renamed = value.and_then(renamed_action);
    let o = object(renamed.as_ref().or(value))?;
    let kind = one_of(
        o.get("kind"),
        &[
            C::Str("voice"),
            C::Str("sequencer"),
            C::Str("action"),
            C::Str("dot"),
        ],
    )
    .within(Seg::Key("kind"))?;
    let voice = |v: Option<&J>| one_of(v, VOICE_INDEXES);
    match kind.as_str() {
        Some("voice") => target_fields(
            o,
            &[
                ("kind", &|v| one_of(v, &[C::Str("voice")])),
                ("voice", &voice),
                ("setting", &|v| one_of(v, VOICE_SETTINGS)),
            ],
        ),
        Some("sequencer") => target_fields(
            o,
            &[
                ("kind", &|v| one_of(v, &[C::Str("sequencer")])),
                ("setting", &|v| {
                    one_of(
                        v,
                        &[
                            C::Str("pace"),
                            C::Str("maxNotesPerStep"),
                            C::Str("syncVoices"),
                        ],
                    )
                }),
            ],
        ),
        // a plain union, since an action is one kind whether or not it has
        // a voice; neither failure is reported, as union reports neither
        Some("action") => target_fields(
            o,
            &[
                ("kind", &|v| one_of(v, &[C::Str("action")])),
                ("setting", &|v| one_of(v, &[C::Str("sync")])),
                ("voice", &voice),
            ],
        )
        .or_else(|_| {
            target_fields(
                o,
                &[
                    ("kind", &|v| one_of(v, &[C::Str("action")])),
                    ("setting", &|v| {
                        one_of(v, &[C::Str("hold"), C::Str("flip"), C::Str("transpose")])
                    }),
                ],
            )
        })
        .or_else(|_| fail("Invalid input")),
        _ => target_fields(
            o,
            &[
                ("kind", &|v| one_of(v, &[C::Str("dot")])),
                ("voice", &voice),
                ("dot", &|v| whole(v, 0.0, 15.0)),
                ("setting", &|v| {
                    one_of(
                        v,
                        &[
                            C::Str("articulation"),
                            C::Str("ratchet"),
                            C::Str("probability"),
                            C::Str("condition"),
                        ],
                    )
                }),
            ],
        ),
    }
}

// ModulationValueSchema: union(nullable(boolean), number(), string)
fn modulation_value(value: Option<&J>) -> Check {
    match value {
        Some(J::Null) => Ok(Value::Null),
        Some(J::Bool(b)) => Ok(Value::Bool(*b)),
        Some(J::Num(n)) if n.is_finite() => Ok(num(*n)),
        Some(J::Str(s)) => Ok(Value::String(s.clone())),
        _ => fail("Invalid input"),
    }
}

/// ModulationSchema: a range's ends read as the setting's value nearest
/// them (choiceIndex), one it has no such value for as its first or last,
/// then low to high.
fn modulation(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "target", target)?;
    put(&mut out, o, "cc", midi)?;
    put(&mut out, o, "from", modulation_value)?;
    put(&mut out, o, "to", modulation_value)?;
    let target = out.get("target");
    let setting = |key| target.and_then(|t| t.get(key)).and_then(Value::as_str);
    let choices = choices(
        setting("kind").unwrap_or(""),
        setting("setting").unwrap_or(""),
    );
    for (key, otherwise) in [("from", choices.first()), ("to", choices.last())] {
        let at = choice_index(choices, out.get(key));
        if let Some(choice) = at.and_then(|at| choices.get(at)).or(otherwise) {
            out.insert(key.to_owned(), choice_value(choice));
        }
    }
    // risingModulation: From the low end. A file from before version 12 had
    // its falling ranges turned over, envelopes and all (renames.rs), so a
    // pair still the wrong way round was edited by hand: only its ends swap.
    let from = choice_index(choices, out.get("from"));
    let to = choice_index(choices, out.get("to"));
    if matches!((from, to), (Some(from), Some(to)) if from > to) {
        if let (Some(from), Some(to)) = (out.remove("from"), out.remove("to")) {
            out.insert("from".to_owned(), to);
            out.insert("to".to_owned(), from);
        }
    }
    Ok(Value::Object(out))
}

/// modulationTargetKey: sameTarget's kind, setting, voice and dot as one key.
fn target_key(modulation: &Value) -> String {
    let target = modulation.get("target");
    let field = |key| match target.and_then(|t| t.get(key)) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.as_f64().map(js_number).unwrap_or_default(),
        _ => String::new(),
    };
    format!(
        "{}:{}:{}:{}",
        field("kind"),
        field("voice"),
        field("dot"),
        field("setting")
    )
}

// modulations: files from before modulation have none; a setting modulated
// twice keeps the first
fn modulations(value: Option<&J>) -> Check {
    let checked = match value {
        None => Vec::new(),
        _ => array(value, &ANY, modulation)?,
    };
    let mut seen = HashSet::new();
    Ok(Value::Array(
        checked
            .into_iter()
            .filter(|m| seen.insert(target_key(m)))
            .collect(),
    ))
}

// === PATCH AND FILE ===

// ScaleSchema; its steps by normalizeSteps: the tonic's 0 among them, each
// once, ascending
fn scale(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "tonic", |v| whole(v, 0.0, 11.0))?;
    put(&mut out, o, "name", |v| string(v).map(Value::String))?;
    put(&mut out, o, "steps", |v| {
        let steps = array(
            v,
            &Count {
                min: 1,
                max: Some(12),
            },
            |s| integer(s, 0.0, 11.0),
        )?;
        let mut held = [false; 12];
        let classes =
            std::iter::once(0.0).chain(steps.into_iter().map(|s| (round(s) % 12.0 + 12.0) % 12.0));
        for class in classes {
            if let Some(slot) = index_of(class).and_then(|i| held.get_mut(i)) {
                *slot = true;
            }
        }
        Ok(Value::Array(
            (0..12u8)
                .zip(held)
                .filter(|&(_, on)| on)
                .map(|(class, _)| Value::from(class))
                .collect(),
        ))
    })?;
    put(&mut out, o, "fit", fit)?;
    Ok(Value::Object(out))
}

/// PatchSchema.
fn patch(value: Option<&J>) -> Check {
    let o = object(value)?;
    let mut out = Map::new();
    put(&mut out, o, "version", |v| one_of(v, &[C::Num(1.0)]))?;
    put(&mut out, o, "name", |v| string(v).map(Value::String))?;
    // files from when the grid was 4 × 4 or 8 × 8 named the size instead
    put(&mut out, o, "size", |v| match v.and_then(J::as_str) {
        Some("small") => whole(Some(&J::Num(16.0)), 1.0, 64.0),
        Some("large") => whole(Some(&J::Num(64.0)), 1.0, 64.0),
        _ => whole(v, 1.0, 64.0),
    })?;
    put(&mut out, o, "loop", |v| {
        let o = object(v)?;
        let mut out = Map::new();
        put(&mut out, o, "mode", |v| {
            one_of(v, &[C::Str("recorded"), C::Str("all"), C::Str("custom")])
        })?;
        put(&mut out, o, "end", step_index)?;
        Ok(Value::Object(out))
    })?;
    // a file from when this was fixed at four, or could ask for sixteen, is
    // read as whatever it meant within today's range (NOTES_PER_STEP, 4)
    put(&mut out, o, "maxNotesPerStep", |v| match v {
        Some(J::Num(n)) => whole(Some(&J::Num(round(*n).clamp(1.0, 4.0))), 1.0, 4.0),
        None => Ok(num(4.0)),
        _ => whole(v, 1.0, 4.0),
    })?;
    put(&mut out, o, "syncVoices", boolean)?;
    put(&mut out, o, "pace", pace)?;
    put(&mut out, o, "direction", |v| {
        one_of(
            v,
            &[
                C::Str("fwd"),
                C::Str("bwd"),
                C::Str("fwdbwd"),
                C::Str("bwdfwd"),
                C::Str("random"),
                C::Str("random+"),
            ],
        )
    })?;
    put(&mut out, o, "transposeAmt", |v| whole(v, -24.0, 24.0))?;
    put(&mut out, o, "transposeFit", fit)?;
    put(&mut out, o, "tempo", |v| number(v, 20.0, 400.0).map(num))?;
    // files from before scales have none
    put(&mut out, o, "scale", |v| match v {
        None => Ok(Value::Null),
        _ => nullable(v, scale),
    })?;
    put(&mut out, o, "steps", |v| {
        array(v, &exactly(64), step).map(Value::Array)
    })?;
    put(&mut out, o, "voices", |v| {
        array(v, &exactly(4), voice).map(Value::Array)
    })?;
    put(&mut out, o, "modOuts", |v| {
        array(v, &exactly(8), mod_out).map(Value::Array)
    })?;
    put(&mut out, o, "modulations", modulations)?;
    put_optional(&mut out, o, "customPresets", custom_presets)?;
    put_optional(&mut out, o, "signatures", signatures)?;
    Ok(Value::Object(out))
}

/// MidiseqFileSchema: the file's version as saved, and its checked patch.
pub(super) fn file(value: &J) -> Result<(f64, Value), Invalid> {
    let o = object(Some(value))?;
    // checked on open, so another JSON file is refused rather than misread
    one_of(o.get("format"), &[C::Str("midiseq")]).within(Seg::Key("format"))?;
    let version = integer(o.get("version"), 1.0, f64::INFINITY).within(Seg::Key("version"))?;
    let mut ignored = Map::new();
    put_optional(&mut ignored, o, "app", |v| {
        let o = object(v)?;
        let mut out = Map::new();
        put(&mut out, o, "name", |v| string(v).map(Value::String))?;
        put(&mut out, o, "version", |v| string(v).map(Value::String))?;
        Ok(Value::Object(out))
    })?;
    put_optional(&mut ignored, o, "savedAt", |v| string(v).map(Value::String))?;
    let patch = patch(o.get("patch")).within(Seg::Key("patch"))?;
    put_optional(&mut ignored, o, "ui", |v| {
        let o = object(v)?;
        let mut out = Map::new();
        put_optional(&mut out, o, "selectedVoice", |v| whole(v, 0.0, 3.0))?;
        put_optional(&mut out, o, "selectedStep", |v| whole(v, 0.0, 63.0))?;
        Ok(Value::Object(out))
    })?;
    Ok((version, patch))
}

#[cfg(test)]
mod tests {
    use super::preset_name_of;

    #[test]
    fn a_preset_name_is_cut_in_utf16_units_with_js_whitespace() {
        // U+0085 is not JS whitespace (Rust's trim would strip it); U+FEFF is
        assert_eq!(preset_name_of("\u{feff} a \u{85}\t\n b "), "a \u{85} b");
        // 39 units then a surrogate pair: JS keeps half of it
        let name = format!("{}\u{1f600}", "a".repeat(39));
        assert_eq!(preset_name_of(&name), format!("{}\u{fffd}", "a".repeat(39)));
    }
}
