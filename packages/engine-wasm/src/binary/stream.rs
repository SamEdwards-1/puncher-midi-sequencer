// Streaming value serializer: writes a serde model straight into the bounded
// Writer in the cold-value wire format (the one `read_value` parses), so a
// snapshot record never builds a `Value` tree first.
//
// Wire format (value.rs / mod.rs::write_value are the reference encoders):
//   0 null, 1 false, 2 true, 3 f64, 4 string (u32 code units, UTF-16 LE),
//   5 array (u32 count), 6 object (u32 count, per entry u16 key id into
//   keys::KEYS (1-based) or 0 followed by an inline string, then the value).
//
// Invariant: object keys ascend strictly by UTF-16 code units, because the
// decoder rejects any other order ("Invalid map key order"). A struct's
// fields are emitted in declaration order, so every model struct this
// serializes declares its fields in that order (model.rs: Snapshot and what
// it contains); `Fields::key` enforces it and fails the snapshot test on
// the first misordered struct. Maps come from BTreeMap, already sorted.
use super::{code, err, keys, value_tag, Budget, Result, Writer, MAX_ITEMS};
use serde::{
    ser::{self, Impossible, SerializeMap, SerializeSeq, SerializeStruct},
    Serialize,
};

/// Serializes snapshots into an open record of `w`, charging the message's
/// shared value budget as `write_value` would: one unit per node. The budget
/// is the caller's (session::Output's, which already counts every record it
/// opened), so MAX_ITEMS caps records and nodes over the whole result, as
/// the whole-packet encoder's `Budget(records.len())` did, not per snapshot.
pub struct Snapshots<'a> {
    w: &'a mut Writer,
    budget: &'a mut Budget,
}
impl<'a> Snapshots<'a> {
    pub fn new(w: &'a mut Writer, budget: &'a mut Budget) -> Self {
        Self { w, budget }
    }
    /// Writes `{ key: value }` as a one-entry object.
    pub fn record<T: Serialize>(self, key: &'static str, value: &T) -> Result<()> {
        self.budget.take(1)?;
        self.w.u8(value_tag::OBJECT)?;
        self.w.u32(1)?;
        write_key(self.w, key)?;
        value.serialize(Node {
            w: self.w,
            budget: self.budget,
            depth: 1,
        })
    }
}
fn utf16_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}
fn write_key(w: &mut Writer, key: &str) -> Result<()> {
    if ["__proto__", "constructor", "prototype"].contains(&key) {
        return Err(err(code::MALFORMED, "Forbidden key"));
    }
    let id = keys::KEYS
        .iter()
        .position(|k| *k == key)
        .map(|i| i + 1)
        .unwrap_or(0);
    #[allow(
        clippy::cast_possible_truncation,
        reason = "id <= keys::KEYS.len() + 1, a compile-time table of ~120 names"
    )]
    w.u16(id as u16)?;
    if id == 0 {
        write_str(w, key)?;
    }
    Ok(())
}
fn write_str(w: &mut Writer, s: &str) -> Result<()> {
    let units = s.encode_utf16().count();
    if units > 524288 {
        return Err(err(code::LIMIT, "String limit"));
    }
    #[allow(
        clippy::cast_possible_truncation,
        reason = "units <= 524288, checked above"
    )]
    w.u32(units as u32)?;
    for unit in s.encode_utf16() {
        w.u16(unit)?;
    }
    Ok(())
}
struct Node<'a> {
    w: &'a mut Writer,
    budget: &'a mut Budget,
    depth: usize,
}
impl Node<'_> {
    fn charge(&mut self) -> Result<()> {
        if self.depth > 64 {
            return Err(err(code::LIMIT, "Nesting limit"));
        }
        self.budget.take(1)
    }
    fn number(mut self, n: f64) -> Result<()> {
        self.charge()?;
        self.w.u8(value_tag::NUMBER)?;
        self.w.f64(n)
    }
}
/// Items of a sequence or entries of an object, counted against the length
/// the header already announced.
struct Items<'a> {
    w: &'a mut Writer,
    budget: &'a mut Budget,
    depth: usize,
    expected: usize,
    written: usize,
    previous: Option<String>,
}
impl Items<'_> {
    fn child(&mut self) -> Node<'_> {
        self.written += 1;
        Node {
            w: self.w,
            budget: self.budget,
            depth: self.depth + 1,
        }
    }
    fn close(self) -> Result<()> {
        if self.written == self.expected {
            Ok(())
        } else {
            Err(err(code::MALFORMED, "Sequence length"))
        }
    }
    fn key(&mut self, key: &str) -> Result<()> {
        if self
            .previous
            .as_deref()
            .is_some_and(|p| utf16_cmp(p, key).is_ge())
        {
            return Err(err(code::MALFORMED, "Nonascending key"));
        }
        // Only maps (arbitrary keys) remember the previous key by value;
        // see `Fields` for the allocation-free struct check.
        self.previous = Some(key.to_owned());
        write_key(self.w, key)
    }
}
/// Struct fields: keys are 'static, so the ascending check borrows them.
struct Fields<'a> {
    items: Items<'a>,
    previous: Option<&'static str>,
}
fn open(mut node: Node<'_>, tag: u8, len: Option<usize>) -> Result<Items<'_>> {
    let Some(len) = len else {
        return Err(err(code::MALFORMED, "Unsized sequence"));
    };
    if len > MAX_ITEMS {
        return Err(err(code::LIMIT, "Value count limit"));
    }
    node.charge()?;
    node.w.u8(tag)?;
    #[allow(
        clippy::cast_possible_truncation,
        reason = "len <= MAX_ITEMS (1 << 20), checked above"
    )]
    node.w.u32(len as u32)?;
    Ok(Items {
        w: node.w,
        budget: node.budget,
        depth: node.depth,
        expected: len,
        written: 0,
        previous: None,
    })
}
impl<'a> ser::Serializer for Node<'a> {
    type Ok = ();
    type Error = super::Error;
    type SerializeSeq = Items<'a>;
    type SerializeTuple = Items<'a>;
    type SerializeTupleStruct = Items<'a>;
    type SerializeTupleVariant = Impossible<(), super::Error>;
    type SerializeMap = Items<'a>;
    type SerializeStruct = Fields<'a>;
    type SerializeStructVariant = Impossible<(), super::Error>;
    fn serialize_bool(mut self, v: bool) -> Result<()> {
        self.charge()?;
        self.w
            .u8(if v { value_tag::TRUE } else { value_tag::FALSE })
    }
    fn serialize_f64(self, v: f64) -> Result<()> {
        self.number(v)
    }
    fn serialize_f32(self, v: f32) -> Result<()> {
        self.number(v.into())
    }
    fn serialize_i8(self, v: i8) -> Result<()> {
        self.number(v.into())
    }
    fn serialize_i16(self, v: i16) -> Result<()> {
        self.number(v.into())
    }
    fn serialize_i32(self, v: i32) -> Result<()> {
        self.number(v.into())
    }
    // A wire number is a JS number: an integer past 2^53 rounds as it would there.
    #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
    fn serialize_i64(self, v: i64) -> Result<()> {
        self.number(v as f64)
    }
    fn serialize_u8(self, v: u8) -> Result<()> {
        self.number(v.into())
    }
    fn serialize_u16(self, v: u16) -> Result<()> {
        self.number(v.into())
    }
    fn serialize_u32(self, v: u32) -> Result<()> {
        self.number(v.into())
    }
    #[allow(clippy::cast_precision_loss, reason = "JS number semantics")]
    fn serialize_u64(self, v: u64) -> Result<()> {
        self.number(v as f64)
    }
    fn serialize_str(mut self, v: &str) -> Result<()> {
        self.charge()?;
        self.w.u8(value_tag::STRING)?;
        write_str(self.w, v)
    }
    fn serialize_char(self, v: char) -> Result<()> {
        self.serialize_str(v.encode_utf8(&mut [0; 4]))
    }
    fn serialize_bytes(mut self, v: &[u8]) -> Result<()> {
        self.charge()?;
        if v.len() > MAX_ITEMS {
            return Err(err(code::LIMIT, "Value count limit"));
        }
        self.w.u8(value_tag::BYTES)?;
        #[allow(
            clippy::cast_possible_truncation,
            reason = "len <= MAX_ITEMS (1 << 20), checked above"
        )]
        self.w.u32(v.len() as u32)?;
        self.w.raw(v)
    }
    fn serialize_none(mut self) -> Result<()> {
        self.charge()?;
        self.w.u8(value_tag::NULL)
    }
    fn serialize_some<T: Serialize + ?Sized>(self, v: &T) -> Result<()> {
        v.serialize(self)
    }
    fn serialize_unit(self) -> Result<()> {
        self.serialize_none()
    }
    fn serialize_unit_struct(self, _: &'static str) -> Result<()> {
        self.serialize_none()
    }
    fn serialize_unit_variant(self, _: &'static str, _: u32, v: &'static str) -> Result<()> {
        self.serialize_str(v)
    }
    fn serialize_newtype_struct<T: Serialize + ?Sized>(self, _: &'static str, v: &T) -> Result<()> {
        v.serialize(self)
    }
    fn serialize_newtype_variant<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: &T,
    ) -> Result<()> {
        Err(err(code::MALFORMED, "Unsupported enum"))
    }
    fn serialize_seq(self, len: Option<usize>) -> Result<Items<'a>> {
        open(self, 5, len)
    }
    fn serialize_tuple(self, len: usize) -> Result<Items<'a>> {
        open(self, 5, Some(len))
    }
    fn serialize_tuple_struct(self, _: &'static str, len: usize) -> Result<Items<'a>> {
        open(self, 5, Some(len))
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
    fn serialize_map(self, len: Option<usize>) -> Result<Items<'a>> {
        open(self, 6, len)
    }
    fn serialize_struct(self, _: &'static str, len: usize) -> Result<Fields<'a>> {
        Ok(Fields {
            items: open(self, 6, Some(len))?,
            previous: None,
        })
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
impl SerializeSeq for Items<'_> {
    type Ok = ();
    type Error = super::Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        v.serialize(self.child())
    }
    fn end(self) -> Result<()> {
        self.close()
    }
}
impl ser::SerializeTuple for Items<'_> {
    type Ok = ();
    type Error = super::Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        v.serialize(self.child())
    }
    fn end(self) -> Result<()> {
        self.close()
    }
}
impl ser::SerializeTupleStruct for Items<'_> {
    type Ok = ();
    type Error = super::Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        v.serialize(self.child())
    }
    fn end(self) -> Result<()> {
        self.close()
    }
}
/// Accepts only string keys, handing the text to `Items::key`.
struct Key<'a, 'b>(&'a mut Items<'b>);
impl ser::Serializer for Key<'_, '_> {
    type Ok = ();
    type Error = super::Error;
    type SerializeSeq = Impossible<(), super::Error>;
    type SerializeTuple = Impossible<(), super::Error>;
    type SerializeTupleStruct = Impossible<(), super::Error>;
    type SerializeTupleVariant = Impossible<(), super::Error>;
    type SerializeMap = Impossible<(), super::Error>;
    type SerializeStruct = Impossible<(), super::Error>;
    type SerializeStructVariant = Impossible<(), super::Error>;
    fn serialize_str(self, v: &str) -> Result<()> {
        self.0.key(v)
    }
    fn serialize_char(self, v: char) -> Result<()> {
        self.0.key(v.encode_utf8(&mut [0; 4]))
    }
    fn serialize_unit_variant(self, _: &'static str, _: u32, v: &'static str) -> Result<()> {
        self.0.key(v)
    }
    fn serialize_newtype_struct<T: Serialize + ?Sized>(self, _: &'static str, v: &T) -> Result<()> {
        v.serialize(self)
    }
    fn serialize_some<T: Serialize + ?Sized>(self, v: &T) -> Result<()> {
        v.serialize(self)
    }
    fn serialize_bool(self, _: bool) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_i8(self, _: i8) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_i16(self, _: i16) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_i32(self, _: i32) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_i64(self, _: i64) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_u8(self, _: u8) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_u16(self, _: u16) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_u32(self, _: u32) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_u64(self, _: u64) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_f32(self, _: f32) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_f64(self, _: f64) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_bytes(self, _: &[u8]) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_none(self) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_unit(self) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_unit_struct(self, _: &'static str) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_newtype_variant<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: &T,
    ) -> Result<()> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_seq(self, _: Option<usize>) -> Result<Self::SerializeSeq> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_tuple(self, _: usize) -> Result<Self::SerializeTuple> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_tuple_struct(
        self,
        _: &'static str,
        _: usize,
    ) -> Result<Self::SerializeTupleStruct> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_tuple_variant(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: usize,
    ) -> Result<Self::SerializeTupleVariant> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_map(self, _: Option<usize>) -> Result<Self::SerializeMap> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_struct(self, _: &'static str, _: usize) -> Result<Self::SerializeStruct> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn serialize_struct_variant(
        self,
        _: &'static str,
        _: u32,
        _: &'static str,
        _: usize,
    ) -> Result<Self::SerializeStructVariant> {
        Err(err(code::MALFORMED, "Nonstring map key"))
    }
    fn is_human_readable(&self) -> bool {
        false
    }
}
impl SerializeMap for Items<'_> {
    type Ok = ();
    type Error = super::Error;
    fn serialize_key<T: Serialize + ?Sized>(&mut self, key: &T) -> Result<()> {
        key.serialize(Key(self))
    }
    fn serialize_value<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<()> {
        v.serialize(self.child())
    }
    fn end(self) -> Result<()> {
        self.close()
    }
}
impl SerializeStruct for Fields<'_> {
    type Ok = ();
    type Error = super::Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, key: &'static str, v: &T) -> Result<()> {
        if self.previous.is_some_and(|p| utf16_cmp(p, key).is_ge()) {
            return Err(err(code::MALFORMED, "Nonascending key"));
        }
        self.previous = Some(key);
        write_key(self.items.w, key)?;
        v.serialize(self.items.child())
    }
    fn end(self) -> Result<()> {
        self.items.close()
    }
}
