// What a file from before a version that changed what it may hold is read
// as, before it is checked (#429): packages/core/src/file/file.ts brought
// and the helpers of file/renames.ts it calls, version by version.
//
// Invariants: these run on the unchecked file, so every one leaves a value
// of a shape it doesn't expect as it is (the check then reports it). Keys
// are renamed as Object.fromEntries rebuilds them: in order, so where a
// file holds an old name and its new one, the later of the two wins (json.rs
// keeps the order for this). Only files saved before each version are
// touched, so the old names are free for settings of their own.
use super::json::{Entries, J};
use std::collections::HashSet;

// a file's patch's settings, voices' and actions' old names, now
const SEQUENCER: &[(&str, &str)] = &[("shiftAmt", "transposeAmt"), ("shiftFit", "transposeFit")];
const VOICE: &[(&str, &str)] = &[("offset", "transposeAmt"), ("offsetFit", "transposeFit")];
const ACTION: &[(&str, &str)] = &[("shift", "transpose")];
const GATE: &[(&str, &str)] = &[("length", "gate")];

fn renamed(names: &[(&str, &'static str)], key: &str) -> Option<&'static str> {
    names
        .iter()
        .find(|(old, _)| *old == key)
        .map(|&(_, now)| now)
}

/// withKeys: an object with each key `names` has under its new name.
fn with_keys(value: &mut J, names: &[(&str, &'static str)]) {
    if let J::Obj(entries) = value {
        let mut rebuilt = Entries::default();
        for (key, each) in std::mem::take(entries) {
            let key = renamed(names, &key).map_or(key, str::to_owned);
            rebuilt.put(key, each);
        }
        *value = rebuilt.into_object();
    }
}

fn kind(value: &J) -> Option<&str> {
    value.get("kind").and_then(J::as_str)
}

fn setting(value: &J) -> Option<&str> {
    value.get("setting").and_then(J::as_str)
}

// each item of the patch's array `key`, where it is an array
fn each_of(patch: &mut J, key: &str, mut change: impl FnMut(&mut J)) {
    if let Some(J::Arr(items)) = patch.get_mut(key) {
        items.iter_mut().for_each(&mut change);
    }
}

// the patch's modulations, those `keep` passes
fn retain_modulations(patch: &mut J, mut keep: impl FnMut(&J) -> bool) {
    if let Some(J::Arr(items)) = patch.get_mut("modulations") {
        items.retain(|m| keep(m));
    }
}

// a modulation's target, where both are objects
fn target_of(modulation: &J) -> Option<&J> {
    modulation.get("target").filter(|t| t.is_object())
}

/// renamedPatch (version 3): Shift became Transpose, and a voice's Offset
/// its own Transpose.
fn renamed_patch(patch: &mut J) {
    with_keys(patch, SEQUENCER);
    each_of(patch, "voices", |voice| with_keys(voice, VOICE));
    each_of(patch, "modulations", |modulation| {
        let Some(target) = modulation.get_mut("target").filter(|t| t.is_object()) else {
            return;
        };
        let names = match kind(target) {
            Some("voice") => VOICE,
            Some("sequencer") => SEQUENCER,
            Some("action") => ACTION,
            _ => return,
        };
        if let Some(now) = setting(target).and_then(|s| renamed(names, s)) {
            target.set("setting", J::Str(now.to_owned()));
        }
    });
}

/// withJumpProbabilities (version 4): a jump's chance rule became its own
/// probability; Last and Not last went, their jumps taken every time.
fn with_jump_probabilities(patch: &mut J) {
    each_of(patch, "steps", |step| {
        let Some(jump) = step.get_mut("jump").filter(|j| j.is_object()) else {
            return;
        };
        if jump.get("probability").is_some() {
            return;
        }
        let rule = jump.get("rule").filter(|r| r.is_object());
        let probability = match rule.and_then(kind) {
            // a chance with no pct gives an undefined probability, so none
            Some("chance") => rule.and_then(|r| r.get("pct")).cloned(),
            _ => Some(J::Num(100.0)),
        };
        if matches!(rule.and_then(kind), Some("chance" | "last" | "notLast")) {
            jump.set(
                "rule",
                J::Obj(vec![("kind".to_owned(), J::Str("always".to_owned()))]),
            );
        }
        // `probability: undefined` reads as missing, which it already is
        if let Some(p) = probability {
            jump.set("probability", p);
        }
    });
}

/// withScaleNames (version 4): a scale modulation runs between names.
fn with_scale_names(patch: &mut J) {
    each_of(patch, "modulations", |modulation| {
        let scale = target_of(modulation)
            .is_some_and(|t| kind(t) == Some("sequencer") && setting(t) == Some("scale"));
        if !scale {
            return;
        }
        for end in ["from", "to"] {
            let name = modulation
                .get(end)
                .filter(|v| v.is_object())
                .and_then(|v| v.get("name"))
                .filter(|n| n.as_str().is_some())
                .cloned();
            if let Some(name) = name {
                modulation.set(end, name);
            }
        }
    });
}

// a modulation of `kind`'s setting among `settings`
fn modulates(modulation: &J, of: &str, settings: &[&str]) -> bool {
    target_of(modulation)
        .is_some_and(|t| kind(t) == Some(of) && setting(t).is_some_and(|s| settings.contains(&s)))
}

/// withoutDotAccentOrVelocity (version 5).
fn without_dot_accent_or_velocity(patch: &mut J) {
    retain_modulations(patch, |m| !modulates(m, "dot", &["accent", "velocity"]));
}

/// withGates (version 7): a voice's Length became its Gate.
fn with_gates(patch: &mut J) {
    each_of(patch, "voices", |voice| with_keys(voice, GATE));
    each_of(patch, "modulations", |modulation| {
        if let Some(target) = modulation.get_mut("target").filter(|t| t.is_object()) {
            if kind(target) == Some("voice") && setting(target) == Some("length") {
                target.set("setting", J::Str("gate".to_owned()));
            }
        }
    });
}

// a JS value as a Set compares it (SameValueZero); objects and arrays are
// None, as no other modulation's can be the same reference
fn set_key(value: Option<&J>) -> Option<String> {
    match value {
        None => Some("u".to_owned()),
        Some(J::Null) => Some("n".to_owned()),
        Some(J::Bool(b)) => Some(format!("b{b}")),
        // + 0.0 makes -0 and 0 one key, as SameValueZero does
        Some(J::Num(n)) => Some(format!("#{}", n + 0.0)),
        Some(J::Str(s)) => Some(format!("s{s}")),
        Some(J::Arr(_) | J::Obj(_)) => None,
    }
}

const EUCLID_SETTINGS: &[&str] = &["euclidHits", "euclidLength", "euclidRotate"];

// voiceSetting's target: a modulation's, where it is a voice's
fn voice_target(modulation: &J) -> Option<&J> {
    target_of(modulation).filter(|t| kind(t) == Some("voice"))
}

/// withoutEuclidBesidePreset (version 9): a voice whose Preset is
/// modulated loses its Euclidean modulations.
fn without_euclid_beside_preset(patch: &mut J) {
    let Some(J::Arr(modulations)) = patch.get("modulations") else {
        return;
    };
    // A set, as renames.ts has it: this runs before the schema bounds the
    // list, so a Vec here made a crafted 16 MiB chunk take ~30 s (#429).
    let presets: HashSet<String> = modulations
        .iter()
        .filter_map(voice_target)
        .filter(|t| setting(t) == Some("preset"))
        .filter_map(|t| set_key(t.get("voice")))
        .collect();
    retain_modulations(patch, |m| {
        !voice_target(m).is_some_and(|t| {
            setting(t).is_some_and(|s| EUCLID_SETTINGS.contains(&s))
                && set_key(t.get("voice")).is_some_and(|voice| presets.contains(&voice))
        })
    });
}

/// withoutSequencerAutomation (version 11).
fn without_sequencer_automation(patch: &mut J) {
    retain_modulations(patch, |m| {
        !modulates(
            m,
            "sequencer",
            &[
                "size",
                "direction",
                "loop",
                "scale",
                "tonic",
                "transposeAmt",
                "transposeFit",
            ],
        )
    });
}

/// brought: `json`'s patch as it is read now, for a file saved before the
/// versions that changed what one may hold (savedBefore).
pub(super) fn bring(json: &mut J) {
    let version = match json.get("version") {
        Some(J::Num(v)) => *v,
        _ => return,
    };
    let Some(patch) = json.get_mut("patch") else {
        return;
    };
    // (the version a file must be saved before, what it is read as)
    type Step = (f64, fn(&mut J));
    let steps: [Step; 7] = [
        (3.0, renamed_patch),
        (4.0, with_jump_probabilities),
        (4.0, with_scale_names),
        (5.0, without_dot_accent_or_velocity),
        (7.0, with_gates),
        (9.0, without_euclid_beside_preset),
        (11.0, without_sequencer_automation),
    ];
    for (before, change) in steps {
        if version < before {
            change(patch);
        }
    }
}
