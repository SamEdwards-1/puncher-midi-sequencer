#[cfg(test)]
use super::{code, err, value_tag, Writer};
// Compact codec for envelope `points` arrays inside a patch cold value:
// `[{time, value}, ...]` of plain finite numbers is read straight into
// `Value::Points` instead of a tree of objects. Speculative: `read`
// checkpoints the reader and budget and falls back to the generic reader
// on any deviation, so failure precedence is exactly the generic codec's.
use super::{keys, Budget, Reader, Result, MAX_ITEMS};

fn key_id(name: &str) -> u16 {
    #[allow(
        clippy::cast_possible_truncation,
        clippy::unwrap_used,
        reason = "KEYS is a compile-time table of ~120 names; only the literal names time and value are looked up"
    )]
    let id = (keys::KEYS.iter().position(|key| *key == name).unwrap() + 1) as u16;
    id
}

// Speculation never changes generic failure precedence: every non-success
// restores BOTH parser state values and reruns the original reader.
pub(super) fn read(r: &mut Reader, budget: &mut Budget, depth: usize) -> Option<Vec<[f64; 2]>> {
    let checkpoint = (r.at, budget.0);
    let result = read_exact(r, budget, depth);
    if let Ok(Some(points)) = result {
        Some(points)
    } else {
        r.at = checkpoint.0;
        budget.0 = checkpoint.1;
        None
    }
}
fn read_exact(r: &mut Reader, b: &mut Budget, depth: usize) -> Result<Option<Vec<[f64; 2]>>> {
    if depth > 64 {
        return Ok(None);
    }
    b.take(1)?;
    if r.u8()? != 5 {
        return Ok(None);
    }
    let n = r.u32()? as usize;
    // The narrow spelling occupies exactly27 bytes per point. Any shortcut
    // failure falls back; it is never a new public error or acceptance path.
    if n > MAX_ITEMS
        || n.checked_mul(27)
            .is_none_or(|size| size > r.bytes.len() - r.at)
        || (n != 0 && depth > 62)
        // The array charge already succeeded, so b.0 is within MAX_ITEMS.
        // This is feasibility only; original per-value charging/order remains.
        || n.checked_mul(3).is_none_or(|items| items > MAX_ITEMS - b.0)
    {
        return Ok(None);
    }
    let time_key = key_id("time");
    let value_key = key_id("value");
    #[cfg(test)]
    record_packed_allocation();
    let mut points = Vec::with_capacity(n);
    for _ in 0..n {
        b.take(1)?;
        if r.u8()? != 6 || r.u32()? != 2 {
            return Ok(None);
        }
        if r.u16()? != time_key {
            return Ok(None);
        }
        b.take(1)?;
        if r.u8()? != 3 {
            return Ok(None);
        }
        let time = r.f64()?;
        if r.u16()? != value_key {
            return Ok(None);
        }
        b.take(1)?;
        if r.u8()? != 3 {
            return Ok(None);
        }
        let value = r.f64()?;
        points.push([time, value]);
    }
    Ok(Some(points))
}
// Production Points comes only from read: its1+3N charges bound N below
// MAX_ITEMS/3 and u32::MAX. Re-encoding keeps generic per-value charges and
// depth/error order rather than trusting admission or precharging the array.
#[cfg(test)]
pub(super) fn write(
    w: &mut Writer,
    points: &[[f64; 2]],
    b: &mut Budget,
    depth: usize,
) -> Result<()> {
    w.u8(value_tag::ARRAY)?;
    #[allow(
        clippy::cast_possible_truncation,
        reason = "points were admitted under MAX_ITEMS (1 << 20) by read()"
    )]
    w.u32(points.len() as u32)?;
    let time_key = key_id("time");
    let value_key = key_id("value");
    for [time, value] in points {
        if depth + 1 > 64 {
            return Err(err(code::LIMIT, "Nesting limit"));
        }
        b.take(1)?;
        w.u8(value_tag::OBJECT)?;
        w.u32(2)?;
        for (key, number) in [(time_key, time), (value_key, value)] {
            w.u16(key)?;
            if depth + 2 > 64 {
                return Err(err(code::LIMIT, "Nesting limit"));
            }
            b.take(1)?;
            w.u8(value_tag::NUMBER)?;
            w.f64(*number)?;
        }
    }
    Ok(())
}

