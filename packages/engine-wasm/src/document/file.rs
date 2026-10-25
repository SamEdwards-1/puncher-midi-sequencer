// parseFile, ported (#429): packages/core/src/file/file.ts parseFile and
// migrate, with inBeats (entities/envelope.ts toBeatTimes) and
// file/joins.ts withPatchJoinsAhead. See mod.rs for the contract.
//
// Order, as file.ts has it: JSON.parse, `brought` (renames.rs), the schema
// (schema.rs), only then the newer-version check (so a newer file that
// fails the check reports the check's error), then the migrations. The
// migrations run on a checked patch, so every field they read is there;
// they still read through Option and leave a field they can't read as it
// is, so nothing here can panic.
use super::json::{count_f64, index_of, num, J};
use super::tables::PACE_BEATS;
use super::{renames, schema, FileError, FileErrorKind, ParsedFile, FILE_VERSION};
use crate::rules::round;
use serde_json::Value;

pub(super) fn parse_file(text: &str) -> Result<ParsedFile, FileError> {
    let mut json: J = serde_json::from_str(text)
        .map_err(|_| FileError::new(FileErrorKind::NotJson, "That file isn't JSON."))?;
    renames::bring(&mut json);
    let (version, patch) =
        schema::file(&json).map_err(|e| FileError::new(FileErrorKind::Invalid, e.text()))?;
    // the schema has it a whole number from 1; past FILE_VERSION is newer
    let saved_version = (1..=FILE_VERSION)
        .find(|&v| f64::from(v) == version)
        .ok_or_else(|| {
            FileError::new(
                FileErrorKind::Newer,
                "That file was saved by a newer version of midiseq.",
            )
        })?;
    Ok(ParsedFile {
        saved_version,
        patch: migrate(saved_version, patch),
    })
}

/// migrate: 1 → 2 puts envelope times in beats; 5 → 6 moves holds and ties
/// a dot earlier. Every other version step happens before the check
/// (renames.rs) or changes nothing in a file (file.ts says which).
fn migrate(version: u32, mut patch: Value) -> Value {
    if version < 2 {
        in_beats(&mut patch);
    }
    if version < 6 {
        with_patch_joins_ahead(&mut patch);
    }
    patch
}

// TIME_DIGITS: times rounded to 1e-9 beat, so 1/3 compares with 1/3
const TIME_DIGITS: f64 = 1e9;

/// inBeats: envelope point times were fractions of the step, and are beats
/// from its start, scaled by the patch's pace (toBeatTimes).
fn in_beats(patch: &mut Value) {
    let pace = patch.get("pace").and_then(Value::as_str);
    let Some(&(_, step_beats)) = PACE_BEATS.iter().find(|(id, _)| Some(*id) == pace) else {
        return;
    };
    let Some(Value::Array(steps)) = patch.get_mut("steps") else {
        return;
    };
    for step in steps {
        let Some(Value::Array(envelopes)) = step.get_mut("envelopes") else {
            continue;
        };
        for envelope in envelopes {
            let Some(Value::Array(points)) = envelope.get_mut("points") else {
                continue;
            };
            for point in points {
                let time = point.get("time").and_then(Value::as_f64);
                if let (Some(time), Some(fields)) = (time, point.as_object_mut()) {
                    // left to right, as toBeatTimes multiplies
                    let beats = round(time * step_beats * TIME_DIGITS) / TIME_DIGITS;
                    fields.insert("time".to_owned(), num(beats));
                }
            }
        }
    }
}

/// movedDots: where each of a voice's dots' articulations moves, given the
/// dots that have one to move. The last dot is the first's, coming round;
/// a dot past the pattern's length whose place before is taken keeps its own.
fn moved_dots(dots: usize, pattern_length: usize, has: impl Fn(usize) -> bool) -> Vec<usize> {
    let last = pattern_length.saturating_sub(1);
    let mut taken = vec![last];
    let mut moved = Vec::with_capacity(dots);
    for dot in 0..dots {
        let to = match dot.checked_sub(1) {
            None => last,
            Some(before) if dot >= pattern_length && taken.contains(&before) => dot,
            Some(before) => before,
        };
        moved.push(to);
        if has(dot) {
            taken.push(to);
        }
    }
    moved
}

fn dot_target(modulation: &Value) -> Option<(f64, f64, &str)> {
    let target = modulation.get("target")?;
    if target.get("kind")?.as_str()? != "dot" {
        return None;
    }
    Some((
        target.get("voice")?.as_f64()?,
        target.get("dot")?.as_f64()?,
        target.get("setting")?.as_str()?,
    ))
}

fn articulation(dot: &Value) -> &str {
    dot.get("articulation")
        .and_then(Value::as_str)
        .unwrap_or("none")
}

/// withPatchJoinsAhead: a file from before version 6 has its holds and
/// ties a dot earlier, each with the CC driving it, so it plays as it did.
fn with_patch_joins_ahead(patch: &mut Value) {
    let articulation_dots: Vec<(f64, f64)> = match patch.get("modulations") {
        Some(Value::Array(modulations)) => modulations
            .iter()
            .filter_map(dot_target)
            .filter(|&(_, _, setting)| setting == "articulation")
            .map(|(voice, dot, _)| (voice, dot))
            .collect(),
        _ => Vec::new(),
    };
    let mut moved: Vec<Vec<usize>> = Vec::new();
    if let Some(Value::Array(voices)) = patch.get_mut("voices") {
        for (index, voice) in voices.iter_mut().enumerate() {
            let length = voice
                .get("patternLength")
                .and_then(Value::as_f64)
                .and_then(index_of)
                .unwrap_or(0);
            let Some(Value::Array(pattern)) = voice.get_mut("pattern") else {
                moved.push(Vec::new());
                continue;
            };
            let voice_at = count_f64(index);
            let moves = moved_dots(pattern.len(), length, |dot| {
                pattern.get(dot).is_some_and(|d| articulation(d) != "none")
                    || articulation_dots
                        .iter()
                        .any(|&(v, d)| v == voice_at && d == count_f64(dot))
            });
            let mut articulations = vec!["none".to_owned(); pattern.len()];
            for (dot, to) in pattern.iter().zip(&moves) {
                if articulation(dot) != "none" {
                    if let Some(slot) = articulations.get_mut(*to) {
                        articulation(dot).clone_into(slot);
                    }
                }
            }
            for (dot, now) in pattern.iter_mut().zip(articulations) {
                if let Some(fields) = dot.as_object_mut() {
                    fields.insert("articulation".to_owned(), Value::String(now));
                }
            }
            moved.push(moves);
        }
    }
    if let Some(Value::Array(modulations)) = patch.get_mut("modulations") {
        for modulation in modulations {
            let Some((voice, dot, "articulation")) = dot_target(modulation) else {
                continue;
            };
            let to = index_of(voice)
                .and_then(|v| moved.get(v))
                .and_then(|moves| moves.get(index_of(dot)?));
            let target = modulation.get_mut("target").and_then(Value::as_object_mut);
            if let (Some(&to), Some(target)) = (to, target) {
                target.insert("dot".to_owned(), num(count_f64(to)));
            }
        }
    }
}
