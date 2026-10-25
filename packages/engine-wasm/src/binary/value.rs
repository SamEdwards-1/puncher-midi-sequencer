// The cold-value tree (`Value`) and its serde bridge: `to_value` /
// `from_value` move between a validated tree and the typed model, and the
// Serializer here writes the tree back for the test oracle. Strings are
// UTF-16 code units (`Vec<u16>`), never `String`, because the wire keeps
// lone surrogates; object keys are the same units, sorted by `BTreeMap`.
// `Points` is an in-memory shape only (newpoints.rs), never a wire tag.
use super::{code, err, Error, Result};
use serde::{
    de::{self, IntoDeserializer, Visitor},
    ser::{self, SerializeMap, SerializeSeq, SerializeStruct},
    Serialize,
};
use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    Null,
    Undefined,
    Bool(bool),
    Number(f64),
    String(Vec<u16>),
    Array(Vec<Value>),
    // Internal Session-only representation of canonical numeric point leaves.
    Points(Vec<[f64; 2]>),
    Object(BTreeMap<Vec<u16>, Value>),
    Bytes(Vec<u8>),
}
impl Value {
    pub fn get(&self, key: &str) -> Result<&Value> {
        self.optional(key)
            .ok_or_else(|| err(code::MALFORMED, format!("Missing {key}")))
    }
    pub fn optional(&self, key: &str) -> Option<&Value> {
        if let Self::Object(map) = self {
            map.get(&key.encode_utf16().collect::<Vec<_>>())
        } else {
            None
        }
    }
    pub fn get_mut(&mut self, key: &str) -> Result<&mut Value> {
        if let Self::Object(map) = self {
            map.get_mut(&key.encode_utf16().collect::<Vec<_>>())
                .ok_or_else(|| err(code::MALFORMED, format!("Missing {key}")))
        } else {
            Err(err(code::MALFORMED, "Expected object"))
        }
    }
    pub fn take(&mut self, key: &str) -> Result<Value> {
        if let Self::Object(map) = self {
            map.remove(&key.encode_utf16().collect::<Vec<_>>())
                .ok_or_else(|| err(code::MALFORMED, format!("Missing {key}")))
        } else {
            Err(err(code::MALFORMED, "Expected object"))
        }
    }
    pub fn number(&self) -> Result<f64> {
        if let Self::Number(n) = self {
            Ok(*n)
        } else {
            Err(err(code::MALFORMED, "Expected number"))
        }
    }
    pub fn string(&self) -> Result<String> {
        if let Self::String(s) = self {
            String::from_utf16(s).map_err(|_| err(code::MALFORMED, "Invalid enum UTF16"))
        } else {
            Err(err(code::MALFORMED, "Expected string"))
        }
    }
    pub fn array(&self) -> Result<&[Value]> {
        if let Self::Array(a) = self {
            Ok(a)
        } else {
            Err(err(code::MALFORMED, "Expected array"))
        }
    }
    #[cfg(test)]
    pub fn object(fields: impl IntoIterator<Item = (&'static str, Value)>) -> Self {
        Self::Object(
            fields
                .into_iter()
                .map(|(k, v)| (k.encode_utf16().collect(), v))
                .collect(),
        )
    }
}
pub fn from_value<T: serde::de::DeserializeOwned>(value: Value) -> Result<T> {
    T::deserialize(value)
}
// The tree writer serves json_debug and tests only; a production build
// (`--no-default-features`, the native crate) compiles it but never calls it.
#[cfg_attr(
    not(any(feature = "json-debug", test)),
    allow(dead_code, reason = "json_debug and test oracle only")
)]
pub fn to_value<T: Serialize + ?Sized>(value: &T) -> Result<Value> {
    value.serialize(Serializer)
}
impl<'de> IntoDeserializer<'de, Error> for Value {
    type Deserializer = Self;
    fn into_deserializer(self) -> Self {
        self
    }
}
impl<'de> de::Deserializer<'de> for Value {
    type Error = Error;
    fn deserialize_any<V: Visitor<'de>>(self, visitor: V) -> Result<V::Value> {
        match self {
            Self::Null | Self::Undefined => visitor.visit_unit(),
            Self::Bool(b) => visitor.visit_bool(b),
            Self::Number(n) => visitor.visit_f64(n),
            Self::String(s) => visitor.visit_string(
                String::from_utf16(&s).map_err(|_| err(code::MALFORMED, "Invalid typed UTF16"))?,
            ),
            Self::Points(points) => visitor.visit_seq(de::value::SeqDeserializer::<_, Error>::new(
                points.into_iter().map(PointValue),
            )),
            Self::Array(a) => {
                visitor.visit_seq(de::value::SeqDeserializer::<_, Error>::new(a.into_iter()))
            }
            Self::Object(o) => visitor.visit_map(de::value::MapDeserializer::<_, Error>::new(
                o.into_iter()
                    .map(|(k, v)| (String::from_utf16_lossy(&k), v)),
            )),
            Self::Bytes(b) => visitor.visit_byte_buf(b),
        }
    }
    fn deserialize_option<V: Visitor<'de>>(self, v: V) -> Result<V::Value> {
        if matches!(self, Self::Null | Self::Undefined) {
            v.visit_none()
        } else {
            v.visit_some(self)
        }
    }
    fn deserialize_newtype_struct<V: Visitor<'de>>(
        self,
        _: &'static str,
        v: V,
    ) -> Result<V::Value> {
        v.visit_newtype_struct(self)
    }
    fn deserialize_ignored_any<V: Visitor<'de>>(self, v: V) -> Result<V::Value> {
        v.visit_unit()
    }
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "checked integral and within 0..=2^53-1 first"
    )]
    fn deserialize_u64<V: Visitor<'de>>(self, v: V) -> Result<V::Value> {
        let n = self.number()?;
        if n.is_finite() && n >= 0. && n.fract() == 0. && n <= 9007199254740991. {
            v.visit_u64(n as u64)
        } else {
            Err(err(code::MALFORMED, "Invalid integer"))
        }
    }
    #[allow(
        clippy::cast_possible_truncation,
        reason = "checked integral and within +-(2^53-1) first"
    )]
    fn deserialize_i64<V: Visitor<'de>>(self, v: V) -> Result<V::Value> {
        let n = self.number()?;
        if n.is_finite() && n.fract() == 0. && n.abs() <= 9007199254740991. {
            v.visit_i64(n as i64)
        } else {
            Err(err(code::MALFORMED, "Invalid integer"))
        }
    }
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "checked integral and within 0..=u32::MAX first"
    )]
    fn deserialize_u32<V: Visitor<'de>>(self, v: V) -> Result<V::Value> {
        let n = self.number()?;
        if n.is_finite() && n >= 0. && n.fract() == 0. && n <= u32::MAX as f64 {
            v.visit_u32(n as u32)
        } else {
            Err(err(code::MALFORMED, "Invalid u32"))
        }
    }
    #[allow(
        clippy::cast_possible_truncation,
        reason = "checked integral and within i32::MIN..=i32::MAX first"
    )]
    fn deserialize_i32<V: Visitor<'de>>(self, v: V) -> Result<V::Value> {
        let n = self.number()?;
        if n.is_finite() && n.fract() == 0. && n >= i32::MIN as f64 && n <= i32::MAX as f64 {
            v.visit_i32(n as i32)
        } else {
            Err(err(code::MALFORMED, "Invalid i32"))
        }
    }
    fn is_human_readable(&self) -> bool {
        false
    }
    serde::forward_to_deserialize_any! {bool i8 i16 i128 u8 u16 u128 f32 f64 char str string bytes byte_buf unit unit_struct seq tuple tuple_struct map struct enum identifier}
}
// The tree writer serves json_debug and tests only; a production build
// (`--no-default-features`, the native crate) compiles it but never calls it.
#[cfg_attr(
    not(any(feature = "json-debug", test)),
    allow(dead_code, reason = "json_debug and test oracle only")
)]
pub struct Serializer;
#[cfg_attr(
    not(any(feature = "json-debug", test)),
    allow(dead_code, reason = "json_debug and test oracle only")
)]
pub struct Sequence(Vec<Value>);
#[cfg_attr(
    not(any(feature = "json-debug", test)),
    allow(dead_code, reason = "json_debug and test oracle only")
)]
pub struct Object {
    fields: BTreeMap<Vec<u16>, Value>,
    key: Option<Vec<u16>>,
}
impl ser::Serializer for Serializer {
    type Ok = Value;
    type Error = Error;
    type SerializeSeq = Sequence;
    type SerializeTuple = Sequence;
    type SerializeTupleStruct = Sequence;
    type SerializeTupleVariant = ser::Impossible<Value, Error>;
    type SerializeMap = Object;
    type SerializeStruct = Object;
    type SerializeStructVariant = ser::Impossible<Value, Error>;
    fn serialize_bool(self, v: bool) -> Result<Value> {
        Ok(Value::Bool(v))
    }
    fn serialize_f64(self, v: f64) -> Result<Value> {
        Ok(Value::Number(v))
    }
    fn serialize_f32(self, v: f32) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_i8(self, v: i8) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_i16(self, v: i16) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_i32(self, v: i32) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    // A Value::Number is a JS number: an integer past 2^53 rounds as it would there.
    #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
    fn serialize_i64(self, v: i64) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_u8(self, v: u8) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_u16(self, v: u16) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_u32(self, v: u32) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
    fn serialize_u64(self, v: u64) -> Result<Value> {
        self.serialize_f64(v as f64)
    }
    fn serialize_str(self, v: &str) -> Result<Value> {
        Ok(Value::String(v.encode_utf16().collect()))
    }
    fn serialize_char(self, v: char) -> Result<Value> {
        self.serialize_str(&v.to_string())
    }
    fn serialize_bytes(self, v: &[u8]) -> Result<Value> {
        Ok(Value::Bytes(v.to_vec()))
    }
    fn serialize_none(self) -> Result<Value> {
        Ok(Value::Null)
    }
    fn serialize_some<T: Serialize + ?Sized>(self, v: &T) -> Result<Value> {
        v.serialize(self)
    }
    fn serialize_unit(self) -> Result<Value> {
        Ok(Value::Null)
    }
    fn serialize_unit_struct(self, _: &'static str) -> Result<Value> {
        self.serialize_unit()
    }
    fn serialize_unit_variant(self, _: &'static str, _: u32, v: &'static str) -> Result<Value> {
        self.serialize_str(v)
    }
    fn serialize_newtype_struct<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        v: &T,
    ) -> Result<Value> {
        v.serialize(self)
    }
    fn serialize_newtype_variant<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: &T,
    ) -> Result<Value> {
        Err(err(code::MALFORMED, "Unsupported enum"))
    }
    fn serialize_seq(self, len: Option<usize>) -> Result<Sequence> {
        Ok(Sequence(Vec::with_capacity(len.unwrap_or(0).min(1024))))
    }
    fn serialize_tuple(self, len: usize) -> Result<Sequence> {
        self.serialize_seq(Some(len))
    }
    fn serialize_tuple_struct(self, _: &'static str, len: usize) -> Result<Sequence> {
        self.serialize_seq(Some(len))
    }
    fn serialize_tuple_variant(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: usize,
    ) -> Result<Self::SerializeTupleVariant> {
        Err(err(code::MALFORMED, "Unsupported enum"))
    }
    fn serialize_map(self, _: Option<usize>) -> Result<Object> {
        Ok(Object {
            fields: BTreeMap::new(),
            key: None,
        })
    }
    fn serialize_struct(self, _: &'static str, len: usize) -> Result<Object> {
        self.serialize_map(Some(len))
    }
    fn serialize_struct_variant(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: usize,
    ) -> Result<Self::SerializeStructVariant> {
        Err(err(code::MALFORMED, "Unsupported enum"))
    }
    fn is_human_readable(&self) -> bool {
        false
    }
}
impl SerializeSeq for Sequence {
    type Ok = Value;
    type Error = Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        self.0.push(to_value(v)?);
        Ok(())
    }
    fn end(self) -> Result<Value> {
        Ok(Value::Array(self.0))
    }
}
impl ser::SerializeTuple for Sequence {
    type Ok = Value;
    type Error = Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        SerializeSeq::serialize_element(self, v)
    }
    fn end(self) -> Result<Value> {
        SerializeSeq::end(self)
    }
}
impl ser::SerializeTupleStruct for Sequence {
    type Ok = Value;
    type Error = Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        SerializeSeq::serialize_element(self, v)
    }
    fn end(self) -> Result<Value> {
        SerializeSeq::end(self)
    }
}
impl SerializeMap for Object {
    type Ok = Value;
    type Error = Error;
    fn serialize_key<T: Serialize + ?Sized>(&mut self, key: &T) -> Result<()> {
        match to_value(key)? {
            Value::String(s) => {
                self.key = Some(s);
                Ok(())
            }
            _ => Err(err(code::MALFORMED, "Nonstring map key")),
        }
    }
    fn serialize_value<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        let key = self
            .key
            .take()
            .ok_or_else(|| err(code::MALFORMED, "Missing map key"))?;
        self.fields.insert(key, to_value(v)?);
        Ok(())
    }
    fn end(self) -> Result<Value> {
        Ok(Value::Object(self.fields))
    }
}
impl SerializeStruct for Object {
    type Ok = Value;
    type Error = Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, key: &'static str, v: &T) -> Result<()> {
        self.fields
            .insert(key.encode_utf16().collect(), to_value(v)?);
        Ok(())
    }
    fn end(self) -> Result<Value> {
        Ok(Value::Object(self.fields))
    }
}

// A stack-owned two-field map into the unchanged model::Point serde contract.
struct PointValue([f64; 2]);
impl<'de> IntoDeserializer<'de, Error> for PointValue {
    type Deserializer = Self;
    fn into_deserializer(self) -> Self {
        self
    }
}
impl<'de> de::Deserializer<'de> for PointValue {
    type Error = Error;
    fn deserialize_any<V: Visitor<'de>>(self, visitor: V) -> Result<V::Value> {
        visitor.visit_map(de::value::MapDeserializer::<_, Error>::new(
            [("time", self.0[0]), ("value", self.0[1])].into_iter(),
        ))
    }
    fn is_human_readable(&self) -> bool {
        false
    }
    serde::forward_to_deserialize_any! {bool i8 i16 i32 i64 i128 u8 u16 u32 u64 u128 f32 f64 char str string bytes byte_buf option unit unit_struct newtype_struct seq tuple tuple_struct map struct enum identifier ignored_any}
}
