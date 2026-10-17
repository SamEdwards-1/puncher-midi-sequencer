mod keys;
mod newpoints;
mod patch;
mod session;
pub(crate) mod validation;
pub mod value;
use std::{collections::BTreeMap, fmt};
use value::Value;
pub const MAX_BYTES: usize = 32 * 1024 * 1024;
pub const MAX_RECORDS: usize = 131072;
pub const MAX_ITEMS: usize = 1048576;
#[derive(Debug, Clone)]
pub struct Error {
    pub code: u8,
    pub message: String,
    pub io_capacity: bool,
}
pub type Result<T> = std::result::Result<T, Error>;
pub fn err(code: u8, message: impl Into<String>) -> Error {
    Error {
        code,
        message: message.into(),
        io_capacity: false,
    }
}
impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.message)
    }
}
impl std::error::Error for Error {}
impl serde::de::Error for Error {
    fn custom<T: fmt::Display>(msg: T) -> Self {
        err(0, msg.to_string())
    }
}
impl serde::ser::Error for Error {
    fn custom<T: fmt::Display>(msg: T) -> Self {
        err(0, msg.to_string())
    }
}
#[derive(Clone, Debug)]
pub struct Header {
    pub group: u16,
    pub sequence: f64,
    pub revision: f64,
    pub run: f64,
    pub job: f64,
    pub engine: f64,
}
impl Default for Header {
    fn default() -> Self {
        Self {
            group: 3,
            sequence: 0.,
            revision: 0.,
            run: 0.,
            job: -1.,
            engine: -1.,
        }
    }
}
pub struct Record {
    pub tag: u16,
    pub payload: Vec<u8>,
    pub cold: Option<Value>,
}
pub struct Packet {
    pub header: Header,
    pub records: Vec<Record>,
}
pub struct Reader<'a> {
    pub bytes: &'a [u8],
    pub at: usize,
}
impl<'a> Reader<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, at: 0 }
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "end = at + n is checked against bytes.len() just above"
    )]
    pub fn raw(&mut self, n: usize) -> Result<&'a [u8]> {
        let end = self
            .at
            .checked_add(n)
            .filter(|end| *end <= self.bytes.len())
            .ok_or_else(|| err(0, "Truncated binary payload"))?;
        let result = &self.bytes[self.at..end];
        self.at = end;
        Ok(result)
    }
    // raw(N) returns exactly N bytes or an error, so a fixed-width read's
    // conversion cannot fail; the map_err keeps the hot path panic-free.
    fn fixed<const N: usize>(&mut self) -> Result<[u8; N]> {
        self.raw(N)?
            .try_into()
            .map_err(|_| err(0, "Truncated binary payload"))
    }
    pub fn u8(&mut self) -> Result<u8> {
        Ok(self.fixed::<1>()?[0])
    }
    pub fn u16(&mut self) -> Result<u16> {
        Ok(u16::from_le_bytes(self.fixed()?))
    }
    pub fn u32(&mut self) -> Result<u32> {
        Ok(u32::from_le_bytes(self.fixed()?))
    }
    pub fn f64(&mut self) -> Result<f64> {
        Ok(f64::from_le_bytes(self.fixed()?))
    }
    pub fn end(&self) -> Result<()> {
        if self.at == self.bytes.len() {
            Ok(())
        } else {
            Err(err(0, "Trailing binary data"))
        }
    }
    fn string(&mut self) -> Result<Vec<u16>> {
        let n = self.u32()? as usize;
        if n > 524288 {
            return Err(err(2, "String limit"));
        }
        self.raw(
            n.checked_mul(2)
                .ok_or_else(|| err(2, "String length overflow"))?,
        )?
        .as_chunks::<2>()
        .0
        .iter()
        .map(|b| Ok(u16::from_le_bytes([b[0], b[1]])))
        .collect()
    }
}
pub struct Writer {
    pub bytes: Vec<u8>,
    limit: usize,
}
impl Default for Writer {
    fn default() -> Self {
        Self::new()
    }
}
impl Writer {
    pub fn new() -> Self {
        Self {
            bytes: Vec::new(),
            limit: MAX_BYTES,
        }
    }
    pub fn bounded(bytes: Vec<u8>, limit: usize) -> Self {
        let limit = limit.min(bytes.capacity());
        Self { bytes, limit }
    }
    pub fn raw(&mut self, b: &[u8]) -> Result<()> {
        if self
            .bytes
            .len()
            .checked_add(b.len())
            .is_none_or(|n| n > MAX_BYTES)
        {
            return Err(err(2, "Response byte limit"));
        }
        if self.bytes.len() + b.len() > self.limit {
            let mut error = err(2, "Reserved response capacity exceeded");
            error.io_capacity = true;
            return Err(error);
        }
        self.bytes.extend_from_slice(b);
        Ok(())
    }
    pub fn u8(&mut self, n: u8) -> Result<()> {
        self.raw(&[n])
    }
    pub fn u16(&mut self, n: u16) -> Result<()> {
        self.raw(&n.to_le_bytes())
    }
    pub fn u32(&mut self, n: u32) -> Result<()> {
        self.raw(&n.to_le_bytes())
    }
    pub fn f64(&mut self, n: f64) -> Result<()> {
        self.raw(&if n.is_nan() {
            0x7ff8000000000000u64.to_le_bytes()
        } else {
            n.to_le_bytes()
        })
    }
    fn string(&mut self, s: &[u16]) -> Result<()> {
        if s.len() > 524288 {
            return Err(err(2, "String limit"));
        }
        #[allow(
            clippy::cast_possible_truncation,
            reason = "len <= 524288, checked above"
        )]
        self.u32(s.len() as u32)?;
        for c in s {
            self.u16(*c)?
        }
        Ok(())
    }
    pub fn record(&mut self, tag: u16, payload: &[u8]) -> Result<()> {
        self.u16(tag)?;
        self.u16(0)?;
        // raw() below refuses a payload that would take the message past
        // MAX_BYTES (32 MiB), so a length that fits the u32 is the only one
        // that gets written; the cast comes first only to keep the layout.
        #[allow(
            clippy::cast_possible_truncation,
            reason = "payload.len() <= MAX_BYTES (32 MiB) or raw() rejects the record"
        )]
        self.u32(payload.len() as u32)?;
        self.raw(payload)?;
        while !self.bytes.len().is_multiple_of(8) {
            self.u8(0)?
        }
        Ok(())
    }
}
pub struct Budget(usize);
impl Budget {
    fn take(&mut self, n: usize) -> Result<()> {
        self.0 = self
            .0
            .checked_add(n)
            .filter(|n| *n <= MAX_ITEMS)
            .ok_or_else(|| err(2, "Value count limit"))?;
        Ok(())
    }
}
fn forbidden(s: &[u16]) -> bool {
    ["__proto__", "constructor", "prototype"]
        .iter()
        .any(|v| s.iter().copied().eq(v.encode_utf16()))
}
#[derive(Clone, Copy)]
enum Path {
    Other,
    Cold,
    Patch,
    Steps,
    Step,
    Envelopes,
    Envelope,
    Points,
}
impl Path {
    fn field(self, key: &[u16]) -> Self {
        let is = |name: &str| key.iter().copied().eq(name.encode_utf16());
        match self {
            Self::Cold if is("patch") => Self::Patch,
            Self::Patch if is("steps") => Self::Steps,
            Self::Step if is("envelopes") => Self::Envelopes,
            Self::Envelope if is("points") => Self::Points,
            _ => Self::Other,
        }
    }
    fn item(self) -> Self {
        match self {
            Self::Steps => Self::Step,
            Self::Envelopes => Self::Envelope,
            _ => Self::Other,
        }
    }
}
fn read_value(r: &mut Reader, b: &mut Budget, depth: usize) -> Result<Value> {
    read_value_at(r, b, depth, Path::Other)
}
fn read_value_at(r: &mut Reader, b: &mut Budget, depth: usize, path: Path) -> Result<Value> {
    if matches!(path, Path::Points) {
        if let Some(points) = newpoints::read(r, b, depth) {
            return Ok(Value::Points(points));
        }
    }
    if depth > 64 {
        return Err(err(2, "Nesting limit"));
    }
    b.take(1)?;
    Ok(match r.u8()? {
        0 => Value::Null,
        1 => Value::Bool(false),
        2 => Value::Bool(true),
        3 => Value::Number(r.f64()?),
        4 => Value::String(r.string()?),
        8 => Value::Undefined,
        5 => {
            let n = r.u32()? as usize;
            if n > MAX_ITEMS || n > r.bytes.len() - r.at {
                return Err(err(2, "Array limit"));
            }
            let mut a = Vec::new();
            for _ in 0..n {
                a.push(read_value_at(r, b, depth + 1, path.item())?)
            }
            Value::Array(a)
        }
        6 => {
            let n = r.u32()? as usize;
            if n > MAX_ITEMS || n > (r.bytes.len() - r.at) / 3 {
                return Err(err(2, "Map limit"));
            }
            let mut map = BTreeMap::new();
            let mut previous = None;
            for _ in 0..n {
                let id = r.u16()? as usize;
                let key = if id == 0 {
                    r.string()?
                } else {
                    keys::KEYS
                        .get(id - 1)
                        .ok_or_else(|| err(0, "Unknown key"))?
                        .encode_utf16()
                        .collect::<Vec<_>>()
                };
                if forbidden(&key) || previous.as_ref().is_some_and(|p| p >= &key) {
                    return Err(err(0, "Invalid map key order"));
                }
                #[cfg(test)]
                newpoints::record_key(&key);
                previous = Some(key.clone());
                let child = path.field(&key);
                map.insert(key, read_value_at(r, b, depth + 1, child)?);
            }
            #[cfg(test)]
            newpoints::record_object(&map);
            Value::Object(map)
        }
        7 => {
            let n = r.u32()? as usize;
            Value::Bytes(r.raw(n)?.to_vec())
        }
        _ => return Err(err(0, "Unknown value tag")),
    })
}
fn write_value(w: &mut Writer, v: &Value, b: &mut Budget, depth: usize) -> Result<()> {
    if depth > 64 {
        return Err(err(2, "Nesting limit"));
    }
    b.take(1)?;
    match v {
        Value::Null => w.u8(0),
        Value::Undefined => w.u8(8),
        Value::Bool(v) => w.u8(if *v { 2 } else { 1 }),
        Value::Number(n) => {
            w.u8(3)?;
            w.f64(*n)
        }
        Value::String(s) => {
            w.u8(4)?;
            w.string(s)
        }
        Value::Bytes(bytes) => {
            w.u8(7)?;
            #[allow(
                clippy::cast_possible_truncation,
                reason = "b.take() above admitted the bytes under MAX_ITEMS (1 << 20)"
            )]
            w.u32(bytes.len() as u32)?;
            w.raw(bytes)
        }
        Value::Points(points) => newpoints::write(w, points, b, depth),
        Value::Array(a) => {
            w.u8(5)?;
            #[allow(
                clippy::cast_possible_truncation,
                reason = "b.take() above admitted the items under MAX_ITEMS (1 << 20)"
            )]
            w.u32(a.len() as u32)?;
            for v in a {
                write_value(w, v, b, depth + 1)?
            }
            Ok(())
        }
        Value::Object(o) => {
            w.u8(6)?;
            #[allow(
                clippy::cast_possible_truncation,
                reason = "b.take() above admitted the entries under MAX_ITEMS (1 << 20)"
            )]
            w.u32(o.len() as u32)?;
            for (k, v) in o {
                if forbidden(k) {
                    return Err(err(0, "Forbidden key"));
                }
                let id = keys::KEYS
                    .iter()
                    .position(|key| k.iter().copied().eq(key.encode_utf16()))
                    .map(|i| i + 1)
                    .unwrap_or(0);
                #[allow(
                    clippy::cast_possible_truncation,
                    reason = "id <= keys::KEYS.len() + 1, a compile-time table of ~120 names"
                )]
                w.u16(id as u16)?;
                if id == 0 {
                    w.string(k)?
                }
                write_value(w, v, b, depth + 1)?;
            }
            Ok(())
        }
    }
}
pub fn identity(n: f64) -> Result<f64> {
    if n.is_finite() && (0.0..=9007199254740991.).contains(&n) && n.fract() == 0. {
        Ok(n)
    } else {
        Err(err(0, "Invalid identity"))
    }
}
fn bool_byte(r: &mut Reader, w: &mut Writer) -> Result<bool> {
    let n = r.u8()?;
    if n > 1 {
        return Err(err(0, "Invalid bool"));
    }
    w.u8(n)?;
    Ok(n == 1)
}
fn byte(r: &mut Reader, w: &mut Writer, min: u8, max: u8) -> Result<u8> {
    let n = r.u8()?;
    if n < min || n > max {
        return Err(err(0, "Byte out of range"));
    }
    w.u8(n)?;
    Ok(n)
}
fn double(r: &mut Reader, w: &mut Writer, finite: bool) -> Result<f64> {
    let n = r.f64()?;
    if finite && !n.is_finite() {
        return Err(err(0, "Nonfinite number"));
    }
    w.f64(n)?;
    Ok(n)
}
fn step_null(r: &mut Reader, w: &mut Writer) -> Result<()> {
    let n = r.u8()?;
    if n > 63 && n != 255 {
        return Err(err(0, "Invalid step"));
    }
    w.u8(n)
}
fn uint(r: &mut Reader, w: &mut Writer) -> Result<u32> {
    let n = r.u32()?;
    w.u32(n)?;
    Ok(n)
}
fn optional_number(r: &mut Reader, w: &mut Writer, duration: bool) -> Result<()> {
    let present = bool_byte(r, w)?;
    let n = double(r, w, false)?;
    if (!present && n.to_bits() != 0) || (present && duration && (!n.is_finite() || n < 0.)) {
        return Err(err(0, "Invalid optional number"));
    }
    Ok(())
}
fn fixed(tag: u16, r: &mut Reader, w: &mut Writer, b: &mut Budget) -> Result<()> {
    match tag {
        3 => {
            let flags = byte(r, w, 0, 7)?;
            let present = byte(r, w, 0, 15)?;
            let values = byte(r, w, 0, 15)?;
            let voice = byte(r, w, 0, 3)?;
            let accent = double(r, w, true)?;
            if values & !present != 0
                || (flags & 1 == 0 && present != 0)
                || (flags & 2 == 0 && voice != 0)
                || (flags & 4 == 0 && accent.to_bits() != 0)
            {
                return Err(err(0, "Invalid controls"));
            }
        }
        4 => step_null(r, w)?,
        5 => {
            double(r, w, true)?;
            step_null(r, w)?
        }
        6 | 7 | 11 | 13 | 17 => {}
        8 => {
            double(r, w, true)?;
        }
        9 => {
            double(r, w, false)?;
            uint(r, w)?;
        }
        10 => {
            for _ in 0..3 {
                double(r, w, true)?;
            }
            if double(r, w, true)? <= 0. || double(r, w, true)? < 0. {
                return Err(err(0, "Invalid window"));
            }
            uint(r, w)?;
        }
        16 => {
            uint(r, w)?;
        }
        18 => {
            identity(double(r, w, true)?)?;
            byte(r, w, 0, 63)?;
            let id = double(r, w, true)?;
            if id.fract() != 0. {
                return Err(err(0, "Invalid envelope ID"));
            }
            let n = uint(r, w)? as usize;
            b.take(n)?;
            let mut previous = f64::NEG_INFINITY;
            for _ in 0..n {
                let t = double(r, w, true)?;
                let v = double(r, w, true)?;
                if t < previous
                    || !(0.0..=64.).contains(&t)
                    || !(0.0..=127.).contains(&v)
                    || v.fract() != 0.
                {
                    return Err(err(0, "Invalid point"));
                }
                previous = t;
            }
        }
        21 | 22 => {
            identity(double(r, w, true)?)?;
            let voice = r.u8()?;
            w.u8(voice)?;
            let field = byte(r, w, 0, 9)?;
            let value = double(r, w, true)?;
            if voice != 255 && voice > 3 {
                return Err(err(0, "Scalar voice"));
            }
            let allowed = if voice == 255 {
                matches!(field, 2 | 7 | 8 | 9)
            } else {
                field <= 6
            };
            let valid = match field {
                0..=2 => true,
                3 | 8 => value == 0. || value == 1.,
                4 => (1.0..=16.).contains(&value) && value.fract() == 0.,
                5 => (0.0..=127.).contains(&value) && value.fract() == 0.,
                6 | 9 => (1.0..=16.).contains(&value) && value.fract() == 0.,
                7 => (1.0..=64.).contains(&value) && value.fract() == 0.,
                _ => false,
            };
            if tag == 22 {
                let valid = match field {
                    0 => (0.1..=1.).contains(&value),
                    1 => (1.0..=127.).contains(&value) && value.fract() == 0.,
                    2 => (-24.0..=24.).contains(&value) && value.fract() == 0.,
                    9 => (1.0..=4.).contains(&value) && value.fract() == 0.,
                    _ => true,
                };
                if !valid {
                    return Err(err(0, "Saved scalar domain"));
                }
            }
            if !allowed || !valid {
                return Err(err(0, "Scalar target/value"));
            }
        }
        32 | 33 | 34 | 37 => {
            double(r, w, true)?;
            byte(r, w, 0, 3)?;
            match tag {
                32 => {
                    double(r, w, true)?;
                    double(r, w, true)?;
                    byte(r, w, 1, 16)?;
                }
                33 => {
                    double(r, w, true)?;
                    byte(r, w, 1, 16)?;
                }
                34 => {
                    byte(r, w, 1, 16)?;
                    byte(r, w, 0, 127)?;
                }
                _ => {
                    uint(r, w)?;
                }
            }
        }
        35 => {
            double(r, w, true)?;
            byte(r, w, 0, 127)?;
            double(r, w, true)?;
            byte(r, w, 1, 16)?;
            byte(r, w, 0, 4)?;
            byte(r, w, 0, 2)?;
        }
        36 => {
            double(r, w, true)?;
            byte(r, w, 0, 63)?;
            byte(r, w, 0, 63)?;
            for _ in 0..4 {
                byte(r, w, 0, 255)?;
            }
        }
        40 => {
            byte(r, w, 0, 63)?;
            bool_byte(r, w)?;
            double(r, w, false)?;
        }
        41 => {
            bool_byte(r, w)?;
            double(r, w, false)?;
            uint(r, w)?;
            optional_number(r, w, false)?;
            optional_number(r, w, true)?;
        }
        44 | 45 => {
            byte(r, w, 0, 3)?;
            if tag == 44 {
                double(r, w, true)?;
                double(r, w, true)?;
            }
            uint(r, w)?;
            double(r, w, true)?;
            if tag == 44 {
                double(r, w, true)?;
            }
        }
        46 => {
            for _ in 0..3 {
                double(r, w, true)?;
            }
            let n = uint(r, w)? as usize;
            b.take(n)?;
            for _ in 0..n {
                byte(r, w, 0, 3)?;
                uint(r, w)?;
            }
        }
        47 => {
            bool_byte(r, w)?;
            for _ in 0..4 {
                byte(r, w, 0, 255)?;
            }
            if double(r, w, true)? < 0. {
                return Err(err(0, "Invalid duration"));
            }
        }
        48 => {
            let n = uint(r, w)? as usize;
            w.raw(r.raw(n)?)?;
        }
        49 => {
            byte(r, w, 0, 1)?;
            if double(r, w, true)? < 0. {
                return Err(err(0, "Invalid duration"));
            }
        }
        50 => {
            identity(double(r, w, true)?)?;
        }
        63 => {
            byte(r, w, 0, 8)?;
            let index = double(r, w, true)?;
            if index != -1. && (index < 0. || index > u32::MAX as f64 || index.fract() != 0.) {
                return Err(err(0, "Invalid error index"));
            }
            let value = read_value(r, b, 0)?;
            if !matches!(value, Value::String(_)) {
                return Err(err(0, "Invalid error message"));
            }
            write_value(w, &value, &mut Budget(0), 0)?;
        }
        _ => return Err(err(0, "Unknown fixed record")),
    }
    r.end()
}
fn cold_tag(tag: u16) -> bool {
    matches!(tag, 1 | 2 | 12 | 14 | 15 | 19 | 20 | 23 | 42 | 43)
}
fn group_tag(tag: u16) -> u16 {
    match tag {
        1..=23 => 1,
        32..=37 | 40..=50 => 2,
        63 => 3,
        _ => 0,
    }
}
pub fn decode(input: &[u8]) -> Result<Packet> {
    decode_with_points(input, false)
}
fn decode_session(input: &[u8]) -> Result<Packet> {
    // Non-command groups retain the generic codec before Session rejects them.
    if input.get(6..8) == Some(&1u16.to_le_bytes()) {
        decode_with_points(input, true)
    } else {
        decode(input)
    }
}
fn decode_with_points(input: &[u8], compact: bool) -> Result<Packet> {
    if input.len() > MAX_BYTES {
        return Err(err(2, "Message byte limit"));
    }
    if input.len() < 64 {
        return Err(err(0, "Missing header"));
    }
    let mut r = Reader::new(input);
    if r.u32()? != 0x4251534d {
        return Err(err(0, "Invalid magic"));
    }
    if r.u16()? != 1 {
        return Err(err(1, "Unsupported version"));
    }
    let group = r.u16()?;
    if !(1..=3).contains(&group) {
        return Err(err(0, "Invalid message kind"));
    }
    let length = r.u32()? as usize;
    let count = r.u32()? as usize;
    if length != input.len()
        || count > MAX_RECORDS
        || count > (length - 64) / 8
        || group == 3 && count != 1
    {
        return Err(err(2, "Invalid message length/count"));
    }
    let sequence = identity(r.f64()?)?;
    let revision = identity(r.f64()?)?;
    let run = identity(r.f64()?)?;
    let job = r.f64()?;
    let engine = r.f64()?;
    for n in [job, engine] {
        if n != -1. {
            identity(n)?;
        }
    }
    if r.u32()? != 0 || r.u32()? != 0 {
        return Err(err(0, "Reserved header"));
    }
    let mut records = Vec::new();
    let mut budget = Budget(count);
    for _ in 0..count {
        let tag = r.u16()?;
        if r.u16()? != 0 || group_tag(tag) != group {
            return Err(err(0, "Unknown record/flags"));
        }
        let length = r.u32()? as usize;
        let payload = r.raw(length)?;
        let mut p = Reader::new(payload);
        let mut w = Writer::new();
        let cold = if cold_tag(tag) {
            // Every tag whose cold value carries a patch: create (1, 19) and
            // runtimePatch (2, 20), the fallback for rejected point replacements.
            let path = if compact && matches!(tag, 1 | 2 | 19 | 20) {
                Path::Cold
            } else {
                Path::Other
            };
            let value = read_value_at(&mut p, &mut budget, 0, path)?;
            p.end()?;
            validation::cold(tag, &value)?;
            Some(value)
        } else {
            fixed(tag, &mut p, &mut w, &mut budget)?;
            None
        };
        records.push(Record {
            tag,
            payload: if cold.is_some() { Vec::new() } else { w.bytes },
            cold,
        });
        while !r.at.is_multiple_of(8) {
            if r.u8()? != 0 {
                return Err(err(0, "Nonzero padding"));
            }
        }
    }
    r.end()?;
    Ok(Packet {
        header: Header {
            group,
            sequence,
            revision,
            run,
            job,
            engine,
        },
        records,
    })
}
#[cfg(test)]
pub fn encode(packet: &Packet) -> Result<Vec<u8>> {
    let mut writer = Writer::new();
    encode_into(packet, &mut writer)?;
    Ok(writer.bytes)
}
pub fn encode_into(packet: &Packet, w: &mut Writer) -> Result<()> {
    w.bytes.clear();
    if packet.records.len() > MAX_RECORDS {
        return Err(err(2, "Response record limit"));
    }
    w.u32(0x4251534d)?;
    w.u16(1)?;
    w.u16(packet.header.group)?;
    w.u32(0)?;
    #[allow(
        clippy::cast_possible_truncation,
        reason = "records.len() <= MAX_RECORDS (131072), checked above"
    )]
    w.u32(packet.records.len() as u32)?;
    for n in [
        packet.header.sequence,
        packet.header.revision,
        packet.header.run,
        packet.header.job,
        packet.header.engine,
    ] {
        w.f64(n)?;
    }
    w.u32(0)?;
    w.u32(0)?;
    let mut budget = Budget(packet.records.len());
    for record in &packet.records {
        if let Some(cold) = &record.cold {
            let mut p = Writer::new();
            write_value(&mut p, cold, &mut budget, 0)?;
            w.record(record.tag, &p.bytes)?;
        } else {
            w.record(record.tag, &record.payload)?;
        }
    }
    #[allow(
        clippy::cast_possible_truncation,
        reason = "Writer::raw caps bytes.len() at MAX_BYTES (32 MiB)"
    )]
    let n = w.bytes.len() as u32;
    #[allow(
        clippy::indexing_slicing,
        reason = "the 64-byte header was written above; bytes 8..12 are its length field"
    )]
    w.bytes[8..12].copy_from_slice(&n.to_le_bytes());
    Ok(())
}
#[cfg(test)]
pub fn roundtrip(input: &[u8]) -> Result<Vec<u8>> {
    encode(&decode(input)?)
}
pub fn error_packet(header: Header, error: Error, index: Option<usize>) -> Vec<u8> {
    let mut writer = Writer::new();
    error_packet_into(header, error, index, &mut writer).expect("Unbounded ABI writer");
    writer.bytes
}
pub fn error_packet_into(
    header: Header,
    error: Error,
    index: Option<usize>,
    writer: &mut Writer,
) -> Result<()> {
    // `p` is a fresh unbounded Writer, so these writes only fail past
    // MAX_BYTES, which a 4096-char message cannot reach.
    let mut p = Writer::new();
    p.u8(error.code)?;
    #[allow(
        clippy::cast_precision_loss,
        reason = "a record index is below MAX_RECORDS (131072)"
    )]
    p.f64(index.map(|v| v as f64).unwrap_or(-1.))?;
    write_value(
        &mut p,
        &Value::String(
            error
                .message
                .chars()
                .take(4096)
                .collect::<String>()
                .encode_utf16()
                .collect(),
        ),
        &mut Budget(0),
        0,
    )?;
    encode_into(
        &Packet {
            header: Header { group: 3, ..header },
            records: vec![Record {
                tag: 63,
                payload: p.bytes,
                cold: None,
            }],
        },
        writer,
    )
}
#[cfg(test)]
mod tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    #[test]
    fn shared_golden_vectors_decode_and_reencode_including_dense_and_utf16() {
        // Hex is ASCII. Do not force JS fixture metadata containing lone UTF16
        // surrogates through Rust String/serde_json (the wire retains code units).
        let source = include_str!("../../../core/src/binary/fixtures/v1.json");
        let vectors: Vec<_> = source
            .lines()
            .filter_map(|line| {
                line.trim()
                    .strip_prefix("\"hex\": \"")
                    .map(|v| v.trim_end_matches(',').trim_end_matches('"'))
            })
            .collect();
        assert_eq!(vectors.len(), 16);
        for (index, hex) in vectors.iter().enumerate() {
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            let actual = super::roundtrip(&bytes)
                .unwrap_or_else(|error| panic!("vector {index}: {error:?}"));
            assert_eq!(actual, bytes, "vector {index}");
        }
    }
    #[test]
    fn shared_playback_delta_and_resident_export_vectors_match_reference_bytes() {
        let fixture: serde_json::Value = serde_json::from_str(include_str!(
            "../../../core/src/binary/fixtures/playback-v1.json"
        ))
        .unwrap();
        for vector in fixture["vectors"].as_array().unwrap() {
            let hex = vector["hex"].as_str().unwrap();
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            assert_eq!(super::roundtrip(&bytes).unwrap(), bytes);
        }
    }
}
