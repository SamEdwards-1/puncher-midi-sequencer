// The sequencer engine: one patch's playback state machine, shared by the
// browser (WASM session) and the native plugin (`crate::instance`).
//
// Real-time contract (#424): once `reserve` has run on the control side,
// `start`, `render_into` and `stop_into` allocate and free nothing, for any
// patch the validators admit (the native instance also caps envelopes per
// step, model::MAX_STEP_ENVELOPES). That rests on:
// - Index lookups borrowing from the patch (modulation.rs), never cloning.
// - Runtime collections kept at validated sizes and reused in place
//   (Runtime::restart), with heap-free values in the snapshot model
//   (Direction, Inline, SentMap: model.rs).
// - `Scratch`, below, for the per-tick working lists.
// - The one-store rule for `sent` storage (see Scratch::sent).
// native/tests/abi.rs (`render_start_stop_and_panic_never_allocate...`) and
// instance.rs' max-patch stress test count allocations to hold this.
// Musical output must stay identical to the TypeScript engine: the TS/WASM
// parity tests and the native fixture (native-events-v1.json) check it.
use crate::{
    meter::{HostMeter, Meter},
    model::*,
    modulation::{Action, Index},
    rules::*,
};

/// Mod output sources of the per-voice random value, by voice.
const VOICE_RANDOM: [&str; VOICES] = [
    "voice1Random",
    "voice2Random",
    "voice3Random",
    "voice4Random",
];

/// Process-side working storage, reserved once by `Engine::reserve`.
#[derive(Default)]
struct Scratch {
    /// The playable positions of the range being navigated (at most 64).
    steps: Vec<usize>,
    /// The landed step's notes, sorted and truncated (at most 16).
    notes: Vec<f64>,
    /// One-store rule: an engine owns exactly one reserved `sent` store. It
    /// lives in `state.runtime.envelope` while that is Some and is parked
    /// here while it is None; `land` takes it, `start` parks it again, and
    /// `adopt_state` trades with the incoming state so that the rule holds
    /// on both sides of the swap. Dropping a store would free on the
    /// process thread; moving one never does.
    sent: SentMap,
}

/// A pending pace keeps its original start for gate and envelope scaling.
/// Count only the bars still ahead from the last host change, preserving
/// the offset into the starting bar even when an intervening bar is shorter.
#[derive(Clone, Copy)]
struct BarPace {
    start: f64,
    bars: f64,
    origin: f64,
    remaining: f64,
    offset: f64,
}

impl BarPace {
    fn new(start: f64, bars: f64, meter: Meter<'_>) -> Self {
        let origin = meter.bar_at(start).start;
        Self {
            start,
            bars,
            origin,
            remaining: bars,
            offset: (start - origin).max(0.0),
        }
    }

    fn retime(&mut self, before: Option<HostMeter>, meter: Meter<'_>) -> (f64, f64) {
        if let (Some(old), Meter::Host(new)) = (before, meter) {
            if self.start < new.anchor {
                let old_length = old.numerator * 4.0 / old.denominator;
                let elapsed = ((new.anchor - self.origin) / old_length).round();
                self.remaining -= elapsed;
                self.origin = new.anchor;
                let length = new.numerator * 4.0 / new.denominator;
                let end = self.origin + self.remaining * length + self.offset.min(length);
                return (self.start, grid(end));
            }
        }
        // A newly available grid, or a change reported just after landing.
        *self = Self::new(self.start, self.bars, meter);
        (
            self.start,
            grid(self.start + meter.bars_from(self.start, self.bars)),
        )
    }
}

/// Where the pending bar-paced boundaries started (#457): the sequencer's
/// step and each voice's dot, or None where the pace
/// is a note value. Not engine state a snapshot carries: only a host's
/// meter changing mid-step re-times them (Engine::set_host_meter), and a
/// host's meter is the native instance's alone.
#[derive(Clone, Copy, Default)]
struct BarPaced {
    seq: Option<BarPace>,
    voices: [Option<BarPace>; VOICES],
    // by voice, the beat its sounding note started: a ratchet's last hit
    // starts after its dot does, already sent, so re-timing its end
    // proportionally from the dot's start could put it before the note-on
    note_on: [f64; VOICES],
    // A host dropping its signature also re-times pending dots, this time
    // against the patch grid. Keep the queued-hit guard until the next start.
    retimed: bool,
}

