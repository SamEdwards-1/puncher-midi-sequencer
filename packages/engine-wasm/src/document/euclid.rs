// A voice's dots read and redrawn as rhythms (#429), for enginePatch:
// packages/core/src/entities/euclid.ts (euclidean, readEuclid,
// withEuclidean) and entities/rhythmPresets.ts (formatRhythm, and the
// preset half of recognizePattern, which is all ownPreset reads).
//
// Invariants: the built-in presets are tables.rs PRESETS, generated from
// RHYTHM_PRESETS in their own order (recognizePattern takes the first that
// matches). Sizes are bounded by MAX_PATTERN_LENGTH before anything is
// allocated, and a dot past the pattern's end (which TypeScript would read
// as undefined and throw on) simply doesn't match.
use super::json::{count_f64, index_of};
use super::tables::PRESETS;
use crate::rules::round;
use serde_json::Value;

/// MAX_PATTERN_LENGTH in packages/core/src/entities/types.ts.
pub(super) const MAX_PATTERN_LENGTH: usize = 16;

fn on(dot: &Value) -> bool {
    dot.get("on").and_then(Value::as_bool).unwrap_or(false)
}

/// euclidean: E(hits, length) by Bjorklund's algorithm, turned `rotate`
/// dots later. Hits clamp to 0..length; rotate wraps. Empty for a length
/// past MAX_PATTERN_LENGTH, which no pattern has.
pub(super) fn euclidean(hits: f64, length: f64, rotate: f64) -> Vec<bool> {
    let size_f = length.floor().max(0.0);
    let Some(size) = index_of(size_f).filter(|&s| s > 0 && s <= MAX_PATTERN_LENGTH) else {
        return Vec::new();
    };
    let count = index_of(hits.floor().max(0.0).min(size_f)).unwrap_or(0);
    let mut groups: Vec<Vec<bool>> = vec![vec![true]; count];
    let mut remainder: Vec<Vec<bool>> = vec![vec![false]; size - count];
    // pair a group with a remainder until at most one remainder is left; the
    // unpaired ones of the longer list become the new remainders
    while remainder.len() > 1 && !groups.is_empty() {
        let paired = groups.len().min(remainder.len());
        let mut joined = Vec::with_capacity(paired);
        for (group, extra) in groups.iter().zip(&remainder) {
            let mut both = group.clone();
            both.extend_from_slice(extra);
            joined.push(both);
        }
        remainder = if groups.len() > paired {
            groups.split_off(paired)
        } else {
            remainder.split_off(paired)
        };
        groups = joined;
    }
    let base: Vec<bool> = groups.into_iter().chain(remainder).flatten().collect();
    let n = count_f64(size);
    let shift = index_of((rotate.floor() % n + n) % n).unwrap_or(0);
    (0..size)
        .map(|index| base.get((index + shift) % size).copied().unwrap_or(false))
        .collect()
}

/// readEuclid (no last turn): how many of the pattern's dots are on, how
/// long it is, and the smallest turn of E(hits, length) they are, else 0.
pub(super) fn read_euclid(pattern: &[Value], pattern_length: f64) -> (f64, f64, f64) {
    let dots = pattern
        .get(..index_of(pattern_length).unwrap_or(0).min(pattern.len()))
        .unwrap_or(&[]);
    let hits = count_f64(dots.iter().filter(|d| on(d)).count());
    let matches = |rotate: f64| {
        let drawn = euclidean(hits, pattern_length, rotate);
        drawn.len() == dots.len() && drawn.iter().zip(dots).all(|(&o, dot)| o == on(dot))
    };
    let turns = index_of(pattern_length)
        .unwrap_or(0)
        .min(MAX_PATTERN_LENGTH);
    let rotate = (0..turns)
        .map(count_f64)
        .find(|&turn| matches(turn))
        .unwrap_or(0.0);
    (hits, pattern_length, rotate)
}

/// withEuclidean: the dots turned on and off as E(hits, length, rotate),
/// that length (1 to MAX_PATTERN_LENGTH) the pattern's, every dot keeping
/// its other options. The pattern and its new length.
pub(super) fn with_euclidean(
    pattern: &[Value],
    hits: f64,
    length: f64,
    rotate: f64,
) -> (Vec<Value>, f64) {
    let size = round(length).max(1.0).min(count_f64(MAX_PATTERN_LENGTH));
    let onsets = euclidean(hits, size, rotate);
    let redrawn = pattern
        .iter()
        .enumerate()
        .map(|(index, dot)| {
            let mut dot = dot.clone();
            if let (Some(&onset), Some(fields)) = (onsets.get(index), dot.as_object_mut()) {
                fields.insert("on".to_owned(), Value::Bool(onset));
            }
            dot
        })
        .collect();
    (redrawn, size)
}

/// formatRhythm: dots as notation, reading only on, accent +, a ghost's
/// probability and the ties `~` stands for.
fn format_rhythm(dots: &[Value]) -> String {
    let mut before: Option<&Value> = None;
    let mut notation = String::with_capacity(dots.len());
    for dot in dots {
        let tied = before
            .is_some_and(|b| on(b) && b.get("articulation").and_then(Value::as_str) == Some("tie"));
        notation.push(if !on(dot) {
            '.'
        } else if tied {
            '~'
        } else if dot.get("accent").and_then(Value::as_str) == Some("+") {
            'X'
        } else if dot
            .get("probability")
            .and_then(Value::as_f64)
            .is_some_and(|p| p < 100.0)
        {
            'o'
        } else {
            'x'
        });
        before = Some(dot);
    }
    notation
}

/// ownPreset: the built-in preset a voice's dots are (recognizePattern's
/// preset), the one whose notation they match exactly first, else the
/// first whose on and off dots they share; None for As drawn.
pub(super) fn own_preset(pattern: &[Value], pattern_length: f64) -> Option<&'static str> {
    let length = index_of(pattern_length).unwrap_or(0).min(pattern.len());
    let dots = pattern.get(..length).unwrap_or(&[]);
    let notation = format_rhythm(dots);
    let shape: Vec<bool> = dots.iter().map(on).collect();
    PRESETS
        .iter()
        .find(|preset| preset.notation == notation)
        .or_else(|| {
            PRESETS
                .iter()
                .find(|preset| preset.dots.iter().map(|d| d.on).eq(shape.iter().copied()))
        })
        .map(|preset| preset.id)
}