// Session point admission tests and scoped decoder instrumentation.
#[cfg(test)]
use super::value::Value;
#[cfg(test)]
use std::{cell::Cell, collections::BTreeMap};
#[cfg(test)]
#[derive(Clone, Copy, Debug, Default)]
struct Counts {
    maps: usize,
    keys: usize,
    packed_allocations: usize,
}
#[cfg(test)]
thread_local! { static COUNTS: Cell<Option<Counts>> = const { Cell::new(None) }; }
#[cfg(test)]
fn record_packed_allocation() {
    COUNTS.with(|slot| {
        if let Some(mut counts) = slot.get() {
            counts.packed_allocations += 1;
            slot.set(Some(counts));
        }
    });
}
#[cfg(test)]
pub(super) fn record_key(key: &[u16]) {
    if key.iter().copied().eq("time".encode_utf16())
        || key.iter().copied().eq("value".encode_utf16())
    {
        COUNTS.with(|slot| {
            if let Some(mut counts) = slot.get() {
                counts.keys += 1;
                slot.set(Some(counts));
            }
        });
    }
}
#[cfg(test)]
pub(super) fn record_object(map: &BTreeMap<Vec<u16>, Value>) {
    if map.len() == 2
        && ["time", "value"].iter().all(|key| {
            matches!(
                map.get(&key.encode_utf16().collect::<Vec<_>>()),
                Some(Value::Number(_))
            )
        })
    {
        COUNTS.with(|slot| {
            if let Some(mut counts) = slot.get() {
                counts.maps += 1;
                slot.set(Some(counts));
            }
        });
    }
}
#[cfg(test)]
mod tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        clippy::cast_precision_loss,
        reason = "test code: a panic is the failure"
    )]
    use super::*;
    use crate::{
        binary::{decode, encode, Header, Packet, Record},
        Session,
    };
    fn patch() -> Value {
        for hex in include_str!("../../../core/src/binary/fixtures/v1.json")
            .lines()
            .filter_map(|line| {
                line.trim()
                    .strip_prefix("\"hex\": \"")
                    .map(|s| s.trim_end_matches(',').trim_end_matches('"'))
            })
        {
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            for mut record in decode(&bytes).unwrap().records {
                if matches!(record.tag, 1 | 2) {
                    return record.cold.as_mut().unwrap().take("patch").unwrap();
                }
            }
        }
        panic!("golden patch missing")
    }
    fn field<'a>(value: &'a mut Value, key: &str) -> &'a mut Value {
        let Value::Object(map) = value else {
            panic!("object")
        };
        map.get_mut(&key.encode_utf16().collect::<Vec<_>>())
            .unwrap()
    }
    fn with_points(count: usize) -> Value {
        let mut patch = patch();
        let Value::Array(steps) = field(&mut patch, "steps") else {
            panic!("steps")
        };
        for step in steps.iter_mut() {
            *field(step, "envelopes") = Value::Array(vec![]);
        }
        *field(&mut steps[0], "envelopes") = Value::Array(vec![Value::object([
            ("id", Value::Number(1.)),
            ("cc", Value::Number(1.)),
            ("channel", Value::Number(1.)),
            ("shape", Value::String("steps".encode_utf16().collect())),
            (
                "points",
                Value::Array(
                    (0..count)
                        .map(|i| {
                            Value::object([
                                ("time", Value::Number(i as f64 / count as f64)),
                                ("value", Value::Number(64.)),
                            ])
                        })
                        .collect(),
                ),
            ),
        ])]);
        patch
    }
    fn packet(patch: Value) -> Vec<u8> {
        encode(&Packet {
            header: Header {
                group: 1,
                sequence: 1.,
                ..Header::default()
            },
            records: vec![Record {
                tag: 19,
                payload: vec![],
                cold: Some(Value::object([
                    ("patch", patch),
                    ("options", Value::object([])),
                ])),
            }],
        })
        .unwrap()
    }
    #[test]
    fn cold_constructor_does_not_materialize_a_map_and_two_keys_per_numeric_point() {
        let input = packet(with_points(128));
        COUNTS.with(|slot| slot.set(Some(Counts::default())));
        let output = Session::default().binary(&input);
        let counts = COUNTS.with(|slot| slot.replace(None).unwrap());
        assert_eq!(decode(&output).unwrap().header.group, 2);
        eprintln!("scoped native decode: {counts:?}");
        assert_eq!(counts.maps, 0, "numeric point maps remain");
        assert_eq!(counts.keys, 0, "numeric point keys remain");
    }
    fn points_mut(patch: &mut Value) -> &mut Value {
        let Value::Array(steps) = field(patch, "steps") else {
            panic!("steps")
        };
        let Value::Array(envelopes) = field(&mut steps[0], "envelopes") else {
            panic!("envelopes")
        };
        field(&mut envelopes[0], "points")
    }
    fn value_bytes(value: &Value) -> Vec<u8> {
        let mut w = Writer::new();
        super::super::write_value(&mut w, value, &mut Budget(0), 0).unwrap();
        w.bytes
    }
    fn same_read(bytes: &[u8], depth: usize, initial_budget: usize) {
        let mut a = Reader::new(bytes);
        let mut b = Reader::new(bytes);
        let mut ba = Budget(initial_budget);
        let mut bb = Budget(initial_budget);
        let ga = super::super::read_value(&mut a, &mut ba, depth);
        let gb = super::super::read_value_at(&mut b, &mut bb, depth, super::super::Path::Points);
        match (ga, gb) {
            (Ok(a), Ok(b)) => assert_eq!(value_bytes(&a), value_bytes(&b)),
            (Err(a), Err(b)) => assert_eq!((a.code, a.message), (b.code, b.message)),
            _ => panic!("generic/compact admission mismatch"),
        }
        assert_eq!((a.at, ba.0), (b.at, bb.0), "cursor/budget diverged");
    }
    fn compare_session(input: &[u8]) -> (Session, Vec<u8>) {
        let mut a = Session::default();
        let mut b = Session::default();
        let expected = a.binary_decoded(input);
        let actual = b.binary(input);
        assert_eq!(actual, expected, "session bytes differ from generic oracle");
        assert_eq!(
            (a.next, a.binary_sequence, a.engines.len()),
            (b.next, b.binary_sequence, b.engines.len())
        );
        (b, actual)
    }
    #[test]
    fn speculative_late_fallback_restores_cursor_and_all_value_charges() {
        let mut patch = with_points(3);
        let Value::Array(points) = points_mut(&mut patch) else {
            panic!("points")
        };
        let Value::Object(last) = &mut points[2] else {
            panic!("point")
        };
        last.insert(
            "extra".encode_utf16().collect(),
            Value::String(vec![0xd800]),
        );
        let bytes = value_bytes(points_mut(&mut patch));
        same_read(&bytes, 0, 0);
        same_read(&bytes, 0, MAX_ITEMS - 10);
        let mut r = Reader::new(&bytes);
        let mut b = Budget(0);
        assert!(matches!(
            super::super::read_value_at(&mut r, &mut b, 0, super::super::Path::Points).unwrap(),
            Value::Array(_)
        ));
        let (session, out) = compare_session(&packet(patch));
        assert_eq!(decode(&out).unwrap().header.group, 2);
        assert_eq!(
            session.engines[&1].index.patch.steps[0].envelopes[0]
                .points
                .len(),
            3
        );
    }
    #[test]
    fn compact_points_keep_depth_budget_truncation_and_key_failure_priority() {
        let mut patch = with_points(2);
        let bytes = value_bytes(points_mut(&mut patch));
        for depth in [0, 62, 63, 64, 65] {
            for budget in [0, MAX_ITEMS - 7, MAX_ITEMS - 6, MAX_ITEMS] {
                same_read(&bytes, depth, budget);
            }
        }
        for end in 0..bytes.len() {
            same_read(&bytes[..end], 0, 0);
        }
        for offset in [0, 1, 5, 6, 10, 12, 21, 23] {
            let mut bad = bytes.clone();
            bad[offset] = 255;
            same_read(&bad, 0, 0);
            same_read(&bad, 64, MAX_ITEMS - 1);
        }
        let mut r = Reader::new(&bytes);
        let mut b = Budget(7);
        assert!(super::read(&mut r, &mut b, 0).is_some());
        assert_eq!(b.0, 14);
    }
    #[test]
    fn domain_checks_follow_full_graph_parse_and_preserve_strict_runtime_values() {
        let mut patch = with_points(2);
        *points_mut(&mut patch) = Value::Array(vec![
            Value::object([("time", Value::Number(-0.)), ("value", Value::Number(64.))]),
            Value::object([("time", Value::Number(-0.)), ("value", Value::Number(64.))]),
        ]);
        let (session, out) = compare_session(&packet(patch.clone()));
        assert_eq!(decode(&out).unwrap().header.group, 2);
        assert_eq!(
            session.engines[&1].index.patch.steps[0].envelopes[0].points[0]
                .time
                .to_bits(),
            (-0f64).to_bits()
        );
        for (time, value) in [(80., 999.25), (0., -0.5)] {
            *points_mut(&mut patch) = Value::Array(vec![Value::object([
                ("time", Value::Number(time)),
                ("value", Value::Number(value)),
            ])]);
            assert_eq!(
                decode(&compare_session(&packet(patch.clone())).1)
                    .unwrap()
                    .header
                    .group,
                2
            );
            let mut strict = decode(&packet(patch.clone())).unwrap();
            strict.records[0].tag = 1;
            let (s, out) = compare_session(&encode(&strict).unwrap());
            assert_eq!(decode(&out).unwrap().header.group, 3);
            assert_eq!(s.binary_sequence, 0.);
        }
        *points_mut(&mut patch) = Value::Array(vec![
            Value::object([("time", Value::Number(1.)), ("value", Value::Number(0.))]),
            Value::object([("time", Value::Number(0.)), ("value", Value::Number(0.))]),
        ]);
        let (s, out) = compare_session(&packet(patch.clone()));
        assert_eq!(decode(&out).unwrap().header.group, 3);
        assert_eq!(s.binary_sequence, 0.);
        for (time, value) in [(f64::NAN, 0.), (0., f64::INFINITY), (-1., 0.)] {
            *points_mut(&mut patch) = Value::Array(vec![Value::object([
                ("time", Value::Number(time)),
                ("value", Value::Number(value)),
            ])]);
            let mut input = packet(patch.clone());
            let (s, out) = compare_session(&input);
            assert_eq!(decode(&out).unwrap().header.group, 3);
            assert_eq!(s.binary_sequence, 0.);
            // A graph-level malformed trailing byte wins over domain validation.
            let payload_len = u32::from_le_bytes(input[68..72].try_into().unwrap()) as usize;
            input[72 + payload_len - 1] = 255;
            let a = decode(&input).err().unwrap();
            let b = super::super::decode_session(&input).err().unwrap();
            assert_eq!((a.code, a.message), (b.code, b.message));
        }
    }
    #[test]
    fn compact_scope_covers_runtime_patch_but_excludes_options_and_unknown_point_properties() {
        let mut input = decode(&packet(with_points(2))).unwrap();
        let cold = input.records[0].cold.as_mut().unwrap();
        if let Value::Object(options) = field(cold, "options") {
            options.insert(
                "points".encode_utf16().collect(),
                Value::Array(vec![Value::object([
                    ("time", Value::Number(0.)),
                    ("value", Value::Number(0.)),
                ])]),
            );
        }
        let bytes = encode(&input).unwrap();
        let compact = super::super::decode_compact(&bytes).unwrap();
        let cold = compact.records[0].cold.as_ref().unwrap();
        assert!(matches!(
            cold.get("options").unwrap().get("points").unwrap(),
            Value::Array(_)
        ));
        assert_eq!(
            encode(&compact).unwrap(),
            encode(&decode(&bytes).unwrap()).unwrap()
        );
        input.records[0].tag = 20;
        input.records[0]
            .cold
            .as_mut()
            .unwrap()
            .take("options")
            .unwrap();
        let compact = super::super::decode_compact(&encode(&input).unwrap()).unwrap();
        let step = &compact.records[0]
            .cold
            .as_ref()
            .unwrap()
            .get("patch")
            .unwrap()
            .get("steps")
            .unwrap()
            .array()
            .unwrap()[0];
        assert!(matches!(
            step.get("envelopes").unwrap().array().unwrap()[0]
                .get("points")
                .unwrap(),
            Value::Points(_)
        ));
    }
    #[test]
    fn compact_admission_keeps_ignored_utf16_values_and_post_sequence_typed_failures() {
        let mut patch = with_points(2);
        let Value::Array(points) = points_mut(&mut patch) else {
            panic!("points")
        };
        let Value::Object(point) = &mut points[0] else {
            panic!("point")
        };
        point.insert(vec![97, 0xd800], Value::String(vec![0xd800]));
        assert_eq!(
            decode(&compare_session(&packet(patch.clone())).1)
                .unwrap()
                .header
                .group,
            2
        );
        *field(&mut patch, "scale") = Value::object([
            ("tonic", Value::Number(0.)),
            ("name", Value::String(vec![0xd800])),
            ("fit", Value::String("up".encode_utf16().collect())),
            ("steps", Value::Array(vec![Value::Number(0.)])),
        ]);
        let (s, out) = compare_session(&packet(patch));
        assert_eq!(decode(&out).unwrap().header.group, 3);
        assert_eq!(s.binary_sequence, 1.);
        assert_eq!(s.next, 0);
        assert!(s.engines.is_empty());
    }
    #[test]
    fn compact_create_preserves_late_structural_and_semantic_transaction_boundaries() {
        let input = packet(with_points(2));
        let mut malformed = input.clone();
        malformed.push(1);
        let n = u32::try_from(malformed.len()).unwrap();
        malformed[8..12].copy_from_slice(&n.to_le_bytes());
        let (s, out) = compare_session(&malformed);
        assert_eq!(decode(&out).unwrap().header.group, 3);
        assert_eq!(s.binary_sequence, 0.);
        assert!(s.engines.is_empty());
        let mut packet = decode(&input).unwrap();
        let mut w = Writer::new();
        w.f64(99.).unwrap();
        w.u8(0).unwrap();
        w.f64(1.).unwrap();
        w.u32(0).unwrap();
        packet.records.push(Record {
            tag: 18,
            payload: w.bytes,
            cold: None,
        });
        let (s, out) = compare_session(&encode(&packet).unwrap());
        assert_eq!(decode(&out).unwrap().header.group, 3);
        assert_eq!(s.binary_sequence, 1.);
        assert_eq!(s.next, 0);
        assert!(s.engines.is_empty());
    }
    #[test]
    fn literal_point_keys_fall_back_and_reencode_to_generic_canonical_spelling() {
        let mut patch = with_points(2);
        let canonical = value_bytes(points_mut(&mut patch));
        let mut literal = canonical.clone();
        let mut key = vec![0, 0];
        key.extend_from_slice(&4u32.to_le_bytes());
        for c in "time".encode_utf16() {
            key.extend_from_slice(&c.to_le_bytes());
        }
        literal.splice(10..12, key);
        same_read(&literal, 0, 0);
        let mut r = Reader::new(&literal);
        let mut b = Budget(0);
        let value =
            super::super::read_value_at(&mut r, &mut b, 0, super::super::Path::Points).unwrap();
        assert!(matches!(value, Value::Array(_)));
        assert_ne!(literal, canonical);
        assert_eq!(value_bytes(&value), canonical);
        assert_eq!(b.0, 7);
    }
    #[test]
    fn compact_writer_keeps_generic_value_budget_depth_and_float_bits() {
        let mut patch = with_points(2);
        *points_mut(&mut patch) = Value::Array(vec![
            Value::object([
                ("time", Value::Number(-0.)),
                ("value", Value::Number(f64::NAN)),
            ]),
            Value::object([
                ("time", Value::Number(1.)),
                ("value", Value::Number(f64::INFINITY)),
            ]),
        ]);
        let generic = points_mut(&mut patch).clone();
        let compact = Value::Points(vec![[-0., f64::NAN], [1., f64::INFINITY]]);
        for depth in [0, 62, 63, 64, 65] {
            for budget in [0, MAX_ITEMS - 7, MAX_ITEMS - 6, MAX_ITEMS] {
                let mut a = Writer::new();
                let mut b = Writer::new();
                let mut ba = Budget(budget);
                let mut bb = Budget(budget);
                let ga = super::super::write_value(&mut a, &generic, &mut ba, depth);
                let gb = super::super::write_value(&mut b, &compact, &mut bb, depth);
                match (ga, gb) {
                    (Ok(()), Ok(())) => {}
                    (Err(a), Err(b)) => assert_eq!((a.code, a.message), (b.code, b.message)),
                    _ => panic!("writer acceptance differs"),
                }
                assert_eq!((a.bytes, ba.0), (b.bytes, bb.0));
            }
        }
    }
    #[test]
    fn checked_budget_feasibility_falls_back_before_allocating_packed_storage() {
        let mut patch = with_points(2);
        let bytes = value_bytes(points_mut(&mut patch));
        let mut reader = Reader::new(&bytes);
        let initial = MAX_ITEMS - 6;
        let mut budget = Budget(initial);
        COUNTS.with(|slot| slot.set(Some(Counts::default())));
        assert!(super::read(&mut reader, &mut budget, 0).is_none());
        let counts = COUNTS.with(|slot| slot.replace(None).unwrap());
        assert_eq!((reader.at, budget.0), (0, initial));
        eprintln!("impossible remaining budget: {counts:?}");
        assert_eq!(
            counts.packed_allocations, 0,
            "allocated before impossible3N charge"
        );
        same_read(&bytes, 0, initial);
    }
}