pub struct Engine {
    pub index: Index,
    pub state: Snapshot,
    pub accent: f64,
    scratch: Scratch,
    // the host's time signature, which replaces the patch's while set
    host_meter: Option<HostMeter>,
    bar_paced: BarPaced,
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
            scratch: Scratch::default(),
            host_meter: None,
            bar_paced: BarPaced::default(),
        }
    }
    /// The state a new engine starts from: stopped, at the patch's first
    /// step, default actions, voice 0, with `seed` as the RNG state.
    pub fn initial(patch: &Patch, seed: u32) -> Snapshot {
        Snapshot {
            runtime: Runtime::new(patch),
            rng: seed,
            navigation_direction: Direction::of(&patch.direction).expect("validated direction"),
            actions: Actions::default(),
            selected_voice: 0,
        }
    }
    /// Control side: reserves the process-side storage to the validated
    /// bounds (model.rs), and the parked `sent` store if the state holds
    /// none. Without it the engine still plays the same, but allocates.
    pub fn reserve(&mut self) {
        reserve_total(&mut self.scratch.steps, STEPS);
        reserve_total(&mut self.scratch.notes, MAX_NOTES);
        self.state.runtime.reserve();
        if self.state.runtime.envelope.is_none() {
            self.scratch.sent.reserve_bounded(MAX_STEP_ENVELOPES);
        }
    }
    /// Swaps `state` in as the engine state, trading `sent` stores with
    /// `spare` to keep the one-store rule on both sides: the caller's pair
    /// (state, spare) holds exactly one store before and after, as the
    /// engine does. `spare` must hold a store iff `state`'s envelope is
    /// None (`instance::prepare_snapshot` arranges that). O(1); allocates
    /// and frees nothing.
    pub fn adopt_state(&mut self, state: &mut Snapshot, spare: &mut SentMap) {
        std::mem::swap(&mut self.state, state);
        let held = self.state.runtime.envelope.is_some();
        let parked = self.scratch.sent.capacity() > 0;
        if held == parked {
            std::mem::swap(&mut self.scratch.sent, spare);
        }
    }
    // Only the JSON debug `patch` op replaces a whole index this way; the binary
    // receiver swaps `index` in place to keep its undo record (session.rs).
    #[cfg(feature = "json-debug")]
    pub fn set_patch(&mut self, patch: Patch) {
        self.index = Index::new(patch);
    }
    /// Parks the `sent` store of an envelope runtime the transport dropped
    /// (one-store rule); the smaller one, empty under the rule, drops
    /// without freeing.
    fn park(&mut self, old: Option<EnvelopeRuntime>) {
        if let Some(old) = old {
            let mut sent = old.sent;
            if sent.capacity() > self.scratch.sent.capacity() {
                std::mem::swap(&mut sent, &mut self.scratch.sent);
            }
        }
    }
    /// The state `initial(patch, seed)` builds, set in place with no
    /// allocation or free (#429, for the host transport #441): stopped at
    /// the first step, RNG at `seed`. Actions and the selected voice are
    /// kept (instance::reset's contract). Callers check no note is held.
    pub fn reset_in_place(&mut self, seed: u32) {
        let old = self.state.runtime.restart(&self.index.patch);
        self.park(old);
        self.bar_paced = BarPaced::default();
        self.state.rng = seed;
        if let Some(d) = Direction::of(&self.index.patch.direction) {
            self.state.navigation_direction = d;
        }
    }
    pub fn start(&mut self, beat: f64, from: Option<usize>) {
        let old = self.state.runtime.restart(&self.index.patch);
        self.park(old);
        self.bar_paced = BarPaced::default();
        let p = &self.index.patch;
        let flip = self.state.actions.flip;
        // A validated direction is always one of DIRECTIONS.
        if let Some(d) = Direction::of(&p.direction) {
            self.state.navigation_direction = d;
        }
        let r = &mut self.state.runtime;
        r.started = true;
        r.next_seq_beat = beat;
        for v in &mut r.voices {
            v.next_beat = beat;
        }
        let steps = &mut self.scratch.steps;
        playable_into(p, flip, steps);
        r.position = from
            .map(|step| position_of(step, p.size, flip, loop_end(p)))
            .filter(|i| steps.contains(i))
            .unwrap_or_else(|| steps.first().copied().unwrap_or(0));
    }
    /// Where bar lines fall: the host's meter while one is set, else the
    /// patch's signatures (#457).
    fn meter(&self) -> Meter<'_> {
        self.host_meter
            .map_or(Meter::Patch(&self.index.patch.signatures), Meter::Host)
    }
    /// How long `id` lasts from `beat`, and its bars if it is counted in
    /// them (signatures.ts paceLength).
    fn pace_at(&self, id: &str, beat: f64) -> (f64, Option<BarPace>) {
        match pace_bars(id) {
            None => (pace(id), None),
            Some(bars) => (
                self.meter().bars_from(beat, bars),
                Some(BarPace::new(beat, bars, self.meter())),
            ),
        }
    }
    /// Sets the host's time signature (None: the patch's again), and
    /// re-times the boundaries still pending of steps and dots paced in
    /// bars from where they started, so they land on the new bar lines; one
    /// already past by then lands at `now`. The host reports a signature
    /// once a block, at its start, so a change on a bar line inside a block
    /// is seen a block late: without this a 1-bar step landing on that line
    /// keeps the old bar's length and every later step sits that far off
    /// the host's bars (#457). The step's envelope runs over its new length
    /// and a dot's sounding note ends in proportion; ratchet hits already
    /// sent keep their spacing (a bar-paced ratchet across a change the
    /// host reports late is the one thing not re-timed). Allocates nothing.
    pub fn set_host_meter(&mut self, meter: Option<HostMeter>, now: f64) {
        if self.host_meter == meter {
            return;
        }
        let before = std::mem::replace(&mut self.host_meter, meter);
        if !self.state.runtime.started {
            return;
        }
        let measure = self.meter();
        let mut paced = self.bar_paced;
        paced.retimed = true;
        let end = |pace: &mut BarPace| pace.retime(before, measure);
        let seq = paced.seq.as_mut().map(end);
        let voices = paced.voices.each_mut().map(|slot| slot.as_mut().map(end));
        self.bar_paced = paced;
        if let Some((start, end)) = seq {
            self.state.runtime.next_seq_beat = end.max(now);
            if let Some(e) = &mut self.state.runtime.envelope {
                if e.start_beat == start {
                    e.length_beats = end - start;
                }
            }
        }
        for ((v, slot), note_on) in self
            .state
            .runtime
            .voices
            .iter_mut()
            .zip(voices)
            .zip(paced.note_on)
        {
            if let Some((start, end)) = slot {
                let was = v.next_beat - start;
                v.next_beat = end.max(now);
                // the dot's note, its gate a share of the dot, scaled from
                // where it started in the dot (a ratchet's last hit, sent at
                // the old spacing), so it never ends before it starts; a
                // note tied in from the dot before scales from the dot's start
                let from = note_on.max(start);
                if let Some(a) = &mut v.active_note {
                    if a.off_beat > now && a.off_beat > from && was > 0.0 {
                        // ungridded, as tick_voice places it
                        a.off_beat = (from + (a.off_beat - from) * (end - start) / was).max(now);
                    }
                }
            }
        }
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
    /// The hold, flip or transpose action: its modulation if the step has
    /// one, else the performance control.
    fn action(&self, action: Action, beat: f64) -> bool {
        let held = match action {
            Action::Hold => self.state.actions.hold,
            Action::Flip => self.state.actions.flip,
            Action::Transpose => self.state.actions.transpose,
            Action::Sync(_) => false,
        };
        let (step, time) = self.context(beat);
        step.and_then(|s| self.index.action(action, s, time))
            .unwrap_or(held)
    }
    fn synced(&self, voice: usize) -> bool {
        self.state
            .runtime
            .envelope
            .as_ref()
            .and_then(|e| self.index.action(Action::Sync(voice), e.step, 0.0))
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
        if !self.state.runtime.pending_first_step && self.action(Action::Hold, beat) {
            let held = self.state.runtime.envelope.as_ref().map(|e| e.step);
            let (length, paced) = self.pace_at(self.index.sequencer(held, 0.0).pace, beat);
            self.bar_paced.seq = paced;
            self.state.runtime.next_seq_beat = grid(beat + length);
            if let Some(step) = held {
                self.land(step, beat, length, events);
            }
            self.tick_synced(beat);
            return;
        }
        let flip = self.action(Action::Flip, beat);
        let (step, time) = self.context(beat);
        let nav = self.index.sequencer(step, time);
        let size = nav.size;
        // A modulated direction is one of DIRECTIONS (choices), and a
        // patch's is validated, so `of` finds it.
        let direction = Direction::of(nav.direction).unwrap_or(self.state.navigation_direction);
        if direction != self.state.navigation_direction {
            self.state.runtime.direction_state = DirectionState::new(direction.as_str());
            self.state.navigation_direction = direction;
        }
        // Taken out (no allocation) so that `advance` can borrow self.
        let mut steps = std::mem::take(&mut self.scratch.steps);
        playable_at(&self.index.patch, size, nav.loop_mode, flip, &mut steps);
        let end = loop_end_at(&self.index.patch, size, nav.loop_mode);
        if steps.is_empty() {
            self.scratch.steps = steps;
            let (length, paced) = self.pace_at(&self.index.patch.pace, beat);
            self.bar_paced.seq = paced;
            self.state.runtime.next_seq_beat = grid(beat + length);
            return;
        }
        if self.state.runtime.pending_first_step {
            self.state.runtime.pending_first_step = false;
            if !steps.contains(&self.state.runtime.position) {
                self.state.runtime.position = steps[0];
            }
        } else {
            self.state.runtime.position = self.advance(&steps, direction, size, flip, end);
        }
        self.scratch.steps = steps;
        let position = self.state.runtime.position;
        let step = view(position, size, flip, end);
        let landed = self.index.sequencer(Some(step), 0.0);
        let sync_voices = landed.sync_voices;
        let (length, paced) = self.pace_at(landed.pace, beat);
        self.bar_paced.seq = paced;
        self.state.runtime.next_seq_beat = grid(beat + length);
        let mut dots = VoiceDots::default();
        for (i, v) in self.state.runtime.voices.iter().enumerate() {
            dots.push(if sync_voices {
                0
            } else {
                v.pattern_index % self.index.voice(i, Some(step), 0.0).pattern_length
            });
        }
        events.push(Event::Step {
            beat,
            position,
            step,
            voice_dots: dots,
        });
        self.land(step, beat, length, events);
        let p = &self.index.patch;
        let width = (size as f64).sqrt().ceil() as usize;
        let mut x = 0;
        let mut y = 0;
        for (i, s) in p.steps.iter().take(size).enumerate() {
            if content(s) {
                x = x.max(i % width);
                y = y.max(i / width);
            }
        }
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
        if sync_voices {
            for v in &mut self.state.runtime.voices {
                v.pattern_index = 0;
                v.cursor = None;
                v.next_beat = beat;
            }
        }
        self.tick_synced(beat);
    }
    fn enter_range(&mut self, step: usize, steps: &[usize], direction: Direction) -> usize {
        if steps.contains(&step) {
            step
        } else {
            next_step(
                direction.as_str(),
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
        direction: Direction,
        size: usize,
        flip: bool,
        loop_end: usize,
    ) -> usize {
        if let Some(queued) = self.state.runtime.queued.take() {
            return self.enter_range(position_of(queued, size, flip, loop_end), steps, direction);
        }
        let current = self.current_step();
        let jump = &self.index.patch.steps[current].jump;
        let (dest, normal, chance) = (jump.dest, jump.normal, jump.probability);
        if let Some(dest) = dest {
            let position = self.state.runtime.position;
            let count = self
                .state
                .runtime
                .jump_counts
                .get(position)
                .copied()
                .unwrap_or(0.0);
            // Never grows: jump_counts has one entry per step (64) and
            // position < 64 (validation::snapshot).
            if position >= self.state.runtime.jump_counts.len() {
                self.state.runtime.jump_counts.resize(position + 1, 0.0);
            }
            self.state.runtime.jump_counts[position] = count + 1.0;
            // jump_rule is pure, so evaluating it first keeps the RNG draws.
            let rule = jump_rule(&self.index.patch.steps[current].jump.rule, count);
            if probability(chance, &mut self.state.rng) && rule {
                return self.enter_range(position_of(dest, size, flip, loop_end), steps, direction);
            }
        }
        if let Some(normal) = normal {
            return self.enter_range(position_of(normal, size, flip, loop_end), steps, direction);
        }
        next_step(
            direction.as_str(),
            self.state.runtime.position,
            steps,
            &mut self.state.runtime.direction_state,
            &mut self.state.rng,
        )
    }
    /// Lands on `step`: the envelope runtime restarts there with an empty
    /// `sent`, reusing the current store or taking the parked one.
    fn land(&mut self, step: usize, beat: f64, length: f64, events: &mut Vec<Event>) {
        let next_beat = next_sample(beat, beat, length);
        if let Some(e) = &mut self.state.runtime.envelope {
            e.step = step;
            e.start_beat = beat;
            e.length_beats = length;
            e.next_beat = next_beat;
            e.sent.clear();
        } else {
            let mut sent = std::mem::take(&mut self.scratch.sent);
            sent.clear();
            self.state.runtime.envelope = Some(EnvelopeRuntime {
                length_beats: length,
                next_beat,
                sent,
                start_beat: beat,
                step,
            });
        }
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
            if e.sent.get(&each.id) == Some(value) {
                continue;
            }
            // A full bounded map records nothing: the CC goes out again at
            // the next sample (SentMap's overflow policy).
            e.sent.insert(&each.id, value);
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
        let (own, paced) = self.pace_at(voice.pace, beat);
        self.bar_paced.voices[index] = paced;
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
        // Unstable sort: total_cmp-equal notes are bit-identical, so the
        // order matches a stable sort, and sort_unstable never allocates.
        let notes = &mut self.scratch.notes;
        notes.clear();
        notes.extend_from_slice(&self.index.patch.steps[current].notes);
        notes.sort_unstable_by(f64::total_cmp);
        notes.truncate(settings.max_notes_per_step);
        if !pattern.on || self.index.patch.steps[current].state == "rest" || notes.is_empty() {
            return;
        }
        let count = notes.len();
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
            || !condition(pattern.condition, pass, last)
        {
            return;
        }
        let c = self.state.runtime.voices[index]
            .cursor
            .get_or_insert_with(|| initial_cursor(voice.rule, count));
        let Some(picked) = pick(
            voice.rule,
            &self.scratch.notes,
            c,
            index,
            &mut self.state.rng,
        ) else {
            return;
        };
        let transpose = voice.transpose_amt
            + if self.action(Action::Transpose, beat) {
                settings.transpose_amt
            } else {
                0.0
            };
        let scale = voice.scale.or(settings.scale);
        let Some(note) = voiced(scale, picked, transpose, voice.transpose_fit) else {
            return;
        };
        let r = &mut self.state.runtime.voices[index];
        r.last_played = Some(true);
        let delta = match pattern.accent {
            "+" => self.accent,
            "-" => -self.accent,
            _ => 0.0,
        };
        let velocity = round(voice.velocity + pattern.velocity_offset + delta).clamp(1., 127.);
        let hits = pattern.ratchet;
        let hit_pace = pace / hits as f64;
        if self.index.voice_program(index)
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
            // A late meter change can move this dot before the previous
            // ratchet's already queued final hit. Leave that hit in charge
            // until it starts, then resume on the new grid. Otherwise the
            // retrigger below would release a note before its note-on.
            if self.bar_paced.retimed
                && r.active_note.is_some()
                && on < self.bar_paced.note_on[index]
            {
                continue;
            }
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
            self.bar_paced.note_on[index] = on;
        }
        // TS rolls even when this output is disabled. It is part of the seed stream.
        let normalized = random(&mut self.state.rng);
        if let Some(source) = VOICE_RANDOM.get(index) {
            self.emit_mod(source, normalized, beat, events);
        }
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
/// Writes the playable positions of a modulated range into `out` (cleared
/// first; at most 64 entries, so reserved storage never grows).
#[allow(
    clippy::indexing_slicing,
    reason = "view() returns an index below size <= 64 = p.steps.len()"
)]
fn playable_at(p: &Patch, size: usize, mode: &str, flip: bool, out: &mut Vec<usize>) {
    let end = loop_end_at(p, size, mode);
    out.clear();
    out.extend((0..=end).filter(|i| p.steps[view(*i, size, flip, end)].state != "skip"));
}
