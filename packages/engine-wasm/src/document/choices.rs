// A setting's choices and where a modulation's values fall among them
// (#429): packages/core/src/entities/modulation.ts modulationChoices,
// keyOf, choiceIndex, rangeEnds, modulationRange and modulationValueAt.
// The schema (ModulationSchema snaps a range's ends) and enginePatch both
// read these.
//
// Invariants: choices come from tables.rs CHOICES, generated from
// modulationChoices itself, never re-typed. Values compare by keyOf, JS's
// String(value) with null as "none", so a string "true" is the choice true
// and 0.1 matches by its JS spelling, exactly as TypeScript compares them.
use super::json::{count_f64, index_of, js_number, num};
use super::tables::{C, CHOICES};
use serde_json::Value;
use std::borrow::Cow;

/// modulationChoices: the choices of a (kind, setting) target, lowest first
/// where they have an order; none for a target the schema doesn't know.
pub(super) fn choices(kind: &str, setting: &str) -> &'static [C] {
    CHOICES
        .iter()
        .find(|(k, s, _)| *k == kind && *s == setting)
        .map_or(&[], |(_, _, choices)| choices)
}

/// A choice as patch JSON holds it.
pub(super) fn choice_value(choice: &C) -> Value {
    match choice {
        C::Null => Value::Null,
        C::Bool(b) => Value::Bool(*b),
        C::Num(n) => num(*n),
        C::Str(s) => Value::String((*s).to_owned()),
    }
}

// keyOf
fn choice_key(choice: &C) -> Cow<'static, str> {
    match choice {
        C::Null => Cow::Borrowed("none"),
        C::Bool(true) => Cow::Borrowed("true"),
        C::Bool(false) => Cow::Borrowed("false"),
        C::Num(n) => Cow::Owned(js_number(*n)),
        C::Str(s) => Cow::Borrowed(s),
    }
}

// keyOf for a value read from a patch; None for one no choice can match
// (String(undefined) is "undefined", never a choice's key)
fn value_key(value: Option<&Value>) -> Option<Cow<'_, str>> {
    match value? {
        Value::Null => Some(Cow::Borrowed("none")),
        Value::Bool(true) => Some(Cow::Borrowed("true")),
        Value::Bool(false) => Some(Cow::Borrowed("false")),
        Value::Number(n) => n.as_f64().map(|n| Cow::Owned(js_number(n))),
        Value::String(s) => Some(Cow::Borrowed(s)),
        Value::Array(_) | Value::Object(_) => None,
    }
}

/// choiceIndex: where `value` is among `choices`, exactly, or for a number
/// the nearest number (the first of equally near ones); None for -1.
pub(super) fn choice_index(choices: &[C], value: Option<&Value>) -> Option<usize> {
    if let Some(key) = value_key(value) {
        if let Some(exact) = choices.iter().position(|c| choice_key(c) == key) {
            return Some(exact);
        }
    }
    let x = value?.as_number()?.as_f64()?;
    let mut nearest: Option<(usize, f64)> = None;
    for (index, choice) in choices.iter().enumerate() {
        if let C::Num(c) = choice {
            let off = (c - x).abs();
            if nearest.is_none_or(|(_, best)| off < best) {
                nearest = Some((index, off));
            }
        }
    }
    nearest.map(|(index, _)| index)
}

/// A modulation's ends as indexes into its setting's choices, low then high
/// (rangeEnds): an end the setting hasn't stands for its first or last value.
pub(super) struct Range {
    choices: &'static [C],
    low: usize,
    high: usize,
}

impl Range {
    /// None for a modulation whose target names no setting with choices.
    pub(super) fn of(modulation: &Value) -> Option<Range> {
        let target = modulation.get("target")?;
        let choices = choices(
            target.get("kind")?.as_str()?,
            target.get("setting")?.as_str()?,
        );
        let last = choices.len().checked_sub(1)?;
        let first = choice_index(choices, modulation.get("from")).unwrap_or(0);
        let end = choice_index(choices, modulation.get("to")).unwrap_or(last);
        // low then high whichever way round the ends are given (file
        // version 12: a range never runs backwards)
        Some(Range {
            choices,
            low: first.min(end),
            high: first.max(end),
        })
    }

    // modulationCount
    fn count(&self) -> usize {
        self.high - self.low + 1
    }

    fn at_place(&self, place: usize) -> Option<&'static C> {
        self.choices.get(self.low.checked_add(place)?)
    }

    /// modulationValueAt: the choice a CC value stands for, the range's
    /// values spread evenly from 0 to 127 (placeOf).
    pub(super) fn value_at(&self, cc: f64) -> Option<&'static C> {
        let count = self.count();
        let place = if count <= 1 {
            0
        } else {
            let along = cc.clamp(0.0, 127.0) / 127.0 * count_f64(count - 1);
            index_of(crate::rules::round(along))?
        };
        self.at_place(place)
    }

    /// modulationRange: the values from the one CC 0 stands for to 127's.
    pub(super) fn values(&self) -> impl Iterator<Item = &'static C> + '_ {
        (0..self.count()).filter_map(|place| self.at_place(place))
    }
}
