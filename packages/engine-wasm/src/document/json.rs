// Untrusted file text read as JSON.parse reads it (#429), for parse_file's
// checks; see mod.rs. Ports nothing by name: it is the JS value model that
// file.ts, renames.ts and validate.ts assume.
//
// Why not serde_json::Value (guard): its Map sorts keys (no preserve_order
// feature, and adding one changes Cargo.lock), but renames.ts rebuilds
// objects with Object.fromEntries, where key order decides which of an old
// and a new name wins. `J` keeps insertion order, and a duplicate key keeps
// its first place with its last value, as JSON.parse does. Numbers are f64,
// as JS's are. Objects are indexed while read, so a huge object can't make
// reading quadratic.
use serde::de::{Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};
use serde_json::Value;
use std::collections::HashMap;
use std::fmt;

/// A parsed JS value; a missing field is `None` where one is read.
#[derive(Clone, Debug, PartialEq)]
pub(super) enum J {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<J>),
    Obj(Vec<(String, J)>),
}

impl J {
    /// `value[key]` for an object; None (undefined) for anything else.
    pub(super) fn get(&self, key: &str) -> Option<&J> {
        match self {
            J::Obj(entries) => entries.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }
    pub(super) fn get_mut(&mut self, key: &str) -> Option<&mut J> {
        match self {
            J::Obj(entries) => entries.iter_mut().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }
    /// `value[key] = v`: in place where the key is, else last.
    pub(super) fn set(&mut self, key: &str, value: J) {
        if let J::Obj(entries) = self {
            match entries.iter_mut().find(|(k, _)| k == key) {
                Some(slot) => slot.1 = value,
                None => entries.push((key.to_owned(), value)),
            }
        }
    }
    pub(super) fn as_str(&self) -> Option<&str> {
        match self {
            J::Str(s) => Some(s),
            _ => None,
        }
    }
    pub(super) fn is_object(&self) -> bool {
        matches!(self, J::Obj(_))
    }
}

/// Builds an object as Object.fromEntries and JSON.parse do: a repeated key
/// keeps its first place and takes the later value.
#[derive(Default)]
pub(super) struct Entries {
    entries: Vec<(String, J)>,
    at: HashMap<String, usize>,
}

impl Entries {
    pub(super) fn put(&mut self, key: String, value: J) {
        if let Some(slot) = self.at.get(&key).and_then(|&i| self.entries.get_mut(i)) {
            slot.1 = value;
            return;
        }
        self.at.insert(key.clone(), self.entries.len());
        self.entries.push((key, value));
    }
    pub(super) fn into_object(self) -> J {
        J::Obj(self.entries)
    }
}

impl<'de> Deserialize<'de> for J {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(JVisitor)
    }
}

struct JVisitor;

impl<'de> Visitor<'de> for JVisitor {
    type Value = J;
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("JSON")
    }
    fn visit_unit<E>(self) -> Result<J, E> {
        Ok(J::Null)
    }
    fn visit_bool<E>(self, v: bool) -> Result<J, E> {
        Ok(J::Bool(v))
    }
    #[allow(
        clippy::cast_precision_loss,
        reason = "JS numbers are f64: JSON.parse rounds a long integer to the nearest one too"
    )]
    fn visit_i64<E>(self, v: i64) -> Result<J, E> {
        Ok(J::Num(v as f64))
    }
    #[allow(
        clippy::cast_precision_loss,
        reason = "JS numbers are f64: JSON.parse rounds a long integer to the nearest one too"
    )]
    fn visit_u64<E>(self, v: u64) -> Result<J, E> {
        Ok(J::Num(v as f64))
    }
    fn visit_f64<E>(self, v: f64) -> Result<J, E> {
        Ok(J::Num(v))
    }
    fn visit_str<E>(self, v: &str) -> Result<J, E> {
        Ok(J::Str(v.to_owned()))
    }
    fn visit_string<E>(self, v: String) -> Result<J, E> {
        Ok(J::Str(v))
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<J, A::Error> {
        let mut items = Vec::new();
        while let Some(item) = seq.next_element()? {
            items.push(item);
        }
        Ok(J::Arr(items))
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<J, A::Error> {
        let mut entries = Entries::default();
        while let Some(key) = map.next_key::<String>()? {
            let value = map.next_value()?;
            entries.put(key, value);
        }
        Ok(entries.into_object())
    }
}

/// The JSON a checked value is written as.
pub(super) fn to_value(value: &J) -> Value {
    match value {
        J::Null => Value::Null,
        J::Bool(b) => Value::Bool(*b),
        J::Num(n) => num(*n),
        J::Str(s) => Value::String(s.clone()),
        J::Arr(items) => Value::Array(items.iter().map(to_value).collect()),
        J::Obj(entries) => Value::Object(
            entries
                .iter()
                .map(|(k, v)| (k.clone(), to_value(v)))
                .collect(),
        ),
    }
}

/// A JS number as JSON holds it: whole numbers JS prints without a point
/// as integers (so the patch's JSON reads as the browser's), the rest as
/// f64. NaN and infinities are null, as JSON.stringify writes them.
pub(super) fn num(x: f64) -> Value {
    // 2^53: past it not every whole number is an f64, and JS prints 1e21 on
    const SAFE: f64 = 9_007_199_254_740_992.0;
    if x.fract() == 0.0 && x.abs() < SAFE {
        #[allow(
            clippy::cast_possible_truncation,
            reason = "whole and below 2^53 in magnitude, so exact as i64"
        )]
        return Value::from(x as i64);
    }
    serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number)
}

/// String(x) for a JS number.
pub(super) fn js_number(x: f64) -> String {
    ryu_js::Buffer::new().format(x).to_owned()
}

/// A whole, non-negative f64 below 2^32 as an index; None for any other.
pub(super) fn index_of(x: f64) -> Option<usize> {
    if x.fract() == 0.0 && (0.0..4_294_967_296.0).contains(&x) {
        #[allow(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "whole, non-negative and below 2^32, so exact in usize (32-bit on wasm)"
        )]
        return Some(x as usize);
    }
    None
}

/// A count as f64; counts here are a pattern's dots or a setting's choices.
pub(super) fn count_f64(n: usize) -> f64 {
    u32::try_from(n).map_or(f64::INFINITY, f64::from)
}
