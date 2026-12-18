// Binary command session: decodes a group-1 batch into Commands (decode
// does that once, in `command`/`cold_command`), preflights every handle,
// revision and result reservation, then applies the batch inside a rollback
// transaction while streaming the group-2 result straight into the bounded
// writer. No result record is built in a side buffer: events, the rendered
// status, the engine status and snapshots are framed by Writer::begin_record
// / end_record, and the record count is back-patched at the end.
//
// Section map:
//   === Command decoding ===        command, cold_command, admit
//   === Result streaming ===        Output, event_record
//   === Scalar apply and undo ===   scalar, Undo, unit_records
//   === Session: admit, preflight, apply ===
//   === Tests ===
use super::{
    code, err, error_packet_into, group, scalar_field,
    stream::Snapshots,
    tag,
    value::{self, Value},
    Batch, Budget, Decoded, Header, Reader, Result, Writer, MAX_RECORDS,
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
pub(super) enum Command {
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
    /// A structurally valid record the WASM receiver does not serve
    /// (tags 6, 7, 10, 14, 15, 16, 17); `admit` rejects the batch.
    WorkerOnly,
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
// === Command decoding ===
/// Decodes one group-1 fixed record into its command, validating the fields
/// as it reads them. Structural only: `admit` judges what the batch means.
pub(super) fn command(tag: u16, r: &mut Reader, b: &mut Budget) -> Result<Command> {
    use tag::*;
    Ok(match tag {
        CONTROLS => {
            let (presence, values, voice, accent) = super::controls_record(r)?;
            Command::Controls {
                presence,
                values,
                voice,
                accent,
            }
        }
        QUEUE => Command::Queue(super::step_null(r)?),
        START => Command::Start(super::double(r, true)?, super::step_null(r)?),
        PAUSE | RESUME | CANCEL => Command::WorkerOnly,
        STOP => Command::Stop(super::double(r, true)?),
        RENDER => Command::Render(super::double(r, false)?, r.u32()? as usize),
        WINDOW => {
            for _ in 0..3 {
                super::double(r, true)?;
            }
            if super::double(r, true)? <= 0. || super::double(r, true)? < 0. {
                return Err(err(code::MALFORMED, "Invalid window"));
            }
            r.u32()?;
            Command::WorkerOnly
        }
        SNAPSHOT => Command::Snapshot,
        DISPOSE => Command::Dispose,
        CONTINUE => {
            r.u32()?;
            Command::WorkerOnly
        }
        ENVELOPE_POINTS => {
            let (base, step, id, points) = super::points_record(r, b)?;
            Command::Points {
                base,
                step,
                id: ryu_js::Buffer::new().format(id).to_owned(),
                points,
            }
        }
        SCALAR_PATCH | SAVED_SCALAR_PATCH => {
            let (base, voice, field, value) = super::scalar_record(tag, r)?;
            Command::Scalar {
                base,
                voice,
                field,
                value,
            }
        }
        _ => return Err(err(code::MALFORMED, "Unknown fixed record")),
    })
}
/// Types a validated cold value (validation::cold passed) into its command.
fn cold_command(tag: u16, mut cold: Value) -> Result<Command> {
    use tag::*;
    Ok(match tag {
        CREATE | RUNTIME_CREATE => {
            let patch = value::from_value(cold.take("patch")?)?;
            let options: Options = value::from_value(cold.take("options")?)?;
            Command::Create(Box::new(Engine::new(
                patch,
                seed(options.seed.unwrap_or(1.)),
                options.accent_amount.unwrap_or(20.),
                options.from,
            )))
        }
        PATCH | RUNTIME_PATCH => Command::Patch(Box::new(value::from_value(cold.take("patch")?)?)),
        RESTORE => Command::Restore(Box::new(value::from_value(cold.take("snapshot")?)?)),
        PATCH_DELTA => {
            let base = cold.get("baseRevision")?.number()?;
            Command::Delta {
                base,
                changes: super::patch::changes(cold.take("changes")?)?,
            }
        }
        PREVIEW | EXPORT => Command::WorkerOnly,
        _ => return Err(err(code::MALFORMED, "Unknown cold tag")),
    })
}
/// Semantic admission of a structurally decoded batch, before preflight:
/// the WASM receiver serves no worker-only command and caps a render at
/// 4096 work units (the per-unit result bound in `preflight` assumes it).
fn admit(commands: &[Command]) -> Result<()> {
    for command in commands {
        match command {
            Command::WorkerOnly => {
                return Err(err(
                    0,
                    "Worker-only command is not accepted by the WASM receiver",
                ))
            }
            Command::Render(_, budget) if *budget > 4096 => {
                return Err(err(
                    2,
                    "WASM render budget exceeds 4096; continue in another batch",
                ))
            }
            _ => {}
        }
    }
    Ok(())
}
// === Result streaming ===
/// The streamed group-2 result: counts records as they open so the
/// 131072-record limit stops a render at the first record past it, not
/// after the whole batch has been rendered.
struct Output<'a> {
    w: &'a mut Writer,
    count: usize,
    // The result's value budget: one unit per record opened plus one per
    // snapshot node (stream::Snapshots charges it), so the MAX_ITEMS cap
    // spans the whole message as the whole-packet encoder's
    // `Budget(records.len())` did, not one snapshot at a time.
    budget: Budget,
}
impl Output<'_> {
    fn begin(&mut self, tag: u16) -> Result<usize> {
        if self.count >= MAX_RECORDS {
            return Err(err(code::LIMIT, "Response record limit"));
        }
        self.count += 1;
        self.budget.take(1)?;
        self.w.begin_record(tag)
    }
    fn end(&mut self, start: usize) -> Result<()> {
        self.w.end_record(start)
    }
}
// Snapshots preserve nonfinite continuation fields, but v1 event scalars are finite.
// Reject within the transaction so its state and all earlier commands roll back.
fn event_number(writer: &mut Writer, value: f64) -> Result<()> {
    if !value.is_finite() {
        return Err(err(code::MALFORMED, "Nonfinite event number"));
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
fn event_record(out: &mut Output, event: &Event) -> Result<()> {
    let tag = match event {
        Event::NoteOn { .. } => tag::NOTE_ON,
        Event::NoteOff { .. } => tag::NOTE_OFF,
        Event::Program { .. } => tag::PROGRAM,
        Event::Cc { .. } => tag::CC,
        Event::Step { .. } => tag::STEP,
        Event::Dot { .. } => tag::DOT,
    };
    let start = out.begin(tag)?;
    let w = &mut *out.w;
    match event {
        Event::NoteOn {
            beat,
            voice,
            note,
            velocity,
            channel,
        } => {
            event_number(w, *beat)?;
            w.u8(*voice as u8)?;
            event_number(w, *note)?;
            event_number(w, *velocity)?;
            w.u8(*channel as u8)?;
        }
        Event::NoteOff {
            beat,
            voice,
            note,
            channel,
        } => {
            event_number(w, *beat)?;
            w.u8(*voice as u8)?;
            event_number(w, *note)?;
            w.u8(*channel as u8)?;
        }
        Event::Program {
            beat,
            voice,
            channel,
            program,
        } => {
            event_number(w, *beat)?;
            w.u8(*voice as u8)?;
            w.u8(*channel as u8)?;
            w.u8(*program as u8)?;
        }
        Event::Cc {
            beat,
            cc,
            value,
            channel,
            output: _,
            source,
        } => {
            event_number(w, *beat)?;
            w.u8(*cc as u8)?;
            event_number(w, *value)?;
            w.u8(*channel as u8)?;
            w.u8(0)?;
            w.u8(match *source {
                "step" => 0,
                "modulation" => 1,
                _ => 2,
            })?;
        }
        Event::Step {
            beat,
            position,
            step,
            voice_dots,
        } => {
            event_number(w, *beat)?;
            w.u8(*position as u8)?;
            w.u8(*step as u8)?;
            for dot in voice_dots.iter() {
                w.u8(*dot as u8)?;
            }
        }
        Event::Dot { beat, voice, dot } => {
            event_number(w, *beat)?;
            w.u8(*voice as u8)?;
            w.u32(*dot as u32)?;
        }
    }
    out.end(start)
}
// === Scalar apply and undo ===
// binary::scalar_record admits a scalar command only with voice 0..=3 and an
// integral value in the field's range (channel 1..=16, program 0..=127,
// pattern length and maxNotesPerStep 1..=16, size 1..=64), so the usize
// casts are exact and the index is inside the 4-voice patch.
#[allow(
    clippy::indexing_slicing,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_precision_loss,
    reason = "binary::scalar_record bounds voice to 0..=3 and each value to its field's integer range"
)]
fn scalar(patch: &mut Patch, voice: Option<usize>, field: u8, value: f64) -> f64 {
    use scalar_field::*;
    if let Some(index) = voice {
        let v = &mut patch.voices[index];
        match field {
            GATE => std::mem::replace(&mut v.gate, value),
            VELOCITY => std::mem::replace(&mut v.velocity, value),
            TRANSPOSE_AMT => std::mem::replace(&mut v.transpose_amt, value),
            ENABLED => {
                let old = v.enabled;
                v.enabled = value != 0.;
                if old {
                    1.
                } else {
                    0.
                }
            }
            CHANNEL => std::mem::replace(&mut v.channel, value as usize) as f64,
            PROGRAM => std::mem::replace(&mut v.program, value as usize) as f64,
            PATTERN_LENGTH => std::mem::replace(&mut v.pattern_length, value as usize) as f64,
            _ => unreachable!(),
        }
    } else {
        match field {
            TRANSPOSE_AMT => std::mem::replace(&mut patch.transpose_amt, value),
            SIZE => std::mem::replace(&mut patch.size, value as usize) as f64,
            SYNC_VOICES => {
                let old = patch.sync_voices;
                patch.sync_voices = value != 0.;
                if old {
                    1.
                } else {
                    0.
                }
            }
            MAX_NOTES_PER_STEP => {
                std::mem::replace(&mut patch.max_notes_per_step, value as usize) as f64
            }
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
// === Session: admit, preflight, apply ===
/// Per render work unit, the most records one tick can emit over the
/// largest step-envelope count N of the projected patch (BINARY_ABI.md):
/// a sequence tick N+4, an envelope tick N, a voice tick 11 (ratchet <= 4),
/// a note-off tick 1. The reservation is budget * max(N+4, 11) + 1 for the
/// rendered record, so it is a true bound; `Output::begin` still rejects an
/// actual result past MAX_RECORDS inside the rollback.
/// `crate::instance` sizes its caller-provided event buffers with the same
/// bound (#423), so a change here changes the native capacity contract too.
pub(crate) fn unit_records(envelopes: usize) -> usize {
    (envelopes + 4).max(11)
}
/// A standalone patch or snapshot, decoded off the process thread for
/// `crate::instance` (#423).
pub(crate) enum State {
    Patch(Box<Patch>),
    Snapshot(Box<Snapshot>),
}
/// Decodes a group-1 message whose only record is `patch` (2, strict saved
/// patch), `runtimePatch` (20, with the core's derived rhythms) or `restore`
/// (12), through the same `decode_session` -> `validation::cold` ->
/// `cold_command` pipeline the session applies, so a native instance admits
/// exactly what the WASM receiver admits. The header's sequence, revision,
/// run, job and engine fields are ignored: a native instance has no batch
/// sequence, and its caller owns revisions.
pub(crate) fn state(input: &[u8]) -> Result<State> {
    let (header, records) = super::decode_session(input)?;
    if header.group != group::COMMANDS {
        return Err(err(code::MALFORMED, "Expected commands"));
    }
    let mut records = records.into_iter();
    let (Some(Decoded::Cold(tag, value)), None) = (records.next(), records.next()) else {
        return Err(err(
            code::MALFORMED,
            "Expected exactly one patch, runtimePatch or restore record",
        ));
    };
    if !matches!(tag, tag::PATCH | tag::RUNTIME_PATCH | tag::RESTORE) {
        return Err(err(
            code::MALFORMED,
            "Expected exactly one patch, runtimePatch or restore record",
        ));
    }
    match cold_command(tag, value)? {
        Command::Patch(patch) => Ok(State::Patch(patch)),
        Command::Restore(snapshot) => Ok(State::Snapshot(snapshot)),
        _ => Err(err(code::INTERNAL, "Unexpected state command")),
    }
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
    /// Test oracle: runs a generically decoded packet through the session,
    /// converting each record with the same `command`/`cold_command` the
    /// production decoder uses.
    #[cfg(test)]
    pub(super) fn binary_decoded(&mut self, input: &[u8]) -> Vec<u8> {
        let batch = super::decode(input).and_then(|packet| {
            let mut budget = Budget(packet.records.len());
            let records = packet
                .records
                .into_iter()
                .map(|record| match record.cold {
                    Some(cold) => Ok(Decoded::Cold(record.tag, cold)),
                    None => {
                        let mut r = Reader::new(&record.payload);
                        let command = command(record.tag, &mut r, &mut budget)?;
                        r.end()?;
                        Ok(Decoded::Command(command))
                    }
                })
                .collect::<Result<Vec<_>>>()?;
            Ok((packet.header, records))
        });
        let mut writer = Writer::new();
        self.binary_decoded_into(batch, &mut writer)
            .expect("Unbounded ABI writer");
        writer.bytes
    }
    fn binary_decoded_into(&mut self, batch: Result<Batch>, writer: &mut Writer) -> Result<()> {
        writer.bytes.clear();
        let (header, records) = match batch {
            Ok(b) => b,
            Err(e) => return error_packet_into(Header::default(), e, None, writer),
        };
        if header.group != group::COMMANDS {
            return error_packet_into(
                header,
                err(code::MALFORMED, "Expected commands"),
                None,
                writer,
            );
        }
        if header.sequence != self.binary_sequence + 1. {
            return error_packet_into(
                header,
                err(code::SEQUENCE, "Out-of-order ABI batch"),
                None,
                writer,
            );
        }
        // Structurally valid admitted requests consume sequence, whether
        // admission or preflight then rejects them or the reserved output
        // overflows late.
        self.binary_sequence = header.sequence;
        let result = records
            .into_iter()
            .map(|record| match record {
                Decoded::Command(command) => Ok(command),
                Decoded::Cold(tag, value) => cold_command(tag, value),
            })
            .collect::<Result<Vec<_>>>()
            .and_then(|commands| {
                admit(&commands)?;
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
            Some(u32::try_from(id).map_err(|_| err(code::ENGINE, "Unknown engine"))?)
        };
        let mut patch = target
            .and_then(|id| self.engines.get(&id))
            .map(|e| &e.index.patch);
        if target.is_some() && patch.is_none() {
            return Err(err(code::ENGINE, "Unknown engine"));
        }
        let mut revision = target
            .and_then(|id| self.revisions.get(&id))
            .copied()
            .unwrap_or(header.revision);
        // Envelope replacements this batch has projected onto `patch`, by step.
        let mut envelope_ids: HashMap<usize, Vec<String>> = HashMap::new();
        let mut next = self.next;
        let mut records = 1usize;
        for command in commands {
            if let Command::Create(engine) = command {
                next = next
                    .checked_add(1)
                    .ok_or_else(|| err(code::ENGINE, "Engine handles exhausted"))?;
                target = Some(next);
                patch = Some(&engine.index.patch);
                envelope_ids.clear();
                revision = header.revision;
                records += 1;
                continue;
            }
            let (Some(_), Some(p)) = (target, patch) else {
                return Err(err(code::ENGINE, "Unknown or disposed engine"));
            };
            if header.revision < revision {
                return Err(err(code::REVISION, "Stale ABI revision"));
            }
            match command {
                Command::Patch(p) => {
                    patch = Some(p);
                    envelope_ids.clear();
                    revision = header.revision;
                }
                Command::Points { base, step, id, .. } => {
                    if *base != revision {
                        return Err(err(code::REVISION, "Delta base revision mismatch"));
                    }
                    if !p.rhythms.is_empty() || !p.presets.is_empty() {
                        return Err(err(
                            code::REVISION,
                            "Expanded rhythm patch requires full replacement",
                        ));
                    }
                    let matches = if let Some(ids) = envelope_ids.get(step) {
                        ids.iter().filter(|own| *own == id).count()
                    } else {
                        p.steps
                            .get(*step)
                            .ok_or_else(|| err(code::MALFORMED, "Points step"))?
                            .envelopes
                            .iter()
                            .filter(|e| e.id == *id)
                            .count()
                    };
                    if matches != 1 {
                        return Err(err(code::REVISION, "Missing or ambiguous envelope"));
                    }
                    revision = header.revision;
                }
                Command::Delta { base, changes } => {
                    if *base != revision {
                        return Err(err(code::REVISION, "Patch delta base revision mismatch"));
                    }
                    if (!p.rhythms.is_empty() || !p.presets.is_empty())
                        && changes.iter().any(|c| {
                            !matches!(
                                c,
                                super::patch::Change::Root(_) | super::patch::Change::ModOut(..)
                            )
                        })
                    {
                        return Err(err(
                            code::REVISION,
                            "Derived patch requires full replacement",
                        ));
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
                        return Err(err(code::REVISION, "Scalar base revision mismatch"));
                    }
                    if voice.is_some()
                        && *field == scalar_field::PATTERN_LENGTH
                        && (!p.rhythms.is_empty() || !p.presets.is_empty())
                    {
                        return Err(err(
                            code::REVISION,
                            "Pattern length requires derived rhythm refresh",
                        ));
                    }
                    revision = header.revision;
                }
                Command::Render(_, budget) => {
                    if header.revision != revision {
                        return Err(err(code::REVISION, "Render revision mismatch"));
                    }
                    // N over the projected patch: a replaced step counts its
                    // replacement list, every other step its resident envelopes.
                    let envelopes = p
                        .steps
                        .iter()
                        .enumerate()
                        .map(|(step, s)| {
                            envelope_ids.get(&step).map_or(s.envelopes.len(), Vec::len)
                        })
                        .max()
                        .unwrap_or(0);
                    records = budget
                        .checked_mul(unit_records(envelopes))
                        .and_then(|n| n.checked_add(1))
                        .and_then(|n| records.checked_add(n))
                        .ok_or_else(|| err(code::LIMIT, "Result count"))?;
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
                Command::Create(_) | Command::WorkerOnly => unreachable!(),
            }
            if records > MAX_RECORDS {
                return Err(err(code::LIMIT, "Batch result reservation limit"));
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
    #[allow(
        clippy::cast_possible_truncation,
        reason = "spent <= budget <= 4096 (admit()); position < 64 (validation::snapshot)"
    )]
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
        writer.bytes.clear();
        let mut out = Output {
            w: writer,
            count: 0,
            budget: Budget(0),
        };
        let events = &mut self.events;
        let result = (|| {
            out.w.header(header, group::RESULTS)?;
            for command in commands {
                if let Command::Create(engine) = command {
                    self.next += 1;
                    let id = self.next;
                    self.engines.insert(id, *engine);
                    self.revisions.insert(id, header.revision);
                    target = Some(id);
                    let start = out.begin(tag::CREATED)?;
                    out.w.f64(id as f64)?;
                    out.end(start)?;
                    continue;
                }
                // preflight() rejected the batch unless every command here has
                // a live engine, so these lookups only fail on a logic error.
                let unknown = || err(code::ENGINE, "Unknown or disposed engine");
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
                        events.clear();
                        e.stop_into(beat, events);
                        for event in events.iter() {
                            event_record(&mut out, event)?;
                        }
                    }
                    Command::Render(beat, budget) => {
                        events.clear();
                        let rendered = e.render_into(beat, budget, events);
                        for event in events.iter() {
                            event_record(&mut out, event)?;
                        }
                        let start = out.begin(tag::RENDERED)?;
                        out.w.u8(rendered.done as u8)?;
                        out.w.f64(rendered.beat)?;
                        out.w.u32(rendered.spent as u32)?;
                        out.w.u8(0)?;
                        out.w.f64(0.)?;
                        out.w.u8(0)?;
                        out.w.f64(0.)?;
                        out.end(start)?;
                    }
                    Command::Snapshot => {
                        let start = out.begin(tag::SNAPSHOT_RESULT)?;
                        Snapshots::new(out.w, &mut out.budget).record("snapshot", &e.state)?;
                        out.end(start)?;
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
                            .ok_or_else(|| err(code::REVISION, "Missing or ambiguous envelope"))?;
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
                    Command::Create(_) | Command::Dispose | Command::WorkerOnly => {
                        unreachable!()
                    }
                }
                self.revisions.insert(id, header.revision);
            }
            if let Some(id) = target {
                let e = self
                    .engines
                    .get(&id)
                    .ok_or_else(|| err(code::ENGINE, "Unknown or disposed engine"))?;
                let start = out.begin(tag::STATUS)?;
                out.w.u8(e.state.runtime.position as u8)?;
                out.w.u8(e.state.runtime.started as u8)?;
                out.w.f64(e.state.runtime.next_seq_beat)?;
                out.end(start)?;
            }
            out.w.finish(out.count)
        })();
        if result.is_err() {
            out.w.bytes.clear();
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

// === Tests ===
#[cfg(test)]
mod tests {
    #![allow(
        clippy::unwrap_used,
        clippy::indexing_slicing,
        reason = "test code: a panic is the failure"
    )]
    use super::super::{decode, encode, Packet, Record};
    use super::*;
    fn record(tag: u16, writer: Writer) -> Record {
        Record {
            tag,
            payload: writer.bytes,
            cold: None,
        }
    }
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
    fn binary_rejects_retired_sequencer_modulation_targets_before_creating_engines() {
        let mut accepted = vec![];
        for tag in [tag::CREATE, tag::RUNTIME_CREATE] {
            for setting in [
                "tonic",
                "scale",
                "transposeFit",
                "size",
                "direction",
                "loop",
                "transposeAmt",
            ] {
                let mut patch = patch_value();
                *field(&mut patch, "modulations") = Value::Array(vec![Value::object([
                    (
                        "target",
                        Value::object([
                            ("kind", Value::String("sequencer".encode_utf16().collect())),
                            ("setting", Value::String(setting.encode_utf16().collect())),
                        ]),
                    ),
                    ("cc", Value::Number(20.)),
                    ("from", Value::Null),
                    ("to", Value::Null),
                ])]);
                let bytes = encode(&Packet {
                    header: Header {
                        engine: -1.,
                        ..header()
                    },
                    records: vec![Record {
                        tag,
                        payload: vec![],
                        cold: Some(Value::object([
                            ("patch", patch),
                            ("options", Value::object([])),
                        ])),
                    }],
                })
                .unwrap();
                let mut session = Session::default();
                let reply = decode(&session.binary(&bytes)).unwrap();
                if reply.header.group != group::ERROR || !session.engines.is_empty() {
                    accepted.push((tag, setting));
                }
            }
        }
        assert!(
            accepted.is_empty(),
            "Retired targets accepted: {accepted:?}"
        );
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
    /// Every row of the shared malformed fixture (#371) must come back as a
    /// group-3 packet with the row's code, consume no sequence and leave
    /// every engine as it was; the TS decoder and the compiled WASM are held
    /// to the same table (golden.test.ts, binaryAbi.test.ts).
    #[test]
    fn malformed_vectors_are_refused_with_the_shared_code() {
        let fixture: serde_json::Value = serde_json::from_str(include_str!(
            "../../../core/src/binary/fixtures/malformed-v1.json"
        ))
        .unwrap();
        let codes = [
            "malformed",
            "version",
            "limit",
            "sequence",
            "revision",
            "stale",
            "engine",
            "cancelled",
            "internal",
        ];
        let mut s = session();
        s.binary_sequence = 7.;
        let before = serde_json::to_string(&s.engines[&1].state).unwrap();
        let rows = fixture["vectors"].as_array().unwrap();
        assert!(rows.len() >= 20);
        for row in rows {
            let name = row["name"].as_str().unwrap();
            let hex = row["hex"].as_str().unwrap();
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            let want = codes
                .iter()
                .position(|c| *c == row["code"].as_str().unwrap())
                .unwrap();
            let reply = decode(&s.binary(&bytes)).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(reply.header.group, group::ERROR, "{name}: group");
            assert_eq!(reply.header.sequence, 0., "{name}: default header");
            assert_eq!(reply.records.len(), 1, "{name}: one error record");
            assert_eq!(reply.records[0].tag, tag::ERROR, "{name}: tag");
            assert_eq!(
                reply.records[0].payload[0] as usize, want,
                "{name}: code {} expected",
                codes[want]
            );
            assert_eq!(s.binary_sequence, 7., "{name}: sequence consumed");
            assert_eq!(s.engines.len(), 1, "{name}: engine set changed");
            assert_eq!(
                serde_json::to_string(&s.engines[&1].state).unwrap(),
                before,
                "{name}: state touched"
            );
        }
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
    #[test]
    fn warm_render_adds_no_allocations_beyond_the_engines_own() {
        // Two sessions at the same state: `s` renders through the binary
        // boundary, `other` calls the engine directly. A no-op batch gives the
        // transaction's own cost (the rollback snapshot clone), so the render
        // batch may cost exactly that plus what the engine itself allocates.
        let mut s = session();
        let mut other = session();
        let mut buffer = Vec::new();
        for own in [&mut s, &mut other] {
            own.apply_binary(&header(), vec![Command::Start(0., Some(0))])
                .unwrap();
        }
        let mut writer = Writer::bounded(Vec::with_capacity(1 << 20), 1 << 20);
        let mut beat = 4.;
        for _ in 0..4 {
            s.apply_binary_into(&header(), vec![Command::Render(beat, 64)], &mut writer)
                .unwrap();
            buffer.clear();
            other
                .engines
                .get_mut(&1)
                .unwrap()
                .render_into(beat, 64, &mut buffer);
            beat += 4.;
        }
        let idle = vec![Command::Controls {
            presence: 0,
            values: 0,
            voice: None,
            accent: None,
        }];
        let transaction = crate::io_allocation_tests::measured(|| {
            s.apply_binary_into(&header(), idle, &mut writer).unwrap()
        });
        let engine = crate::io_allocation_tests::measured(|| {
            buffer.clear();
            other
                .engines
                .get_mut(&1)
                .unwrap()
                .render_into(beat, 64, &mut buffer);
        });
        assert!(buffer.len() > 2, "{}", buffer.len());
        let render = vec![Command::Render(beat, 64)];
        let batch = crate::io_allocation_tests::measured(|| {
            s.apply_binary_into(&header(), render, &mut writer).unwrap()
        });
        assert_eq!(
            (
                batch.0 - transaction.0,
                batch.1 - transaction.1,
                batch.2 - transaction.2
            ),
            engine,
            "allocations, reallocations, frees of a warm render batch beyond the engine's own"
        );
        assert_eq!(
            super::super::decode(&writer.bytes).unwrap().records.len(),
            buffer.len() + 2
        );
    }
    #[test]
    fn preflight_reserves_the_largest_step_envelope_count_per_unit() {
        let mut s = session();
        let dense = (0..super::super::MAX_RECORDS)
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
            .collect::<Vec<_>>();
        // Projected through a delta, not yet resident.
        let projected = vec![
            Command::Delta {
                base: 0.,
                changes: vec![super::super::patch::Change::Envelopes(0, dense.clone())],
            },
            Command::Render(0., 1),
        ];
        assert_eq!(
            s.preflight(&header(), &projected).unwrap_err().message,
            "Batch result reservation limit"
        );
        s.engines.get_mut(&1).unwrap().index.patch.steps[0].envelopes = dense;
        assert_eq!(
            s.preflight(&header(), &[Command::Render(0., 1)])
                .unwrap_err()
                .message,
            "Batch result reservation limit"
        );
        // 4096 units of a patch with 17 envelopes on a step still fit.
        s.engines.get_mut(&1).unwrap().index.patch.steps[0]
            .envelopes
            .truncate(17);
        assert!(s.preflight(&header(), &[Command::Render(0., 4096)]).is_ok());
    }
    #[test]
    fn streamed_snapshot_matches_the_value_tree_encoding() {
        let mut s = session();
        let e = s.engines.get_mut(&1).unwrap();
        e.state.runtime.envelope = Some(EnvelopeRuntime {
            step: 3,
            start_beat: 1.,
            length_beats: f64::INFINITY,
            next_beat: f64::NAN,
            sent: [("10", 1.), ("2", 0.5), ("-3", -0.)]
                .into_iter()
                .map(|(k, v)| (k.to_owned(), v))
                .collect(),
        });
        e.state.runtime.voices[1].cursor = Some(Cursor {
            index: -1,
            forward: false,
            long_step: true,
            last_index: Some(2),
            last_note: None,
            order: crate::model::Order::from(&[1, 0][..]),
        });
        e.state.runtime.voices[2].active_note = Some(ActiveNote {
            note: f64::NAN,
            channel: 16,
            off_beat: f64::NEG_INFINITY,
        });
        let state = &s.engines[&1].state;
        let mut streamed = Writer::new();
        Snapshots::new(&mut streamed, &mut Budget(1))
            .record("snapshot", state)
            .unwrap();
        let mut tree = Writer::new();
        super::super::write_value(
            &mut tree,
            &Value::object([("snapshot", value::to_value(state).unwrap())]),
            &mut Budget(1),
            0,
        )
        .unwrap();
        assert_eq!(streamed.bytes, tree.bytes);
        let restored: Snapshot = value::from_value(
            super::super::read_value(&mut Reader::new(&streamed.bytes), &mut Budget(0), 0)
                .unwrap()
                .take("snapshot")
                .unwrap(),
        )
        .unwrap();
        assert_eq!(
            restored.runtime.voices[1].cursor.as_ref().unwrap().order,
            [1, 0]
        );
    }
    #[test]
    fn snapshot_value_budget_spans_the_whole_result() {
        let s = session();
        let state = &s.engines[&1].state;
        let mut w = Writer::new();
        let mut budget = Budget(0);
        Snapshots::new(&mut w, &mut budget)
            .record("snapshot", state)
            .unwrap();
        let nodes = budget.0;
        assert!(nodes > 1, "{nodes}");
        // A result whose budget admits exactly one more snapshot's nodes: the
        // record that carries it counts too, so it overflows by that one.
        let mut out = Output {
            w: &mut w,
            count: 0,
            budget: Budget(super::super::MAX_ITEMS - nodes),
        };
        out.begin(tag::SNAPSHOT_RESULT).unwrap();
        assert_eq!(
            Snapshots::new(out.w, &mut out.budget)
                .record("snapshot", state)
                .unwrap_err()
                .message,
            "Value count limit"
        );
    }
}
