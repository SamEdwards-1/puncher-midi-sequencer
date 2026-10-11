# midiseq — Plan

A browser MIDI step sequencer with decoupled voices and conditional jumps. It
runs in a local browser, talks to system MIDI ports through the Web MIDI API,
and is built to work with [Signal](https://signalmidi.app) (`ryohey/signal`),
whose stack and conventions it follows.

- **Now:** a standalone app that sends MIDI to Signal over loopMIDI ports and
  can follow Signal's MIDI clock.
- **Later:** a top-level tab inside Signal, next to `/track`, `/arrange` and
  `/tempo` (§2.1).
- **Files:** its own `*.midiseq.json` format (§4.3).

---

## 1. Features

The sequencer steps through a grid of polyphonic steps at its own pace. Four
voices read the active step and play from it at their own pace, each with its
own rhythm pattern and note-picking rule. **Jumps** move playback from one step
to another when a condition is met.

### Layout
| Area | Contents |
|---|---|
| Top bar | File, Clear all, Undo/Redo · Play, Record, Tempo, position · output status, Settings · later: Presets, Mod Outs, Keyboard |
| Left | Sequencer settings (Size, Loop, Sync Voices, Pace, Direction, Transpose, Scale fit, Rest/Skip). Below a 1200px window this column folds away and the settings become a tab before Voices, in a column on the left with the grid to its right; below 876px everything shares one column, tabbed Grid · Voices · Sequencer |
| Center | 8×8 or 4×4 step grid, step editor (with the step's jump), Hold/Sync/Flip/Transpose buttons — one scrolling column, the grid stuck to its top and shrinking to 13rem as it scrolls, the editors then passing underneath |
| Right | Voice tabs 1–4, 100px wider than their first 18–22rem so the dots are bigger; below 1200px, tabbed with the sequencer settings. Dots fill the column, up to 1.75rem |

### Sequencer
- **Steps** hold up to *Step Notes* notes — 1 to 4, saved in the file — plus
  any number of CC envelopes. Four is the ceiling because a step's notes are what
  the voices draw from, and a fifth would belong to no voice.
  - A file saved while the count was a setting keeps whatever it holds; the
    notes past the fourth are dimmed and ignored until "Trim to limit"
    (undoable).
  - Recording fills a step to Step Notes before the target moves on, so notes
    land as played whether they arrive together or one at a time. What won't
    fit starts the next step, and a pitch the step already holds adds nothing,
    since a step keeps each pitch once.
  - A step is `normal`, `rest` (visited, silent) or `skip` (never visited).
- **Size:** Small 4×4 (steps 0–15) or Large 8×8 (0–63).
- **Loop:** `Recorded` (up to the last step with notes, CCs or a rest), `All`,
  or `Custom` (loops back after a chosen step).
- **Pace:** 16 bars down to 32nd triplet.
- **Direction:** Forwards, Backwards, FwdBwd, BwdFwd, Random, Random+ (no
  repeats).
- **Sync Voices:** each advance resets every voice's pattern, rule cursor and
  phase.
- **Transpose (setting):** ±24; notes starting while Transpose is held are transposed.
- **Queue:** clicking a step while playing makes it the next step.

### Jumps (one per step)
- Destination (or none) and Normal (where to go on failure; default "next").
- In the step editor, hidden until **+ Jump rule** (beside Add note) is
  clicked or the step has a jump; then one row — Rule, Destination, Normal,
  each target picked with a crosshair icon button — whose X resets the whole
  jump. The button goes while the row shows. Pick and every X in the centre
  column are bare icon buttons, filled only on hover (or, for Pick, while
  picking).
- Rules: Always · 1x–7x (succeed N times, fail once) · 2:2–8:8 (succeed on the
  Nth visit) · 10–90% · Last · Not Last.

### Voices (×4)
- Enable, Pace (plus six golden-ratio paces, ~1.618× the straight note),
  Length (gate 10–100%), Transpose (±24), Velocity, Channel.
- **Rules:** Nth, Lowest, Highest, Random, Up, Down, UpDown, DownUp, UpDown+,
  DownUp+ (ends repeat), Rise (up 2, down 1), Fall (down 2, up 1).
- **Pattern:** 1–16 dots, each on/off with options:
  - Articulation: none / hold (sustain through the dot) / tie (legato overlap)
  - Accent: none / + / − · Ratchet: 1–4 hits · Probability: 10–100%
  - Velocity: the voice's, unless the dot has its own (set in the Velocity
    lane, §5.6, or typed in its options, where it is kept exactly and is an
    accent only on that accent's level). An accent moves it by the *accent amount*, a setting of the
    machine (General, 1–64, default 20).
  - Condition: Always, 2:2, 3:3, 4:4, 1x, 2x, 3x, Last, Not Last
  - Plays only when both probability and condition pass.

### Actions (momentary, optionally latching)
- **Hold:** the step stops advancing; voices keep playing.
- **Sync:** the selected voice plays at the sequencer's pace, one dot per
  sequencer tick, while held.
- **Flip:** reads the loop down its columns instead of along its rows: the same steps, in column order (see `viewIndex` in `packages/core/src/engine/loopRange.ts`).
- **Transpose:** transposes new notes by the Transpose setting.

### Step editor, recording, undo
- **Step editor:** edit notes by hand (typed as a name or stepped, transpose
  ±1/±12 — a bare letter keeps the octave, anything outside MIDI's range is
  refused) and the step's CCs, each an **envelope** across the step (below).
  A step's CC belongs to no voice, so it goes out on its own channel to every
  output. Copy/paste steps.
- **Velocity & CCs:** a tab per voice's **Velocity** — a line through its
  notes' velocities — and a tab per CC envelope on the step. Tabs that don't
  fit the row go in a menu (the count and a chevron) before the +, which
  stays on the row; the open tab is always kept on it. The row above the
  graph holds a Velocity tab's voice velocity, shared with the Voices panel
  — a note's velocity goes out with the note, so the lane has no channel —
  or a CC's number and channel, 1–16. No two voices may share a channel: a
  channel another voice has passes on to the next free one. A CC added from
  a tab goes out on that tab's channel (a Velocity tab's is its voice's).
- **Velocity lane:** edited like an envelope, with the same Edit and Draw
  tools and B key, but its points are the voice's notes: drag a point, or a
  stretch of line to raise the notes at both ends; click a point to return
  its note to the voice's velocity; Draw paints every note a stroke crosses.
  No point can be added. A point is its dot's velocity, so every point from
  that dot moves with it.
  Dropped within a quarter of the accent amount of the voice's velocity plus
  or minus that amount (±5 at 20), it snaps onto that accent; near the
  voice's own, onto a plain dot; anywhere else it is the dot's own velocity,
  kept as an offset from the voice's. The dot's size shows the level its
  velocity is nearest — plain, + or − — so small changes leave it alone.
  Dashed lines mark the accent levels.
- **CC envelopes:** a tab per CC (number and channel typed or stepped), each
  an envelope in the manner of Live's: breakpoints joined by straight lines,
  the value held before the first point and after the last, two points at one
  time making a jump. Time is in beats from the step's start, so an envelope
  keeps its timing when the pace changes: a shorter step plays only what
  fits, a longer one holds the last value. It is drawn over a read-only piano
  roll
  of the notes the step plays — rendered from the voices, so pace, dots,
  ratchets, length and rule all show, in each voice's colour. Hovering the line,
  or dragging, shows the envelope's value under the mouse.
  - *Edit:* click the line to add a point on it, double-click anywhere to
    place one, drag a point (never past its neighbours; a straight vertical
    drag keeps its time), drag the line to raise or lower a segment, click a
    point to delete it. *Draw* (B while the graph has focus): drag to paint, one flat value per grid cell crossed, cells a quick
    stroke skips filled in along it, as Signal's pencil does. Points snap to
    the grid (1/4 to 1/32, and triplets) unless Alt is held. A drag is one
    undo entry.
  - *Playback:* on landing each envelope sends its opening value, in list
    order and before that beat's notes — including on rests, never on skips,
    and again each time round while Hold keeps the step. It then follows its line, read
    live every 1/48 beat and sent only when the whole value changes, so an
    envelope redrawn mid-step is heard at once. A one-point envelope is
    exactly the CC event it replaced; older files open that way.
- **Recording:** from MIDI input, the on-screen keyboard or the computer
  keyboard; a step fills to Step Notes before moving on; overdub while
  playing; rest & advance,
  back & clear, octave, and a Clear menu. Controllers go into the step's
  envelope for that CC and channel (§5.6): while playing, where they are
  heard; stopped, into the record target in the order played. Commands such
  as All Sound Off, and the RPN and bank-select machinery, are not recorded.
- **A take ends** on Play, Save, Save as, New, Open and a step's Clear. Play
  first: steps recorded while stopped are heard back without what is played
  over them being written in — Record can be armed again once playing, which
  is how a knob is recorded as a curve. The file actions and Clear end it
  before they act, so a save writes the patch as the take left it and the
  take and the action are never one undo entry. Auditioning a clicked step
  doesn't end it, or picking where to record would.
- **Undo/redo:** every patch change; a drag or a recording take is one entry.

### Mod Outs (8 CC streams)
The sequencer's own motion sent out as CC. Deferred, and described in
[NEXT.md](NEXT.md); the engine half of it is already in place.

### MIDI I/O
- Outputs are ticked, any number at once: every ticked port takes the whole
  sequence, and a voice can name one port of its own besides.
- Inputs are ticked the same way, so several keyboards can play at once.
- The All output de-duplicates notes: one note-on for simultaneous identical
  notes, a note-off before a retrigger, and the final note-off only when the
  last voice releases.
- An **input filter** decides what the ticked inputs may send in: which
  channels, which notes (a range), transposed by so many semitones, and which
  controllers. It describes the rig rather than the music, so it lives with
  the settings and never enters a patch.
- **MIDI clock out**, on unless it is turned off: start, 24 ticks to the
  quarter note and stop, to every port taking the whole sequence.
- **Tempo in**, off unless it is turned on: a clock arriving at a ticked input
  sets the tempo, and only the tempo. Start and stop are ignored, so the
  transport stays midiseq's own.
- **Ableton Link** through a small local bridge (§3.5), so midiseq shares a
  tempo and beat grid with Live, Signal and other Link apps on the machine or
  LAN. Without the bridge running, everything else still works.
- A **built-in sound** for playing on its own, so the app makes music with no
  other software (§7). MIDI output stays the primary path.
- MIDI access is requested when the app starts; browsers that block it show a
  hint and an Enable MIDI button that asks again from a click.

---

## 2. Stack & conventions (from Signal)

| Concern | Choice |
|---|---|
| Repo | pnpm workspaces + Turbo: `app/` and `packages/core` (`@midiseq/core`) |
| Build / test | React 19, TypeScript, Vite 7, Vitest 4 (jsdom), Testing Library |
| Lint / format | Biome with Signal's settings |
| Domain state | MobX stores on a `RootStore`, bridged with `useMobxSelector` / `useMobxGetter` |
| UI state | jotai atoms behind `useXxx()` hooks; settings via `atomWithStorage` (`midiseq.` keys) |
| Mutations & undo | Action hooks record the patch for undo, then replace it with a command's result; history is a MobX store, since the patch itself is MobX. Patches are immutable, so a snapshot is just a reference |
| Styling | Tailwind v4 over a `Theme` exposed as CSS variables (§5.2; Signal itself uses Emotion). Controls are plain elements (select, range, checkbox) rather than Radix, which the current needs don't justify |
| i18n | `use-l10n`, keys prefixed `sequencer-` |
| MIDI | Web MIDI store with hot-plug and name-based port memory; `SynthOutput`-style outputs |

**Browsers:** Chrome/Edge fully; Firefox after a permission prompt; Safari has
no Web MIDI. `localhost` is a secure context. Browsers can't create virtual
ports, so Windows needs loopMIDI to reach Signal or a DAW.

### 2.1 Designing for the Signal tab
- One `SequencerEditor` + `SequencerProvider` pair; standalone `RootView` just
  renders it, and in Signal it becomes a `/sequencer` route.
- Services depend on interfaces (`IMIDIDevices`, `IMIDIInput`, `SynthOutput`) so
  Signal's own MIDI stores can be swapped in.
- Namespaced atoms, storage keys, localization keys and view-scoped shortcuts.
- Separate undo history, so sequencer undo never rewinds the song.
- Only theme tokens; new colors are added as Theme fields.
- `ClockSource`: Internal | MIDI Clock In | Host Player (later).

---

## 3. Architecture

```
app/
  components/  SequencerEditor, TopBar, SequenceRow, SequenceGrid, VoicePanel, ...
  hooks/ actions/ stores/ (RootStore, SequencerStore, MIDIDeviceStore)
  services/    SequencerPlayer, OutputRouter + AllOutDedupe, MIDIOutput/Input,
               MIDIRecorder, ClockIn/Out, AutoSave, IndexedDB, FileService
  webmcp/      the tools an agent in the browser calls (§5.7)
packages/core/
  entities/    types, paces, defaults, PatchSchema (validate.ts), noteName
  engine/      Engine, direction, loopRange, jumpRules, voiceRules,
               patternConditions, modOuts, rng, runtime, events
  commands/    (milestone 3)   file/ (milestone 8)
```

- **Engine:** pure TypeScript, no MobX. `render(toBeat)` returns timestamped
  events in floating-point beats (so golden paces stay exact); all mutable
  state lives in a runtime object and randomness is seeded.
- **Timing:** the player ticks every 25 ms with ~100 ms lookahead, converts
  beats to `performance.now()` timestamps and calls `port.send(bytes, ts)`.
  The tick comes from a Web Worker, because browsers throttle main-thread
  timers in background tabs and midiseq usually sits behind Signal. Stop
  clears queued messages, releases held notes and sends All Notes Off both
  immediately and after the last scheduled message (not every browser can
  cancel queued MIDI).
- **Deadline first:** a tick sends what is due before anything for show. The
  engine is snapshotted as each round lands, and the round is played ahead
  from that snapshot for its notes on a worker (`RoundPreviewer`), one at a
  time, soonest first; an edit bumps a revision and plays them again, and
  notes never replace ones from a later revision. A tick up to 20 ms late
  sends what fell due at once; a longer stall pauses the sequence for the time
  lost instead (anchor moved on), so nothing bursts or is dropped: the clock
  keeps its pulse and notes held across the stall end when the sequence
  reaches their ends. `player.stats` records tick durations, gaps, late events
  and stalls.
- **State split:** patch = MobX (undoable, saved); view state = jotai; engine
  runtime and transport = service observables, playhead throttled to animation
  frames.

---

## 4. Data model

```ts
type StepIndex = number   // Large 0..63 (r*8+c), Small 0..15 (r*4+c)
interface StepJSON { notes: number[]; envelopes: EnvelopeJSON[]; state: "normal"|"rest"|"skip"; jump: JumpJSON }
interface EnvelopeJSON { id: number; cc: number; channel: number; points: { time: number /* 0..1 of the step */; value: number }[] }
interface JumpJSON { rule: JumpRule; dest: StepIndex | null; normal: StepIndex | null }
interface LoopJSON { mode: "recorded"|"all"|"custom"; end: StepIndex }
interface VoiceJSON { enabled; pace; length; rule; transposeAmt; transposeFit; patternLength; pattern: PatternStepJSON[16]; velocity; channel }
interface PatternStepJSON { on; articulation; accent: "none"|"+"|"-"; velocityOffset /* from the voice's velocity */; ratchet; probability; condition }
interface PatchJSON {
  version: 1; name; size: "small"|"large"; loop: LoopJSON
  syncVoices; pace; direction; transposeAmt; tempo
  steps: StepJSON[64]; voices: VoiceJSON[4]; modOuts: ModOutJSON[8]
}
```
Machine settings (ports, clock, accent amount, latch options, theme) are local
and never saved in the file.

### 4.3 File format (`*.midiseq.json`)
```jsonc
{ "format": "midiseq", "version": 1, "app": {...}, "savedAt": "...",
  "patch": { /* PatchJSON */ }, "ui": { "selectedVoice": 0, "selectedStep": 0 } }
```
Pretty-printed; validated on open (validate.ts); migrations by version; File System
Access API with a download/upload fallback; dirty tracking and unload warning;
localStorage autosave for crash recovery; presets stored in the same format.

---

## 5. Milestones

| # | Milestone | Done when | Status |
|---|---|---|---|
| 0 | Scaffold | Themed layout runs; check and tests pass | ✅ |
| 1 | Core engine | Every rule covered by tests; deterministic renders | ✅ |
| 2 | Player + MIDI out | A fixture patch plays in time on a loopMIDI port | ✅ |
| 3 | Recording + step grid | Record and overdub from a hardware keyboard | |
| 4 | Core UI + commands + undo | Every setting editable, heard live, undoable | ✅ |
| 5 | Step editor | Build a sequence by hand; CCs arrive on landing | |
| 6 | Jumps, actions, step options | All jump and pattern-option rules usable from the UI | ✅ |
| 7 | Settings & MIDI clock | Follows Signal's MIDI clock over loopMIDI, and drives it | |
| 8 | Files & presets | `.midiseq.json` round-trips; crash recovery works | ✅ |
| 9 | Signal workflow & polish | Record midiseq live into Signal while synced | |
| 10 | Standalone sound | midiseq plays on its own, with an instrument per voice | ✅ |
| 11 | Tailwind | Every component styled with utilities; Emotion gone | ✅ |
| 12 | Custom themes | A theme can be authored, saved, exported and re-imported | |

---

## 5.1 Standalone sound (milestone 10)

Today midiseq only sends MIDI, so it needs Signal, a DAW or hardware to be
heard. A built-in sound makes it playable on its own — and makes the app
demonstrable without setting up a port first.

**Voiced the way Signal voices tracks.** Signal plays its tracks through a
SoundFont synth on an AudioWorklet: one synth instance, notes addressed per
MIDI channel, each channel set to a General MIDI program. We do the same, with
a voice's channel deciding its instrument, so the four voices can be four
different instruments.

- **`SoundFontSynth`** — loads an `.sf2` file, renders on an AudioWorklet, and
  takes the same messages a port does.
- **It plugs in as another output.** `OutputRouter` already sends to anything
  matching `MIDISink`, so the synth becomes a sink beside the MIDI ports:
  **All**, a specific voice, or off. No change to the engine or the player,
  and the same timestamps drive both, so internal and external stay together.
- **Instrument per voice** — a General MIDI program picker per voice, saved in
  the patch, sent as a program change when it changes.
- **Loading the SoundFont** — bundle a small GM set, and let a local `.sf2`
  be opened. It loads lazily, on the first note or when the synth is switched
  on, so startup stays quick.
- **Latency** — Web Audio adds output latency that a MIDI port doesn't. The
  player already schedules by timestamp; the synth converts those to the audio
  clock, with a small fixed offset so both paths line up.
- **Levels** — a master volume, and mute per voice for quick A/B while
  arranging.

**Done when:** pressing Play with no MIDI port configured makes music, each
voice can be given its own instrument, and playing to a port and to the
built-in sound at once stays in time.

## 5.2 Tailwind (milestone 11)

Emotion goes; every component is styled with Tailwind utilities. It runs
before the UI milestones still open (3, 5, 7, 9) rather than after them, so
their new UI gets written once in utilities instead of written in Emotion and
converted a second time.

**A divergence from Signal, deliberately.** Signal still styles with Emotion,
so the Signal tab in §2.1 has to survive the difference — and it can. Tailwind
v4 needs only its Vite plugin and one stylesheet import in the host, and
importing just the `theme` and `utilities` layers leaves Preflight out, so
Tailwind's reset never touches Signal's own elements. Utilities generated for
the sequencer are inert wherever they aren't used.

**The theme moves into the stylesheet.** Every `Theme` field was already
published as a CSS variable, and Tailwind v4 takes its tokens from CSS
variables, so the palette itself becomes the source: raw values as
`--midiseq-*`, with Tailwind's tokens aliased to them so a utility resolves
through the live value. Switching themes stays a runtime swap needing no
rebuild, and becomes a `data-theme` attribute on `<html>` in place of Emotion's
`ThemeProvider`. Nothing in TS needs a colour any more, not even `jumpColors`:
a jump's dot is given `var(--midiseq-jump-N)`, so `Theme.ts` keeps only the
names of the themes that exist.

**Values known only at runtime** — a jump's colour, a popup's position — can't
be class names. They keep the pattern the grid already uses: a custom property
set in `style={{}}`, read by a utility such as `bg-[var(--jump-source-color)]`.

**The awkward parts**, in order: `VoicePanel`'s pattern dots, whose `::before`
tails and `::after` corner marks carry real meaning; `SequenceGrid`'s 2000px
breakpoint, which becomes a `--breakpoint-*` token; the scrollbar rules, which
stay hand-written CSS in the global stylesheet; and `Slider`, whose track and
thumb are vendor pseudo-elements no utility can name, so they stay CSS too.
`Toggle` does go to utilities, its knob driven by `peer-checked:`.

**Shape of the work:** add `@tailwindcss/vite` and a `styles.css` holding the
layer imports, the theme tokens and what stays hand-written; convert
`components/ui/` first, since everything else is built on it; then a component
per commit; drop `@emotion/*` and the `jsxImportSource` from the Vite config
last.

**Done when:** no `@emotion` import remains, the app looks as it does now in
both themes, and the tests still pass — none of them assert on styles or class
names, so they should go through untouched.

## 5.3 Custom themes (milestone 12)

Two themes ship today, hard-coded as TS objects. Milestone 11 leaves every
colour as a CSS variable, which is most of what a theme editor needs: writing
a new value onto the root recolours the app live, with no rebuild and no
reload. This follows it for that reason.

**Seeds, not 28 colour pickers.** `Theme` has 28 fields, and asking anyone to
fill them all in is a way of making sure nobody does. A theme is authored from
a few seeds — background, text, accent, and whether content sits light on dark
— and the rest is derived, because the shipped themes are already derivations:
the dark theme's three greys are one hue at 13%, 16% and 22% lightness. Derive
in OKLCH rather than HSL, so a step in lightness looks like the same step at
every hue; Tailwind v4 works in OKLCH already. Any derived token stays
overridable on its own, for whoever does want all 28.

**Jump colours are the exception** — eight hues that have to stay clear of each
other, of the accent and of the record red. Generate them by rotating hue at
even spacing with those two excluded, and let the set be edited by hand.

**Warn, don't block.** A theme can be made unreadable. The editor reports the
contrast of text on background, and of the accent's content colour on the
accent, and says when a pair falls under the readable threshold — a warning,
not a veto, since a deliberately dim theme is the author's business.

**Stored with the settings, never in the patch.** A theme belongs to the
person, not to a piece of music, so it lives under `midiseq.theme` in local
storage beside `themeType` and never enters `.midiseq.json`: opening someone
else's sequence must not repaint your app. Themes take the versioned envelope
§4.3 already defines, so one can be exported and imported as
`*.midiseqtheme.json`, validated on open and migrated by version. The stored
setting today is `{ themeType }`, so reading an older one has to keep working.

**In the Signal tab**, the sequencer follows Signal's theme by default. A
custom theme applies by writing its variables onto the sequencer's own root
element rather than the document's, so it recolours the tab and leaves the
rest of Signal alone.

**Done when:** a theme can be made from a handful of colours, is seen live
while being edited, survives a reload, exports and re-imports, and the
built-in dark and light are still there untouched as the starting points.

## 5.4 Settings dialog and input filter (part of milestone 7)

Everything about the rig moved out of a toolbar popup and into a Settings
dialog, on Signal's pattern: a list of pages down the left, the page beside
it. **General** holds the theme, which until now had no UI at all. **MIDI**
holds the ports and the filter.

**Ports are ticked, not picked.** Inputs and outputs are both checkbox lists,
so several keyboards can play in and several ports can take the sequence at
once. A voice can still name one port of its own, which is the one thing a
flat list can't say. A port that was ticked but is now unplugged stays on the
list, shown as disconnected, so its tick can be seen and taken off.

**The input filter** decides what the ticked inputs may send in: the channels
it listens on, the range of notes it keeps, a transpose applied after, and
which of the 128 controllers are allowed. The range is judged on the note as
it arrived and the transpose applied after, so a note and its note-off are
always treated alike and nothing is left sounding.

**Where it lives.** None of this is the music — it describes the keyboard and
the ports — so it is kept with the other settings in local storage and never
written into a patch, on the same reasoning as themes in §5.3.

**What the CC filter governs** is which controllers recording writes into
envelopes (§5.6). CCs pass the channel list too, but the note range and the
transpose are about notes and never touch one: a CC keeps its number and its
value, whatever those are set to.

## 5.5 MIDI clock (part of milestone 7)

**Sending.** While playing, the player schedules a clock byte every 1/24 beat
on the same grid the notes use, so the clock bends with a tempo change exactly
as the music does. Start goes out when play begins and stop when it ends, to
every port taking the whole sequence — a single voice's port has no part in a
transport.

**Taking a tempo, not a transport.** Slaving the whole transport to an
incoming clock was built and taken out again: it made playing and stopping
depend on another machine for no gain. What came back is narrower — the tempo
alone. A tick advances an average over the last 12 intervals, which follows a
change within a beat without lurching on one late message, and a gap over half
a second is a pause rather than a slow tempo, so the average starts again.
The result lands in the patch, where the tempo field shows it, and only when
the whole number changes: a steady clock writes once and then says nothing.

**What is not there yet:** song position pointer, and a tempo field that says
it is being driven from outside rather than simply being overwritten.

## 5.6 CC envelopes

**Breakpoints, not a value per grid cell.** Like Live, an envelope stores
points joined by segments, so a slow sweep is two points however fine the
grid. Draw mode's flat steps are only what the paint stroke writes — pairs of
points — and a run painted at one value keeps just its ends.

**Time is in beats.** A point's time is beats from the step's start, so an
envelope keeps the timing it was drawn or recorded with when the pace
changes. A shorter step plays only what fits and the rest waits, kept, for
the pace to grow back; a longer one holds the last value to its end. The
editor draws the step as it is now, so a point past a shortened step lies off
its right edge with the line running out to it. (Times were first stored as
fractions of the step, so an envelope stretched with the pace; that was
reversed, and files written then are read by scaling each time by the pace
they were saved with, so they sound as they did.) The grid is laid over the
step in note values, so a 1/16 grid on a one-bar step is sixteen cells and on
a quarter-note step four.

**Read live, sent on change.** The engine samples the step's envelopes every
1/48 beat — the grid every pace sits on — from the patch as it is now, not as
it was on landing, so drawing while the sequence plays is heard straight
away. It sends a CC only when the rounded value moves, so a flat line costs
one message per landing.

**The notes underneath** are the step rendered once through the engine, as a
clicked step is auditioned: every voice starting together on its first dot.
Chance and the random rules use a fixed seed, so the picture holds still
while editing. The keys run exactly from the lowest note anything plays to
the highest: the grid's keys, and those keys moved by each playing voice's
transpose. They are taken across every step rather than the step on show, so
the roll doesn't jump from step to step; setting a key or a transpose beyond
them moves that edge. (Keeping to the grid's keys alone, tried first, hid
voices whose transposes took them outside.)

**Velocity is the dot's.** Notes come from pattern dots, and a voice's
pattern plays on every step, so a velocity point edits its dot: every point
from that dot, on this step and every other, moves with it. The lane first
drew bars, as Signal does; it became a line so velocity edits the way the CC
envelopes beside it do. The dot keeps an
offset from its voice's velocity rather than a value of its own, so moving
the voice's velocity moves every point, and an accent stays an accent — its
size set by the accent amount, not frozen at what it was when drawn. The dot
is drawn big or small for its accent, and a velocity of its own shows as
whichever level it is nearest, as drawn or after the voice's velocity or the
accent amount moves under it. A snap of ±2, the first version's, proved too
tight to find with a mouse; a quarter of the accent amount gives each level
a pull that grows with the gap.

**Recording a knob.** Armed, a controller goes into the step's envelope for
that CC and channel, made if the step has none. While the sequence plays it
writes where it is heard: on the step sounding — the stored step, so Flip is
honoured — at the playhead's place in it, measured exactly as the engine
reads envelopes, so a point plays back at the moment it was played. It
replaces the curve from there to the step's end with what is played, the last
value holding: latched rather than touch, since a MIDI knob has no "let go".
Moving on to another step starts again there, and a step no knob touched
keeps its envelope. Stopped, there is no playhead to place a value against,
so a controller records the way notes do: into the record target, in the
order played, every value this take has sent spread evenly across the step
at the pace it has then. A sweep becomes a ramp over the step, and one value
alone is the value it lands on. (Keeping only the last value, tried first,
made a knob turned while stopped look as if it had recorded nothing.)

Only a control's position is recorded. The channel mode messages, 120–127,
are commands; bank select and the RPN and NRPN numbers with their data entry
mean something only in sequence with each other. A sequencer sends all of
them on every channel when it starts and stops — which, recorded, made
sixteen tabs of All Sound Off. Where one CC does arrive on several channels,
each is its own envelope and its tab names the channel.

A knob recorded into the step on show opens its tab, once per knob, so its
values are seen arriving; a tab clicked away from stays away until a
different knob moves.

Points are put on the 1/48-beat grid the engine reads on, a burst within one
slot keeping only its last, and a stroke is thinned before it is laid down.
Kept exactly, knob messages arriving unevenly in time turned a steady sweep
into a staircase — 20 handles on one measured — so a stroke may be thinned by
up to two in 127, which left that sweep with three and keeps any real bend.
A rest keeps its state when a CC is recorded onto it, since a rest still
plays its envelopes. A take, notes and controllers together, is one undo.

**What is not there yet:** selecting and moving several points at once;
Live's inserting points at a time selection's edges when a segment is
dragged (there is no time selection); and, with Sync Voices off, the piano
roll still shows each voice
from its first dot, where in play it carries on from wherever it was.

## 5.7 Agents (WebMCP)

[WebMCP](https://webmachinelearning.github.io/webmcp/) lets a page offer
tools to an agent in the browser: each a name, a description, a JSON Schema
for its input, and a function. midiseq registers fourteen on
`document.modelContext` while the editor is shown, and takes them away with
it; a browser without WebMCP is offered nothing. WEBMCP.md has each tool's
input, how to try them, and how they're built.

**The app's own controls, not a second API.** A tool edits the patch as the
UI does — a core command's result, with the old patch pushed onto the undo
history first — so the edit shows at once, marks the file unsaved, and
undoes in one step however much the call changed. A call that changes
nothing leaves no entry. The step or voice edited is selected, as a click
would select it, so the person sees the edit land.

**Few tools, each a whole job.** Every tool costs the agent context, so
they follow the patch's shape rather than its controls: one reads
everything; `set_steps` changes any number of steps — notes, state, jump,
envelopes — and `set_voices` any number of voices, dots included, as
`set_modulations` does any number of modulations. The transport, recording,
the actions, selecting a step, undo, redo and clearing are tools of their
own. The step menu's copy, paste, insert, clear and delete are one tool,
`step_menu`: a call an action, as the menu is a click an item, since moving
steps renumbers the ones after them.

**Numbered and named as the app shows them.** Steps, voices and dots count
from 1; notes are names, though a MIDI number is taken too; paces and rules
take their ids or their labels; a scale is "A minor". The agent shouldn't
have to work out what the app can.

**Strict, and saying why.** The browser checks nothing against the schemas,
and tells an agent only that a tool failed, never why. So every field is
checked here, one a tool doesn't take is refused rather than ignored, a call
that can't be done whole changes nothing, and what went wrong comes back as
the result, for the agent to read and put right. Null counts as left out,
as some agents send every field. What the person wrote — the patch's name,
its file's — is marked as content the page didn't write.

**Heard or not.** A page's audio starts only from a click or key press, and
an agent calling `play` is neither, so its result says when the built-in
synth is waiting for one, as it says when nothing is routed at all.

**Modulations in the setting's terms.** A modulation is read and made with
its setting's own values — a pace, a length in percent, "A minor" — and
every one comes with the CC value that stands for each of them, so an agent
can draw an envelope that sets the setting exactly, rather than working the
spread out.

**Shared with the person.** A step the agent copies is the one the app's
Paste puts down, and the other way round. Recording is the person's to play
into: an agent can start a take and choose where it goes, and the take is
one undo, as the Record button's is.

**What is not offered:** saving, opening and exporting, which need a file
picker and so a person's click; and the settings, which describe the rig
rather than the music.

## 6. Decisions

| Topic | Decision |
|---|---|
| Playable range | Loop setting: Recorded / All / Custom end step |
| Hold vs Tie | Hold sustains with no retrigger; Tie overlaps into the new note |
| Grid sizes | 4×4 and 8×8 only |
| Notes per step | Step Notes, 1–4 with one per voice as the ceiling, default 4. Recording fills to it before advancing |
| Step CCs | Envelopes across the step, replacing plain CC events: the opening value on landing, then the line, sent as it changes |
| Signal integration | loopMIDI now; a Signal tab later |
| Ableton Link | Not possible in a browser |
| Built-in synth | A SoundFont synth, voiced the way Signal voices tracks, so the app plays on its own (§5.1). MIDI output stays primary |
| Styling | Tailwind, though Signal uses Emotion. Utilities over the theme's CSS variables, with Preflight left out so the Signal tab stays safe (§5.2) |
| Themes | Custom themes are authored from a few seeds and derived in OKLCH. They live with the settings, never in the patch file (§5.3) |
| Agents | WebMCP tools that act as the UI does: each call one undo, numbered from 1, refused whole with a reason (§5.7) |
