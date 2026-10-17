use super::{
    encode_into, err, error_packet_into,
    value::{self, Value},
    Header, Packet, Reader, Record, Result, Writer,
};
use crate::{engine::Engine, model::*, modulation::Index, Session};
use std::collections::HashMap;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Options {
    seed: Option<f64>,
    accent_amount: Option<f64>,
    from: Option<Snapshot>,
}
enum Command {
    Delta {
        base: f64,
        changes: Vec<super::patch::Change>,
    },
    Create(Box<Engine>),
    Patch(Box<Patch>),
    Controls {
        presence: u8,
        values: u8,
        voice: Option<usize>,
        accent: Option<f64>,
    },
    Queue(Option<usize>),
    Start(f64, Option<usize>),
    Stop(f64),
    Render(f64, usize),
    Snapshot,
    Restore(Box<Snapshot>),
    Dispose,
    Points {
        base: f64,
        step: usize,
        id: String,
        points: Vec<Point>,
    },
    Scalar {
        base: f64,
        voice: Option<usize>,
        field: u8,
        value: f64,
    },
}
fn step(reader: &mut Reader) -> Result<Option<usize>> {
    let n = reader.u8()?;
    Ok(if n == 255 { None } else { Some(n as usize) })
}
#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "trunc() is integral and rem_euclid(2^32) puts it in 0..2^32"
)]
fn seed(n: f64) -> u32 {
    if n.is_finite() {
        n.trunc().rem_euclid(4294967296.) as u32
    } else {
        0
    }
}
// decode() attaches a cold value to every cold_tag() record, so a command
// record of those tags without one is a decoder bug; it is reported as a
// malformed batch rather than a panic.
fn cold(record: &mut Record) -> Result<Value> {
    record
        .cold
        .take()
        .ok_or_else(|| err(0, "Missing cold payload"))
}
fn command(mut record: Record) -> Result<Command> {
    let mut r = Reader::new(&record.payload);
    Ok(match record.tag {
        1 | 19 => {
            let mut cold = cold(&mut record)?;
            let patch = value::from_value(cold.take("patch")?)?;
            let options: Options = value::from_value(cold.take("options")?)?;
            Command::Create(Box::new(Engine::new(
                patch,
                seed(options.seed.unwrap_or(1.)),
                options.accent_amount.unwrap_or(20.),
                options.from,
            )))
        }
        2 | 20 => Command::Patch(Box::new(value::from_value(
            cold(&mut record)?.take("patch")?,
        )?)),
        3 => {
            let flags = r.u8()?;
            let presence = r.u8()?;
            let values = r.u8()?;
            let voice = r.u8()? as usize;
            let accent = r.f64()?;
            Command::Controls {
                presence,
                values,
                voice: if flags & 2 != 0 { Some(voice) } else { None },
                accent: if flags & 4 != 0 { Some(accent) } else { None },
            }
        }
        4 => Command::Queue(step(&mut r)?),
        5 => Command::Start(r.f64()?, step(&mut r)?),
        8 => Command::Stop(r.f64()?),
        9 => {
            let beat = r.f64()?;
            let budget = r.u32()? as usize;
            if budget > 4096 {
                return Err(err(
                    2,
                    "WASM render budget exceeds 4096; continue in another batch",
                ));
            }
            Command::Render(beat, budget)
        }
        11 => Command::Snapshot,
        12 => Command::Restore(Box::new(value::from_value(
            cold(&mut record)?.take("snapshot")?,
        )?)),
        13 => Command::Dispose,
        18 => {
            let base = r.f64()?;
            let step = r.u8()? as usize;
            let id = ryu_js::Buffer::new().format(r.f64()?).to_owned();
            let n = r.u32()? as usize;
            let mut points = Vec::with_capacity(n);
            for _ in 0..n {
                points.push(Point {
                    time: r.f64()?,
                    value: r.f64()?,
                })
            }
            Command::Points {
                base,
                step,
                id,
                points,
            }
        }
        23 => {
            let mut cold = cold(&mut record)?;
            let base = cold.get("baseRevision")?.number()?;
            Command::Delta {
                base,
                changes: super::patch::changes(cold.take("changes")?)?,
            }
        }
        21 | 22 => Command::Scalar {
            base: r.f64()?,
            voice: step(&mut r)?,
            field: r.u8()?,
            value: r.f64()?,
        },
        _ => {
            return Err(err(
                0,
                "Worker-only command is not accepted by the WASM receiver",
            ))
        }
    })
}
fn record(tag: u16, writer: Writer) -> Record {
    Record {
        tag,
        payload: writer.bytes,
        cold: None,
    }
}
fn cold_record(tag: u16, key: &'static str, value: Value) -> Record {
    Record {
        tag,
        payload: Vec::new(),
        cold: Some(Value::object([(key, value)])),
    }
}
// Snapshots preserve nonfinite continuation fields, but v1 event scalars are finite.
// Reject within the transaction so its state and all earlier commands roll back.
fn event_number(writer: &mut Writer, value: f64) -> Result<()> {
    if !value.is_finite() {
        return Err(err(0, "Nonfinite event number"));
    }
    writer.f64(value)
}
// v1 event records carry their small fields as bytes. Each is bounded by
// the patch or snapshot validator: voice < 4, channel 1..=16, program and cc
// 0..=127, position and step < 64, dot < 16 (and the Step record's four
// voice dots likewise), so each `as u8`/`as u32` is exact.
#[allow(
    clippy::cast_possible_truncation,
    reason = "voice < 4, channel <= 16, program/cc <= 127, position/step < 64, dot < 16, all validated"
)]
fn event_record(event: Event) -> Result<Record> {
    let mut w = Writer::new();
    let tag = match event {
        Event::NoteOn {
            beat,
            voice,
            note,
            velocity,
            channel,
        } => {
            event_number(&mut w, beat)?;
            w.u8(voice as u8)?;
            event_number(&mut w, note)?;
            event_number(&mut w, velocity)?;
            w.u8(channel as u8)?;
            32
        }
        Event::NoteOff {
            beat,
            voice,
            note,
            channel,
        } => {
            event_number(&mut w, beat)?;
            w.u8(voice as u8)?;
            event_number(&mut w, note)?;
            w.u8(channel as u8)?;
            33
        }
        Event::Program {
            beat,
            voice,
            channel,
            program,
        } => {
            event_number(&mut w, beat)?;
            w.u8(voice as u8)?;
            w.u8(channel as u8)?;
            w.u8(program as u8)?;
            34
        }
        Event::Cc {
            beat,
            cc,
            value,
            channel,
            output: _,
            source,
        } => {
            event_number(&mut w, beat)?;
            w.u8(cc as u8)?;
            event_number(&mut w, value)?;
            w.u8(channel as u8)?;
            w.u8(0)?;
            w.u8(match source {
                "step" => 0,
                "modulation" => 1,
                _ => 2,
            })?;
            35
        }
        Event::Step {
            beat,
            position,
            step,
            voice_dots,
        } => {
            event_number(&mut w, beat)?;
            w.u8(position as u8)?;
            w.u8(step as u8)?;
            for dot in voice_dots {
                w.u8(dot as u8)?;
            }
            36
        }
        Event::Dot { beat, voice, dot } => {
            event_number(&mut w, beat)?;
            w.u8(voice as u8)?;
            w.u32(dot as u32)?;
            37
        }
    };
    Ok(record(tag, w))
}
// binary::fixed admits a scalar command only with voice 0..=3 and an
// integral value in the field's range (channel 1..=16, program 0..=127,
// pattern length and maxNotesPerStep 1..=16, size 1..=64), so the usize
// casts are exact and the index is inside the 4-voice patch.
#[allow(
    clippy::indexing_slicing,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_precision_loss,
    reason = "binary::fixed bounds voice to 0..=3 and each value to its field's integer range"
)]
fn scalar(patch: &mut Patch, voice: Option<usize>, field: u8, value: f64) -> f64 {
    if let Some(index) = voice {
        let v = &mut patch.voices[index];
        match field {
            0 => std::mem::replace(&mut v.gate, value),
            1 => std::mem::replace(&mut v.velocity, value),
            2 => std::mem::replace(&mut v.transpose_amt, value),
            3 => {
                let old = v.enabled;
                v.enabled = value != 0.;
                if old {
                    1.
                } else {
                    0.
                }
            }
            4 => std::mem::replace(&mut v.channel, value as usize) as f64,
            5 => std::mem::replace(&mut v.program, value as usize) as f64,
            6 => std::mem::replace(&mut v.pattern_length, value as usize) as f64,
            _ => unreachable!(),
        }
    } else {
        match field {
            2 => std::mem::replace(&mut patch.transpose_amt, value),
            7 => std::mem::replace(&mut patch.size, value as usize) as f64,
            8 => {
                let old = patch.sync_voices;
                patch.sync_voices = value != 0.;
                if old {
                    1.
                } else {
                    0.
                }
            }
            9 => std::mem::replace(&mut patch.max_notes_per_step, value as usize) as f64,
            _ => unreachable!(),
        }
    }
}
enum Undo {
    Changes(u32, Vec<super::patch::Change>),
    Index(u32, Box<Index>),
    Points(u32, usize, usize, Vec<Point>, bool),
    Scalar(u32, Option<usize>, u8, f64),
    Disposed(u32, Box<Engine>),
}
impl Session {
    pub fn binary(&mut self, input: &[u8]) -> Vec<u8> {
        let mut writer = Writer::new();
        self.binary_into(input, &mut writer)
            .expect("Unbounded ABI writer");
        writer.bytes
    }
    pub fn binary_into(&mut self, input: &[u8], writer: &mut Writer) -> Result<()> {
        self.binary_decoded_into(super::decode_session(input), writer)
    }
    #[cfg(test)]
    pub(super) fn binary_decoded(&mut self, packet: Result<Packet>) -> Vec<u8> {
        let mut writer = Writer::new();
        self.binary_decoded_into(packet, &mut writer)
            .expect("Unbounded ABI writer");
        writer.bytes
    }
    fn binary_decoded_into(&mut self, packet: Result<Packet>, writer: &mut Writer) -> Result<()> {
        writer.bytes.clear();
        let packet = match packet {
            Ok(p) => p,
            Err(e) => return error_packet_into(Header::default(), e, None, writer),
        };
        let header = packet.header.clone();
        if header.group != 1 {
            return error_packet_into(header, err(0, "Expected commands"), None, writer);
        }
        if header.sequence != self.binary_sequence + 1. {
            return error_packet_into(header, err(3, "Out-of-order ABI batch"), None, writer);
        }
        // Structurally valid admitted requests consume sequence even on late IO overflow.
        self.binary_sequence = header.sequence;
        let result = packet
            .records
            .into_iter()
            .map(command)
            .collect::<Result<Vec<_>>>()
            .and_then(|commands| {
                self.preflight(&header, &commands)?;
                self.apply_binary_into(&header, commands, writer)
            });
        match result {
            Ok(()) => Ok(()),
            Err(e) if e.io_capacity => {
                writer.bytes.clear();
                Err(e)
            }
            Err(e) => error_packet_into(header, e, None, writer),
        }
    }
    fn preflight(&self, header: &Header, commands: &[Command]) -> Result<()> {
        let mut target = if header.engine < 0. {
            None
        } else {
            // decode() admitted engine as -1 or an integer identity; `as u64`
            // saturates and try_from turns anything past u32 into the error.
            #[allow(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "engine >= 0 here; the saturating cast feeds try_from"
            )]
            let id = header.engine as u64;
            Some(u32::try_from(id).map_err(|_| err(6, "Unknown engine"))?)
        };
        let mut patch = target
            .and_then(|id| self.engines.get(&id))
            .map(|e| &e.index.patch);
        if target.is_some() && patch.is_none() {
            return Err(err(6, "Unknown engine"));
        }
        let mut revision = target
            .and_then(|id| self.revisions.get(&id))
            .copied()
            .unwrap_or(header.revision);
        let mut envelope_ids: HashMap<usize, Vec<String>> = HashMap::new();
        let mut next = self.next;
        let mut records = 1usize;
        for command in commands {
            if let Command::Create(engine) = command {
                next = next
                    .checked_add(1)
                    .ok_or_else(|| err(6, "Engine handles exhausted"))?;
                target = Some(next);
                patch = Some(&engine.index.patch);
                envelope_ids.clear();
                revision = header.revision;
                records += 1;
                continue;
            }
            let (Some(_), Some(p)) = (target, patch) else {
                return Err(err(6, "Unknown or disposed engine"));
            };
            if header.revision < revision {
                return Err(err(4, "Stale ABI revision"));
            }
            match command {
                Command::Patch(p) => {
                    patch = Some(p);
                    envelope_ids.clear();
                    revision = header.revision;
                }
                Command::Points { base, step, id, .. } => {
                    if *base != revision {
                        return Err(err(4, "Delta base revision mismatch"));
                    }
                    if !p.rhythms.is_empty() || !p.presets.is_empty() {
                        return Err(err(4, "Expanded rhythm patch requires full replacement"));
                    }
                    let matches = if let Some(ids) = envelope_ids.get(step) {
                        ids.iter().filter(|own| *own == id).count()
                    } else {
                        p.steps
                            .get(*step)
                            .ok_or_else(|| err(0, "Points step"))?
                            .envelopes
                            .iter()
                            .filter(|e| e.id == *id)
                            .count()
                    };
                    if matches != 1 {
                        return Err(err(4, "Missing or ambiguous envelope"));
                    }
                    revision = header.revision;
                }
                Command::Delta { base, changes } => {
                    if *base != revision {
                        return Err(err(4, "Patch delta base revision mismatch"));
                    }
                    if (!p.rhythms.is_empty() || !p.presets.is_empty())
                        && changes.iter().any(|c| {
                            !matches!(
                                c,
                                super::patch::Change::Root(_) | super::patch::Change::ModOut(..)
                            )
                        })
                    {
                        return Err(err(4, "Derived patch requires full replacement"));
                    }
                    for c in changes {
                        if let super::patch::Change::Envelopes(step, values) = c {
                            envelope_ids
                                .insert(*step, values.iter().map(|e| e.id.clone()).collect());
                        }
                    }
                    revision = header.revision;
                }
                Command::Scalar {
                    base, voice, field, ..
                } => {
                    if *base != revision {
                        return Err(err(4, "Scalar base revision mismatch"));
                    }
                    if voice.is_some()
                        && *field == 6
                        && (!p.rhythms.is_empty() || !p.presets.is_empty())
                    {
                        return Err(err(4, "Pattern length requires derived rhythm refresh"));
                    }
                    revision = header.revision;
                }
                Command::Render(_, budget) => {
                    if header.revision != revision {
                        return Err(err(4, "Render revision mismatch"));
                    }
                    records = records
                        .checked_add(budget * 16 + 1)
                        .ok_or_else(|| err(2, "Result count"))?;
                }
                Command::Snapshot => records += 1,
                Command::Stop(_) => records += 4,
                Command::Dispose => {
                    target = None;
                    patch = None;
                }
                Command::Controls { .. }
                | Command::Queue(_)
                | Command::Start(..)
                | Command::Restore(_) => revision = header.revision,
                Command::Create(_) => unreachable!(),
            }
            if records > super::MAX_RECORDS {
                return Err(err(2, "Batch result reservation limit"));
            }
        }
        Ok(())
    }
    #[cfg(test)]
    fn apply_binary(&mut self, header: &Header, commands: Vec<Command>) -> Result<Vec<u8>> {
        let mut writer = Writer::new();
        self.apply_binary_into(header, commands, &mut writer)?;
        Ok(writer.bytes)
    }
    fn apply_binary_into(
        &mut self,
        header: &Header,
        commands: Vec<Command>,
        writer: &mut Writer,
    ) -> Result<()> {
        let old_next = self.next;
        let mut saved: HashMap<u32, (Snapshot, f64, Option<f64>)> = HashMap::new();
        let mut undo: Vec<Undo> = Vec::new();
        let mut target = if header.engine < 0. {
            None
        } else {
            #[allow(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "preflight() already converted header.engine with u32::try_from"
            )]
            let id = header.engine as u32;
            Some(id)
        };
        let result = (|| {
            let mut output = Vec::new();
            for command in commands {
                if let Command::Create(engine) = command {
                    self.next += 1;
                    let id = self.next;
                    self.engines.insert(id, *engine);
                    self.revisions.insert(id, header.revision);
                    target = Some(id);
                    let mut w = Writer::new();
                    w.f64(id as f64)?;
                    output.push(record(50, w));
                    continue;
                }
                // preflight() rejected the batch unless every command here has
                // a live engine, so these lookups only fail on a logic error.
                let unknown = || err(6, "Unknown or disposed engine");
                let id = target.ok_or_else(unknown)?;
                if id <= old_next && !saved.contains_key(&id) {
                    let e = self.engines.get(&id).ok_or_else(unknown)?;
                    saved.insert(
                        id,
                        (e.state.clone(), e.accent, self.revisions.get(&id).copied()),
                    );
                }
                if let Command::Dispose = command {
                    undo.push(Undo::Disposed(
                        id,
                        Box::new(self.engines.remove(&id).ok_or_else(unknown)?),
                    ));
                    self.revisions.remove(&id);
                    target = None;
                    continue;
                }
                let e = self.engines.get_mut(&id).ok_or_else(unknown)?;
                match command {
                    Command::Patch(patch) => undo.push(Undo::Index(
                        id,
                        Box::new(std::mem::replace(&mut e.index, Index::new(*patch))),
                    )),
                    Command::Controls {
                        presence,
                        values,
                        voice,
                        accent,
                    } => {
                        if presence & 1 != 0 {
                            e.state.actions.hold = values & 1 != 0
                        }
                        if presence & 2 != 0 {
                            e.state.actions.sync = values & 2 != 0
                        }
                        if presence & 4 != 0 {
                            e.state.actions.flip = values & 4 != 0
                        }
                        if presence & 8 != 0 {
                            e.state.actions.transpose = values & 8 != 0
                        }
                        if let Some(v) = voice {
                            e.state.selected_voice = v
                        }
                        if let Some(a) = accent {
                            e.accent = a
                        }
                    }
                    Command::Queue(step) => e.state.runtime.queued = step,
                    Command::Start(beat, from) => e.start(beat, from),
                    Command::Stop(beat) => {
                        for event in e.stop(beat) {
                            output.push(event_record(event)?);
                        }
                    }
                    Command::Render(beat, budget) => {
                        let result = e.render(beat, budget);
                        for event in result.events {
                            output.push(event_record(event)?);
                        }
                        let mut w = Writer::new();
                        w.u8(result.done as u8)?;
                        w.f64(result.beat)?;
                        #[allow(
                            clippy::cast_possible_truncation,
                            reason = "spent <= budget <= 4096 (command())"
                        )]
                        w.u32(result.spent as u32)?;
                        w.u8(0)?;
                        w.f64(0.)?;
                        w.u8(0)?;
                        w.f64(0.)?;
                        output.push(record(41, w));
                    }
                    Command::Snapshot => {
                        output.push(cold_record(42, "snapshot", value::to_value(&e.state)?))
                    }
                    Command::Restore(snapshot) => e.state = *snapshot,
                    // preflight() checked step < 64 and that exactly one
                    // envelope on it has this id.
                    #[allow(
                        clippy::indexing_slicing,
                        reason = "step < 64 = steps.len() = has_points.len(); index came from position()"
                    )]
                    Command::Points {
                        step,
                        id: envelope_id,
                        points,
                        ..
                    } => {
                        let index = e.index.patch.steps[step]
                            .envelopes
                            .iter()
                            .position(|e| e.id == envelope_id)
                            .ok_or_else(|| err(4, "Missing or ambiguous envelope"))?;
                        let old = std::mem::replace(
                            &mut e.index.patch.steps[step].envelopes[index].points,
                            points,
                        );
                        undo.push(Undo::Points(id, step, index, old, e.index.has_points[step]));
                        e.index.has_points[step] = e.index.patch.steps[step]
                            .envelopes
                            .iter()
                            .any(|e| !e.points.is_empty());
                    }
                    Command::Delta { changes, .. } => {
                        let originals = changes
                            .into_iter()
                            .map(|change| super::patch::apply(&mut e.index, change))
                            .collect();
                        undo.push(Undo::Changes(id, originals));
                    }
                    Command::Scalar {
                        voice,
                        field,
                        value,
                        ..
                    } => undo.push(Undo::Scalar(
                        id,
                        voice,
                        field,
                        scalar(&mut e.index.patch, voice, field, value),
                    )),
                    Command::Create(_) | Command::Dispose => unreachable!(),
                }
                self.revisions.insert(id, header.revision);
            }
            if let Some(id) = target {
                let e = self
                    .engines
                    .get(&id)
                    .ok_or_else(|| err(6, "Unknown or disposed engine"))?;
                let mut w = Writer::new();
                #[allow(
                    clippy::cast_possible_truncation,
                    reason = "position < 64 (validation::snapshot, playable steps)"
                )]
                w.u8(e.state.runtime.position as u8)?;
                w.u8(e.state.runtime.started as u8)?;
                w.f64(e.state.runtime.next_seq_beat)?;
                output.push(record(40, w));
            }
            encode_into(
                &Packet {
                    header: Header {
                        group: 2,
                        ..header.clone()
                    },
                    records: output,
                },
                writer,
            )
        })();
        if result.is_err() {
            // Every undo entry names an engine that was live when it was
            // pushed, and a Disposed entry is replayed (re-inserting the
            // engine) before the earlier entries for that engine; a miss
            // here is a logic error, so the rollback panics rather than
            // leaving half-restored state.
            const UNDO: &str = "rollback target engine is present";
            for change in undo.into_iter().rev() {
                match change {
                    Undo::Changes(id, changes) => {
                        let e = self.engines.get_mut(&id).expect(UNDO);
                        for change in changes.into_iter().rev() {
                            super::patch::apply(&mut e.index, change);
                        }
                    }
                    Undo::Index(id, index) => self.engines.get_mut(&id).expect(UNDO).index = *index,
                    #[allow(
                        clippy::indexing_slicing,
                        reason = "step and index were valid when the entry was pushed; later entries are undone first"
                    )]
                    Undo::Points(id, step, index, points, has) => {
                        let e = self.engines.get_mut(&id).expect(UNDO);
                        e.index.patch.steps[step].envelopes[index].points = points;
                        e.index.has_points[step] = has;
                    }
                    Undo::Scalar(id, voice, field, value) => {
                        scalar(
                            &mut self.engines.get_mut(&id).expect(UNDO).index.patch,
                            voice,
                            field,
                            value,
                        );
                    }
                    Undo::Disposed(id, engine) => {
                        self.engines.insert(id, *engine);
                    }
                }
            }
            for (id, (state, accent, revision)) in saved {
                let e = self.engines.get_mut(&id).expect(UNDO);
                e.state = state;
                e.accent = accent;
                if let Some(rev) = revision {
                    self.revisions.insert(id, rev);
                } else {
                    self.revisions.remove(&id);
                }
            }
            self.engines.retain(|id, _| *id <= old_next);
            self.revisions.retain(|id, _| *id <= old_next);
            self.next = old_next;
        }
        result
    }
}

