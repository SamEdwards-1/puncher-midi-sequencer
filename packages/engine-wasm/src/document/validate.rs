// The combinators a file is checked with (#429): packages/core/src/entities/
// validate.ts, as schema.rs builds MidiseqFileSchema and PatchSchema from
// them. See mod.rs for the contract.
//
// Invariants: a check takes the value as JS reads it (None is undefined)
// and returns a fresh value holding only what it knows, or an Invalid with
// validate.ts's exact wording (numbers in JS spelling, choices quoted as
// JSON.stringify writes them). The path to the first wrong field is built
// only as the error passes back up, innermost first, as `within` does.
use super::json::{js_number, num, to_value, J};
use super::tables::C;
use serde_json::{Map, Value};

// === ERRORS (validate.ts Invalid, within, validate) ===

pub(super) enum Seg {
    Key(&'static str),
    Index(usize),
}

/// A value that failed a check: validate.ts's Invalid, its path innermost
/// first (as `within` adds keys while the throw passes back up).
pub(super) struct Invalid {
    message: String,
    path: Vec<Seg>,
}

impl Invalid {
    /// validate's error: the path joined with ".", then the message.
    pub(super) fn text(&self) -> String {
        if self.path.is_empty() {
            return self.message.clone();
        }
        let path: Vec<String> = self
            .path
            .iter()
            .rev()
            .map(|seg| match seg {
                Seg::Key(key) => (*key).to_owned(),
                Seg::Index(index) => index.to_string(),
            })
            .collect();
        format!("{}: {}", path.join("."), self.message)
    }
}

pub(super) type Check<T = Value> = Result<T, Invalid>;

pub(super) fn fail<T>(message: impl Into<String>) -> Check<T> {
    Err(Invalid {
        message: message.into(),
        path: Vec::new(),
    })
}

pub(super) trait Within {
    fn within(self, seg: Seg) -> Self;
}

impl<T> Within for Check<T> {
    fn within(self, seg: Seg) -> Self {
        self.map_err(|mut e| {
            e.path.push(seg);
            e
        })
    }
}

// === COMBINATORS (validate.ts) ===

// describe
pub(super) fn describe(value: Option<&J>) -> &'static str {
    match value {
        None => "undefined",
        Some(J::Null) => "null",
        Some(J::Arr(_)) => "an array",
        Some(J::Bool(_)) => "boolean",
        Some(J::Num(_)) => "number",
        Some(J::Str(_)) => "string",
        Some(J::Obj(_)) => "object",
    }
}

pub(super) fn boolean(value: Option<&J>) -> Check {
    match value {
        Some(J::Bool(b)) => Ok(Value::Bool(*b)),
        _ => fail(format!("Expected a boolean, got {}", describe(value))),
    }
}

pub(super) fn string(value: Option<&J>) -> Check<String> {
    match value {
        Some(J::Str(s)) => Ok(s.clone()),
        _ => fail(format!("Expected a string, got {}", describe(value))),
    }
}

pub(super) fn number(value: Option<&J>, min: f64, max: f64) -> Check<f64> {
    let n = match value {
        Some(J::Num(n)) if n.is_finite() => *n,
        _ => return fail(format!("Expected a number, got {}", describe(value))),
    };
    if n < min {
        return fail(format!("Too small: expected at least {}", js_number(min)));
    }
    if n > max {
        return fail(format!("Too big: expected at most {}", js_number(max)));
    }
    Ok(n)
}

pub(super) fn integer(value: Option<&J>, min: f64, max: f64) -> Check<f64> {
    let n = number(value, min, max)?;
    if n.fract() == 0.0 {
        Ok(n)
    } else {
        fail("Expected a whole number")
    }
}

pub(super) fn whole(value: Option<&J>, min: f64, max: f64) -> Check {
    integer(value, min, max).map(num)
}

pub(super) fn midi(value: Option<&J>) -> Check {
    whole(value, 0.0, 127.0)
}

// JSON.stringify of a choice; the strings here are plain identifiers, so
// quoting needs no escapes
fn stringified(choice: &C) -> String {
    match choice {
        C::Null => "null".to_owned(),
        C::Bool(b) => b.to_string(),
        C::Num(n) => js_number(*n),
        C::Str(s) => format!("\"{s}\""),
    }
}

/// oneOf: exactly one of `allowed` (a Set's SameValueZero: same type and
/// value), the value as given.
pub(super) fn one_of(value: Option<&J>, allowed: &[C]) -> Check {
    let found = allowed.iter().any(|choice| match (choice, value) {
        (C::Str(a), Some(J::Str(b))) => a == b,
        (C::Num(a), Some(J::Num(b))) => a == b,
        (C::Bool(a), Some(J::Bool(b))) => a == b,
        (C::Null, Some(J::Null)) => true,
        _ => false,
    });
    if found {
        return Ok(value.map_or(Value::Null, to_value));
    }
    let listed: Vec<String> = allowed.iter().map(stringified).collect();
    fail(format!("Expected one of {}", listed.join(", ")))
}

pub(super) fn object(value: Option<&J>) -> Check<&J> {
    match value {
        Some(o @ J::Obj(_)) => Ok(o),
        _ => fail(format!("Expected an object, got {}", describe(value))),
    }
}

// one field of `object`: checked, and kept unless it comes out undefined
pub(super) fn put(
    out: &mut Map<String, Value>,
    o: &J,
    key: &'static str,
    check: impl FnOnce(Option<&J>) -> Check,
) -> Check<()> {
    let value = check(o.get(key)).within(Seg::Key(key))?;
    out.insert(key.to_owned(), value);
    Ok(())
}

// an `optional` field: undefined stays undefined, and is left out
pub(super) fn put_optional(
    out: &mut Map<String, Value>,
    o: &J,
    key: &'static str,
    check: impl FnOnce(Option<&J>) -> Check,
) -> Check<()> {
    if o.get(key).is_some() {
        put(out, o, key, check)?;
    }
    Ok(())
}

// `nullable`
pub(super) fn nullable(value: Option<&J>, check: impl FnOnce(Option<&J>) -> Check) -> Check {
    match value {
        Some(J::Null) => Ok(Value::Null),
        _ => check(value),
    }
}

// array's count: `max` None is Infinity
pub(super) struct Count {
    pub(super) min: usize,
    pub(super) max: Option<usize>,
}

pub(super) const fn exactly(n: usize) -> Count {
    Count {
        min: n,
        max: Some(n),
    }
}

pub(super) const ANY: Count = Count { min: 0, max: None };

pub(super) fn array<T>(
    value: Option<&J>,
    count: &Count,
    mut item: impl FnMut(Option<&J>) -> Check<T>,
) -> Check<Vec<T>> {
    let Some(J::Arr(items)) = value else {
        return fail(format!("Expected an array, got {}", describe(value)));
    };
    let len = items.len();
    let over = count.max.filter(|&max| len > max);
    if len < count.min || over.is_some() {
        return fail(if Some(count.min) == count.max {
            format!("Expected {} items, got {len}", count.min)
        } else if len < count.min {
            format!("Too small: expected at least {} items", count.min)
        } else {
            format!("Too big: expected at most {} items", over.unwrap_or(len))
        });
    }
    items
        .iter()
        .enumerate()
        .map(|(index, each)| item(Some(each)).within(Seg::Index(index)))
        .collect()
}
