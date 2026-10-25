use crate::{model::*, modulation::Index, rules::*};
use std::collections::BTreeMap;

pub struct Engine {
    pub index: Index,
    pub state: Snapshot,
    pub accent: f64,
}
impl Engine {
    pub fn new(patch: Patch, seed: u32, accent: f64, from: Option<Snapshot>) -> Self {
        Self::from_index(Index::new(patch), seed, accent, from)
    }
    /// Builds an engine around an already indexed patch: `crate::instance`
    /// indexes patches off the process thread and hands the result in.
    pub fn from_index(index: Index, seed: u32, accent: f64, from: Option<Snapshot>) -> Self {
        let state = from.unwrap_or_else(|| Self::initial(&index.patch, seed));
        Self {
            index,
            state,
            accent,
        }
    }
    /// The state a new engine starts from: stopped, at the patch's first
    /// step, default actions, voice 0, with `seed` as the RNG state.
    pub fn initial(patch: &Patch, seed: u32) -> Snapshot {
        Snapshot {
            runtime: Runtime::new(patch),
            rng: seed,
            navigation_direction: patch.direction.clone(),
            actions: Actions::default(),
            selected_voice: 0,
        }
    }
    // Only the JSON debug `patch` op replaces a whole index this way; the binary
    // receiver swaps `index` in place to keep its undo record (session.rs).
    #[cfg(feature = "json-debug")]
    pub fn set_patch(&mut self, patch: Patch) {
        self.index = Index::new(patch);
    }
    pub fn start(&mut self, beat: f64, from: Option<usize>) {
        let p = &self.index.patch;
        self.state.runtime = Runtime::new(p);
        self.state.navigation_direction = p.direction.clone();
        let r = &mut self.state.runtime;
        r.started = true;
        r.next_seq_beat = beat;
        for v in &mut r.voices {
            v.next_beat = beat;
        }
        let steps = playable(p, self.state.actions.flip);
        r.position = from
            .map(|step| position_of(step, p.size, self.state.actions.flip, loop_end(p)))
            .filter(|i| steps.contains(i))
            .unwrap_or_else(|| steps.first().copied().unwrap_or(0));
    }
    #[cfg(feature = "json-debug")]
    pub fn stop(&mut self, beat: f64) -> Vec<Event> {
        let mut events = vec![];
        self.stop_into(beat, &mut events);
        events
    }
    /// Releases every held note into `events` and halts the transport.
    pub fn stop_into(&mut self, beat: f64, events: &mut Vec<Event>) {
        for (i, v) in self.state.runtime.voices.iter_mut().enumerate() {
            if let Some(a) = v.active_note.take() {
                events.push(Event::NoteOff {
                    beat,
                    voice: i,
                    note: a.note,
                    channel: a.channel,
                });
            }
            v.cursor = None;
        }
        self.state.runtime.started = false;
    }
    // Strict comparison preserves the insertion priority on equal timestamps:
    // sequencer, envelope, each voice, then each pending release.
    #[allow(
        clippy::indexing_slicing,
        reason = "envelope.step < 64 = has_points.len()"
    )]
    fn candidate(&self, to: f64) -> Option<(u8, usize, f64)> {
        let r = &self.state.runtime;
        let mut best = None;
        let mut consider = |kind, voice, beat: f64| {
            if beat <= to && best.is_none_or(|(_, _, b)| beat < b) {
                best = Some((kind, voice, beat));
            }
        };
        consider(0, 0, r.next_seq_beat);
        if let Some(e) = &r.envelope {
            if self.index.has_points[e.step] {
                consider(1, 0, e.next_beat);
            }
        }
        for (i, v) in r.voices.iter().enumerate() {
            consider(2, i, v.next_beat);
        }
        for (i, v) in r.voices.iter().enumerate() {
            if let Some(a) = &v.active_note {
                consider(3, i, a.off_beat);
            }
        }
        best
    }
    #[cfg(feature = "json-debug")]
    pub fn render(&mut self, to: f64, budget: usize) -> Render {
        let mut events = vec![];
        let Rendered { done, beat, spent } = self.render_into(to, budget, &mut events);
        Render {
            events,
            done,
            beat,
            spent,
        }
    }
    /// Renders up to `budget` work units towards `to`, appending to `events`.
    /// The binary session passes its reusable buffer, so a warm render adds
    /// no boundary allocations (session.rs' allocation test).
    #[allow(
        clippy::indexing_slicing,
        reason = "candidate() yields a voice index from enumerating runtime.voices"
    )]
    pub fn render_into(&mut self, to: f64, budget: usize, events: &mut Vec<Event>) -> Rendered {
        let mut spent = 0;
        if !self.state.runtime.started {
            return Rendered {
                done: true,
                beat: to,
                spent: 0,
            };
        }
        loop {
            let Some((kind, voice, beat)) = self.candidate(to) else {
                self.skip_empty(to, true);
                return Rendered {
                    done: true,
                    beat: to,
                    spent,
                };
            };
            if spent >= budget {
                self.skip_empty(beat, false);
                return Rendered {
                    done: false,
                    beat,
                    spent,
                };
            }
            match kind {
                0 => self.tick_seq(beat, events),
                1 => {
                    self.send_envelopes(beat, events);
                    if let Some(e) = &mut self.state.runtime.envelope {
                        e.next_beat = next_sample(beat, e.start_beat, e.length_beats);
                    }
                }
                2 => self.tick_voice(voice, beat, events),
                _ => {
                    if let Some(a) = self.state.runtime.voices[voice].active_note.take() {
                        events.push(Event::NoteOff {
                            beat: a.off_beat,
                            voice,
                            note: a.note,
                            channel: a.channel,
                        });
                    }
                }
            }
            self.skip_empty(beat, true);
            spent += 1;
        }
    }
    fn context(&self, beat: f64) -> (Option<usize>, f64) {
        self.state
            .runtime
            .envelope
            .as_ref()
            .map(|e| (Some(e.step), beat - e.start_beat))
            .unwrap_or((None, 0.0))
    }
    fn action(&self, setting: &str, beat: f64) -> bool {
        let held = match setting {
            "hold" => self.state.actions.hold,
            "flip" => self.state.actions.flip,
            "transpose" => self.state.actions.transpose,
            _ => false,
        };
        let (step, time) = self.context(beat);
        step.and_then(|s| self.index.action(setting, None, s, time))
            .unwrap_or(held)
    }
    fn synced(&self, voice: usize) -> bool {
        self.state
            .runtime
            .envelope
            .as_ref()
            .and_then(|e| self.index.action("sync", Some(voice), e.step, 0.0))
            .unwrap_or(self.state.actions.sync && voice == self.state.selected_voice)
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "i ranges over runtime.voices.len()"
    )]
    fn tick_synced(&mut self, beat: f64) {
        self.state.runtime.seq_beat = beat;
        for i in 0..self.state.runtime.voices.len() {
            if self.synced(i) {
                self.state.runtime.voices[i].next_beat = beat;
            }
        }
    }
    fn current_step(&self) -> usize {
        self.state
            .runtime
            .envelope
            .as_ref()
            .map(|e| e.step)
            .unwrap_or_else(|| {
                view(
                    self.state.runtime.position,
                    self.index.patch.size,
                    self.state.actions.flip,
                    loop_end(&self.index.patch),
                )
            })
    }
    // Grid geometry: nav.size is 1..=64, so ceil(sqrt(size)) <= 8 and the
    // x/y/end ratios divide small exact integers.
    #[allow(
        clippy::indexing_slicing,
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "steps[0] is read after the is_empty check; size <= 64 keeps every cast exact"
    )]
    fn tick_seq(&mut self, beat: f64, events: &mut Vec<Event>) {
        if !self.state.runtime.pending_first_step && self.action("hold", beat) {
            let held = self.state.runtime.envelope.as_ref().map(|e| e.step);
            let length = pace(&self.index.sequencer(held, 0.0).pace);
            self.state.runtime.next_seq_beat = grid(beat + length);
            if let Some(step) = held {
                self.land(step, beat, length, events);
            }
            self.tick_synced(beat);
            return;
        }
        let flip = self.action("flip", beat);
        let (step, time) = self.context(beat);
        let nav = self.index.sequencer(step, time);
        if nav.direction != self.state.navigation_direction {
            self.state.runtime.direction_state = DirectionState::new(&nav.direction);
            self.state.navigation_direction = nav.direction.clone();
        }
        let steps = playable_at(&self.index.patch, nav.size, &nav.loop_mode, flip);
        let end = loop_end_at(&self.index.patch, nav.size, &nav.loop_mode);
        if steps.is_empty() {
            self.state.runtime.next_seq_beat = grid(beat + pace(&self.index.patch.pace));
            return;
        }
        if self.state.runtime.pending_first_step {
            self.state.runtime.pending_first_step = false;
            if !steps.contains(&self.state.runtime.position) {
                self.state.runtime.position = steps[0];
            }
        } else {
            self.state.runtime.position = self.advance(&steps, &nav.direction, nav.size, flip, end);
        }
        let position = self.state.runtime.position;
        let step = view(position, nav.size, flip, end);
        let landed = self.index.sequencer(Some(step), 0.0);
        let length = pace(&landed.pace);
        self.state.runtime.next_seq_beat = grid(beat + length);
        let dots: Vec<_> = self
            .state
            .runtime
            .voices
            .iter()
            .enumerate()
            .map(|(i, v)| {
                if landed.sync_voices {
                    0
                } else {
                    v.pattern_index % self.index.voice(i, Some(step), 0.0).pattern_length
                }
            })
            .collect();
        events.push(Event::Step {
            beat,
            position,
            step,
            voice_dots: dots,
        });
        self.land(step, beat, length, events);
        let p = &self.index.patch;
        let width = (nav.size as f64).sqrt().ceil() as usize;
        let mut x = 0;
        let mut y = 0;
        for (i, s) in p.steps.iter().take(nav.size).enumerate() {
            if content(s) {
                x = x.max(i % width);
                y = y.max(i / width);
            }
        }
        let end = loop_end_at(p, nav.size, &nav.loop_mode);
        self.emit_mod(
            "seqX",
            if x == 0 {
                0.0
            } else {
                (step % width) as f64 / x as f64
            },
            beat,
            events,
        );
        self.emit_mod(
            "seqY",
            if y == 0 {
                0.0
            } else {
                (step / width) as f64 / y as f64
            },
            beat,
            events,
        );
        self.emit_mod(
            "phase",
            if end == 0 {
                0.0
            } else {
                position as f64 / end as f64
            },
            beat,
            events,
        );
        if landed.sync_voices {
            for v in &mut self.state.runtime.voices {
                v.pattern_index = 0;
                v.cursor = None;
                v.next_beat = beat;
            }
        }
        self.tick_synced(beat);
    }
    fn enter_range(&mut self, step: usize, steps: &[usize], direction: &str) -> usize {
        if steps.contains(&step) {
            step
        } else {
            next_step(
                direction,
                step,
                steps,
                &mut self.state.runtime.direction_state,
                &mut self.state.rng,
            )
        }
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "current_step() < 64 = steps.len(); jump_counts is resized past position just before it is written"
    )]
    fn advance(
        &mut self,
        steps: &[usize],
        direction: &str,
        size: usize,
        flip: bool,
        loop_end: usize,
    ) -> usize {
        if let Some(queued) = self.state.runtime.queued.take() {
            return self.enter_range(position_of(queued, size, flip, loop_end), steps, direction);
        }
        let jump = self.index.patch.steps[self.current_step()].jump.clone();
        if let Some(dest) = jump.dest {
            let position = self.state.runtime.position;
            let count = self
                .state
                .runtime
                .jump_counts
                .get(position)
                .copied()
                .unwrap_or(0.0);
            if position >= self.state.runtime.jump_counts.len() {
                self.state.runtime.jump_counts.resize(position + 1, 0.0);
            }
            self.state.runtime.jump_counts[position] = count + 1.0;
            if probability(jump.probability, &mut self.state.rng) && jump_rule(&jump.rule, count) {
                return self.enter_range(position_of(dest, size, flip, loop_end), steps, direction);
            }
        }
        if let Some(normal) = jump.normal {
            return self.enter_range(position_of(normal, size, flip, loop_end), steps, direction);
        }
        next_step(
            direction,
            self.state.runtime.position,
            steps,
            &mut self.state.runtime.direction_state,
            &mut self.state.rng,
        )
    }
    fn land(&mut self, step: usize, beat: f64, length: f64, events: &mut Vec<Event>) {
        self.state.runtime.envelope = Some(EnvelopeRuntime {
            step,
            start_beat: beat,
            length_beats: length,
            next_beat: next_sample(beat, beat, length),
            sent: BTreeMap::new(),
        });
        self.send_envelopes(beat, events);
    }
    #[allow(
        clippy::indexing_slicing,
        reason = "envelope.step < 64 = has_points.len()"
    )]
    fn skip_empty(&mut self, beat: f64, inclusive: bool) {
        if let Some(e) = &mut self.state.runtime.envelope {
            if e.next_beat > beat
                || (!inclusive && e.next_beat == beat)
                || self.index.has_points[e.step]
            {
                return;
            }
            let at = grid(beat);
            let next = if at > beat || (!inclusive && at == beat) {
                at
            } else {
                grid(at + 1.0 / 48.0)
            };
            e.next_beat = if next < grid(e.start_beat + e.length_beats) {
                next
            } else {
                f64::INFINITY
            };
        }
    }
    #[allow(clippy::indexing_slicing, reason = "envelope.step < 64 = steps.len()")]
    fn send_envelopes(&mut self, beat: f64, events: &mut Vec<Event>) {
        let Some(e) = &mut self.state.runtime.envelope else {
            return;
        };
        let time = beat - e.start_beat;
        for each in &self.index.patch.steps[e.step].envelopes {
            let Some(exact) = value_at(each, time) else {
                continue;
            };
            let value = round(exact);
            if e.sent.get(&each.id) == Some(&value) {
                continue;
            }
            e.sent.insert(each.id.clone(), value);
            events.push(Event::Cc {
                beat,
                cc: each.cc,
                value,
                channel: each.channel,
                output: "all",
                source: if self.index.mod_ccs.contains(&each.cc) {
                    "modulation"
                } else {
                    "step"
                },
            });
        }
    }
    fn emit_mod(&self, source: &str, normalized: f64, beat: f64, events: &mut Vec<Event>) {
        if let Some(m) = self
            .index
            .patch
            .mod_outs
            .iter()
            .find(|m| m.source == source)
        {
            if m.enabled {
                events.push(Event::Cc {
                    beat,
                    cc: m.cc,
                    value: round(m.min + normalized.clamp(0., 1.) * (m.max - m.min))
                        .clamp(0., 127.),
                    channel: 1,
                    output: "all",
                    source: "mod",
                });
            }
        }
    }
    // ratchet (hits) is 1..=4 and pattern_length 1..=16 (validation::patch),
    // so dot < 16 = condition_counts.len() and the hit casts are exact.
    #[allow(
        clippy::indexing_slicing,
        clippy::cast_precision_loss,
        reason = "index enumerates runtime.voices; dot < pattern_length <= 16; current_step() < 64; hits <= 4"
    )]
    fn tick_voice(&mut self, index: usize, beat: f64, events: &mut Vec<Event>) {
        let (step, time) = self.context(beat);
        let voice = self.index.voice(index, step, time);
        let own = pace(&voice.pace);
        self.state.runtime.voices[index].next_beat = grid(beat + own);
        let synced = self.synced(index);
        if synced && beat != self.state.runtime.seq_beat {
            return;
        }
        let pace = if synced {
            self.state.runtime.next_seq_beat - beat
        } else {
            own
        };
        let r = &mut self.state.runtime.voices[index];
        let dot = r.pattern_index % voice.pattern_length;
        r.pattern_index = (dot + 1) % voice.pattern_length;
        let pass = r.condition_counts[dot];
        r.condition_counts[dot] = pass + 1.0;
        let last = r.last_played;
        r.last_played = Some(false);
        if !voice.enabled {
            return;
        }
        events.push(Event::Dot {
            beat,
            voice: index,
            dot,
        });
        let pattern = self.index.dot(index, dot, step, time);
        let current = self.current_step();
        let settings = self.index.sequencer(step, time);
        let mut notes = self.index.patch.steps[current].notes.clone();
        notes.sort_by(|a, b| a.total_cmp(b));
        notes.truncate(settings.max_notes_per_step);
        if !pattern.on || self.index.patch.steps[current].state == "rest" || notes.is_empty() {
            return;
        }
        let joining = self
            .index
            .dot(
                index,
                (dot + voice.pattern_length - 1) % voice.pattern_length,
                step,
                time,
            )
            .articulation;
        if !probability(pattern.probability, &mut self.state.rng)
            || !condition(&pattern.condition, pass, last)
        {
            return;
        }
        let r = &mut self.state.runtime.voices[index];
        let c = r
            .cursor
            .get_or_insert_with(|| initial_cursor(&voice.rule, notes.len()));
        let Some(picked) = pick(&voice.rule, &notes, c, index, &mut self.state.rng) else {
            return;
        };
        let transpose = voice.transpose_amt
            + if self.action("transpose", beat) {
                settings.transpose_amt
            } else {
                0.0
            };
        let Some(note) = voiced(&settings.scale, picked, transpose, &voice.transpose_fit) else {
            return;
        };
        let r = &mut self.state.runtime.voices[index];
        r.last_played = Some(true);
        let delta = match pattern.accent.as_str() {
            "+" => self.accent,
            "-" => -self.accent,
            _ => 0.0,
        };
        let velocity = round(voice.velocity + pattern.velocity_offset + delta).clamp(1., 127.);
        let hits = pattern.ratchet;
        let hit_pace = pace / hits as f64;
        if self.index.has_target("voice", "program", Some(index))
            && r.program
                .as_ref()
                .is_none_or(|p| p.channel != voice.channel || p.program != voice.program)
        {
            r.program = Some(Program {
                channel: voice.channel,
                program: voice.program,
            });
            events.push(Event::Program {
                beat,
                voice: index,
                channel: voice.channel,
                program: voice.program,
            });
        }
        for hit in 0..hits {
            let on = beat + hit as f64 * hit_pace;
            let off = if pattern.articulation == "hold"
                || (hit == hits - 1 && pattern.articulation == "tie")
            {
                on + hit_pace
            } else {
                on + hit_pace * voice.gate
            };
            let tie = hit == 0 && joining == "tie";
            let previous = r.active_note.clone();
            if tie
                && previous
                    .as_ref()
                    .is_some_and(|a| a.note == note && a.channel == voice.channel)
            {
                if let Some(active) = r.active_note.as_mut() {
                    active.off_beat = off;
                }
                continue;
            }
            if let Some(a) = &previous {
                if !tie {
                    events.push(Event::NoteOff {
                        beat: a.off_beat.min(on),
                        voice: index,
                        note: a.note,
                        channel: a.channel,
                    });
                    r.active_note = None;
                }
            }
            events.push(Event::NoteOn {
                beat: on,
                voice: index,
                note,
                velocity,
                channel: voice.channel,
            });
            if let Some(a) = &previous {
                if tie {
                    events.push(Event::NoteOff {
                        beat: on,
                        voice: index,
                        note: a.note,
                        channel: a.channel,
                    });
                }
            }
            r.active_note = Some(ActiveNote {
                note,
                channel: voice.channel,
                off_beat: off,
            });
        }
        // TS rolls even when this output is disabled. It is part of the seed stream.
        let normalized = random(&mut self.state.rng);
        self.emit_mod(
            &format!("voice{}Random", index + 1),
            normalized,
            beat,
            events,
        );
    }
}
fn next_sample(beat: f64, start: f64, length: f64) -> f64 {
    let next = grid(beat + 1.0 / 48.0);
    if next < grid(start + length) {
        next
    } else {
        f64::INFINITY
    }
}
#[allow(
    clippy::indexing_slicing,
    reason = "i < size <= 64 = p.steps.len() (validation::patch, modulation choices)"
)]
fn loop_end_at(p: &Patch, size: usize, mode: &str) -> usize {
    match mode {
        "all" => size - 1,
        "custom" => p.r#loop.end.min(size - 1),
        _ => (0..size).rev().find(|i| content(&p.steps[*i])).unwrap_or(0),
    }
}
#[allow(
    clippy::indexing_slicing,
    reason = "view() returns an index below size <= 64 = p.steps.len()"
)]
fn playable_at(p: &Patch, size: usize, mode: &str, flip: bool) -> Vec<usize> {
    let end = loop_end_at(p, size, mode);
    (0..=end)
        .filter(|i| p.steps[view(*i, size, flip, end)].state != "skip")
        .collect()
}