#[cfg(test)]
mod tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    use super::super::{decode, encode};
    use super::*;
    fn patch_value() -> Value {
        let source = include_str!("../../../core/src/binary/fixtures/v1.json");
        for hex in source.lines().filter_map(|line| {
            line.trim()
                .strip_prefix("\"hex\": \"")
                .map(|v| v.trim_end_matches(',').trim_end_matches('"'))
        }) {
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            let packet = decode(&bytes).unwrap();
            for record in packet.records {
                if matches!(record.tag, 1 | 2) {
                    return record.cold.unwrap().take("patch").unwrap();
                }
            }
        }
        panic!("No golden patch")
    }
    fn field<'a>(v: &'a mut Value, key: &str) -> &'a mut Value {
        if let Value::Object(o) = v {
            o.get_mut(&key.encode_utf16().collect::<Vec<_>>()).unwrap()
        } else {
            panic!("object")
        }
    }
    fn at(v: &mut Value, i: usize) -> &mut Value {
        if let Value::Array(a) = v {
            &mut a[i]
        } else {
            panic!("array")
        }
    }
    fn session() -> Session {
        let p: Patch = value::from_value(patch_value()).unwrap();
        let mut s = Session {
            next: 1,
            ..Session::default()
        };
        s.engines.insert(1, Engine::new(p, 123, 20., None));
        s.revisions.insert(1, 0.);
        s
    }
    fn header() -> Header {
        Header {
            group: 1,
            sequence: 1.,
            engine: 1.,
            ..Header::default()
        }
    }
    #[test]
    fn strict_patch_rejects_noncanonical_fields_while_runtime_preserves_fractional_values() {
        for path in [
            vec!["tempo"],
            vec!["transposeAmt"],
            vec!["maxNotesPerStep"],
            vec!["voices", "gate"],
            vec!["voices", "velocity"],
            vec!["steps", "notes"],
            vec!["modOuts", "min"],
            vec!["modOuts", "smoothing"],
        ] {
            let mut p = patch_value();
            let target = if path.len() == 1 {
                field(&mut p, path[0])
            } else {
                field(at(field(&mut p, path[0]), 0), path[1])
            };
            if path[1.min(path.len() - 1)] == "notes" {
                *target = Value::Array(vec![Value::Number(128.)]);
            } else {
                *target = Value::Number(999.);
            }
            assert!(
                super::super::validation::patch(&p, true).is_err(),
                "{path:?}"
            );
        }
        let mut p = patch_value();
        *field(at(field(&mut p, "voices"), 0), "velocity") = Value::Number(63.5);
        assert!(super::super::validation::patch(&p, false).is_ok());
    }
    #[test]
    fn malformed_snapshot_shuffle_order_is_rejected_before_it_can_index_notes() {
        let s = session();
        let mut v = value::to_value(&s.engines[&1].state).unwrap();
        let cursor = Value::object([
            ("index", Value::Number(0.)),
            ("forward", Value::Bool(true)),
            ("longStep", Value::Bool(false)),
            ("lastIndex", Value::Null),
            ("lastNote", Value::Null),
            ("order", Value::Array(vec![Value::Number(15.)])),
        ]);
        *field(at(field(field(&mut v, "runtime"), "voices"), 0), "cursor") = cursor;
        assert!(super::super::validation::snapshot(&v).is_err());
    }
    #[test]
    fn semantic_preflight_rejects_later_delta_without_mutation_or_patch_copy() {
        let s = session();
        let ptr = s.engines[&1].index.patch.steps.as_ptr();
        let commands = vec![
            Command::Controls {
                presence: 1,
                values: 1,
                voice: None,
                accent: None,
            },
            Command::Points {
                base: 0.,
                step: 0,
                id: "missing".into(),
                points: vec![],
            },
        ];
        assert!(s.preflight(&header(), &commands).is_err());
        assert!(!s.engines[&1].state.actions.hold);
        assert_eq!(ptr, s.engines[&1].index.patch.steps.as_ptr());
    }
    #[test]
    fn serialization_failure_rolls_back_state_scalar_and_index_without_cloning_patch() {
        let mut s = session();
        let ptr = s.engines[&1].index.patch.steps.as_ptr();
        let old = s.engines[&1].index.patch.transpose_amt;
        s.engines.get_mut(&1).unwrap().state.runtime.envelope = Some(EnvelopeRuntime {
            step: 0,
            start_beat: 0.,
            length_beats: 1.,
            next_beat: 0.,
            sent: [("x".repeat(2 * 1024 * 1024), 0.)].into_iter().collect(),
        });
        let commands = vec![
            Command::Controls {
                presence: 1,
                values: 1,
                voice: None,
                accent: Some(99.),
            },
            Command::Scalar {
                base: 0.,
                voice: None,
                field: 2,
                value: 12.,
            },
            Command::Snapshot,
        ];
        assert!(s.apply_binary(&header(), commands).is_err());
        assert!(!s.engines[&1].state.actions.hold);
        assert_eq!(s.engines[&1].accent, 20.);
        assert_eq!(old, s.engines[&1].index.patch.transpose_amt);
        assert_eq!(ptr, s.engines[&1].index.patch.steps.as_ptr());
        assert_eq!(s.revisions[&1], 0.);
    }
    #[test]
    fn malformed_tail_and_worker_only_command_reject_entire_batch() {
        let mut s = session();
        let mut w = Writer::new();
        w.u8(1).unwrap();
        w.u8(1).unwrap();
        w.u8(1).unwrap();
        w.u8(0).unwrap();
        w.f64(0.).unwrap();
        let packet = Packet {
            header: header(),
            records: vec![record(3, w), record(6, Writer::new())],
        };
        let mut bytes = encode(&packet).unwrap();
        let result = decode(&s.binary(&bytes)).unwrap();
        assert_eq!(result.header.group, 3);
        assert!(!s.engines[&1].state.actions.hold);
        bytes[56] = 1;
        let result = decode(&s.binary(&bytes)).unwrap();
        assert_eq!(result.header.group, 3);
        assert!(!s.engines[&1].state.actions.hold);
    }

    #[test]
    fn changed_schema_rejects_unknown_keys_indices_and_noncanonical_fields_before_mutation() {
        let cases = [
            Value::object([
                ("kind", Value::String("voice".encode_utf16().collect())),
                ("index", Value::Number(4.)),
                ("fields", Value::object([("gate", Value::Number(0.5))])),
            ]),
            Value::object([
                ("kind", Value::String("voice".encode_utf16().collect())),
                ("index", Value::Number(0.)),
                ("fields", Value::object([("gate", Value::Number(9.))])),
            ]),
            Value::object([
                ("kind", Value::String("root".encode_utf16().collect())),
                ("fields", Value::object([("bogus", Value::Number(1.))])),
            ]),
            Value::object([
                ("kind", Value::String("root".encode_utf16().collect())),
                (
                    "fields",
                    Value::object([(
                        "scale",
                        Value::object([
                            ("tonic", Value::Number(0.)),
                            ("name", Value::String("x".encode_utf16().collect())),
                            ("fit", Value::String("up".encode_utf16().collect())),
                            ("steps", Value::Array(vec![Value::Number(7.)])),
                        ]),
                    )]),
                ),
            ]),
            Value::object([
                ("kind", Value::String("root".encode_utf16().collect())),
                ("extra", Value::Bool(true)),
                ("fields", Value::object([("tempo", Value::Number(120.))])),
            ]),
        ];
        for change in cases {
            let value = Value::object([
                ("baseRevision", Value::Number(0.)),
                ("changes", Value::Array(vec![change])),
            ]);
            assert!(super::super::validation::delta(&value).is_err());
        }
    }
    #[test]
    fn targeted_replacements_preflight_against_projected_ids_and_rollback_storage_on_output_failure(
    ) {
        use super::super::patch::{Change, StepFields, VoiceFields};
        let mut s = session();
        let ptr = s.engines[&1].index.patch.steps.as_ptr();
        let old_envelopes = s.engines[&1].index.patch.steps[0].envelopes.as_ptr();
        let replacements = || {
            vec![Change::Envelopes(
                0,
                vec![Envelope {
                    id: "-1e+100".into(),
                    cc: 75,
                    channel: 2,
                    shape: None,
                    points: vec![],
                }],
            )]
        };
        let valid = vec![
            Command::Delta {
                base: 0.,
                changes: replacements(),
            },
            Command::Points {
                base: 0.,
                step: 0,
                id: "-1e+100".into(),
                points: vec![],
            },
        ];
        assert!(s.preflight(&header(), &valid).is_ok());
        let invalid = vec![
            Command::Delta {
                base: 0.,
                changes: replacements(),
            },
            Command::Points {
                base: 0.,
                step: 0,
                id: "-1".into(),
                points: vec![],
            },
        ];
        assert!(s.preflight(&header(), &invalid).is_err());
        let voice = VoiceFields {
            pace: Some("16th".into()),
            ..Default::default()
        };
        let step = StepFields {
            notes: Some(vec![67.]),
            ..Default::default()
        };
        let old_pace = s.engines[&1].index.patch.voices[0].pace.clone();
        let old_notes = s.engines[&1].index.patch.steps[0].notes.clone();
        s.engines.get_mut(&1).unwrap().state.runtime.voices[0].active_note = Some(ActiveNote {
            note: f64::NAN,
            channel: 1,
            off_beat: 1.,
        });
        let mut changes = replacements();
        changes.push(Change::Voice(0, Box::new(voice)));
        changes.push(Change::Step(0, step));
        assert!(s
            .apply_binary(
                &header(),
                vec![Command::Delta { base: 0., changes }, Command::Stop(0.)]
            )
            .is_err());
        assert_eq!(ptr, s.engines[&1].index.patch.steps.as_ptr());
        assert_eq!(
            old_envelopes,
            s.engines[&1].index.patch.steps[0].envelopes.as_ptr()
        );
        assert_eq!(old_pace, s.engines[&1].index.patch.voices[0].pace);
        assert_eq!(old_notes, s.engines[&1].index.patch.steps[0].notes);
        assert!(s.engines[&1].state.runtime.voices[0]
            .active_note
            .as_ref()
            .unwrap()
            .note
            .is_nan());
    }
    #[test]
    fn late_reserved_writer_overflow_rolls_back_state_and_consumes_admitted_sequence() {
        let mut s = session();
        let before = value::to_value(&s.engines[&1].state).unwrap();
        let mut controls = Writer::new();
        for n in [1, 1, 1, 0] {
            controls.u8(n).unwrap();
        }
        controls.f64(0.).unwrap();
        let bytes = encode(&Packet {
            header: header(),
            records: vec![
                record(3, controls),
                record(11, Writer::new()),
                record(11, Writer::new()),
            ],
        })
        .unwrap();
        let mut complete = session();
        let expected = complete.binary(&bytes);
        let mut storage = Vec::with_capacity(expected.len() - 1);
        let capacity = storage.capacity();
        storage.clear();
        let mut writer = Writer::bounded(storage, expected.len() - 1);
        assert!(s.binary_into(&bytes, &mut writer).unwrap_err().io_capacity);
        assert!(writer.bytes.is_empty());
        assert_eq!(writer.bytes.capacity(), capacity);
        assert_eq!(s.binary_sequence, 1.);
        assert_eq!(
            format!("{:?}", value::to_value(&s.engines[&1].state).unwrap()),
            format!("{before:?}")
        );
        assert_eq!(s.revisions[&1], 0.);
        let mut writer = Writer::bounded(Vec::with_capacity(expected.len()), expected.len());
        let mut exact = session();
        exact.binary_into(&bytes, &mut writer).unwrap();
        assert_eq!(writer.bytes, expected);
        assert!(exact.engines[&1].state.actions.hold);
        // A refused late writer consumes sequence; retrying the same request is rejected.
        let result = decode(&s.binary(&bytes)).unwrap();
        assert_eq!(result.header.group, 3);
    }
    #[test]
    fn actual_record_limit_failure_rolls_back_dense_envelope_render_before_commit() {
        let mut s = session();
        s.engines.get_mut(&1).unwrap().index.patch.steps[0].envelopes = (0
            ..super::super::MAX_RECORDS)
            .map(|id| Envelope {
                id: id.to_string(),
                cc: 74,
                channel: 1,
                shape: None,
                points: vec![Point {
                    time: 0.,
                    value: 64.,
                }],
            })
            .collect();
        s.engines.get_mut(&1).unwrap().index.has_points[0] = true;
        let before = format!("{:?}", value::to_value(&s.engines[&1].state).unwrap());
        let mut writer = Writer::bounded(Vec::with_capacity(6 * 1024 * 1024), 6 * 1024 * 1024);
        let error = s
            .apply_binary_into(
                &header(),
                vec![
                    Command::Controls {
                        presence: 1,
                        values: 1,
                        voice: None,
                        accent: None,
                    },
                    Command::Start(0., Some(0)),
                    Command::Render(0., 1),
                ],
                &mut writer,
            )
            .unwrap_err();
        assert_eq!(error.message, "Response record limit");
        assert!(!error.io_capacity);
        assert_eq!(
            before,
            format!("{:?}", value::to_value(&s.engines[&1].state).unwrap())
        );
        assert_eq!(s.revisions[&1], 0.);
        assert!(writer.bytes.is_empty());
    }
}
