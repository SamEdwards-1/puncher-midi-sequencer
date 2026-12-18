# PUNCHER

A browser MIDI step sequencer with **decoupled voices** and **conditional
jumps**. The sequencer walks a grid of polyphonic steps at its own pace, while
four voices read whatever step is current at *their* own paces, each with its
own rhythm pattern and note-picking rule. The result is a small amount of
input turning into a lot of music.

It plays through a built-in SoundFont synth, and sends MIDI to anything on
your machine — [Signal](https://signalmidi.app), a DAW, or hardware — and
records from any MIDI keyboard.

![The PUNCHER window: sequencer settings above the grid, the step editor, four pattern lanes with Voice 1 open, and the piano roll below](screenshots/midiseq.png)

Reading the window above: the **sequencer**'s settings are on the left, the
**grid**, the selected step's **editor**, the voices' **patterns** and the
**piano roll** in the middle, and the **voices**' settings on the right. The
coloured marks on steps 3, 8 and 12 are jumps — each pair shares a colour, the
source marked at its top right and the destination at its bottom right, so 3
jumps to 6, 8 to 1 and 12 to 14. Step 11 is a rest and step 15 a skip. Step 8
is selected, and its four notes are listed in the step editor's header, the
G#3 in red as it's outside the patch's A minor. Under it, each voice's pattern
is a lane of dots in sixteen shared columns; the shaded runs are the dots each
voice plays on that step, and the chevrons above two of them mark voices
sounding the same note at once. Voice 1 is open on its seventh dot, a
ratchet, with the dot's options in a strip under its dots, and the roll below
rings that dot's notes.

## Requirements

- **Chrome or Edge.** Firefox asks for permission each session; Safari has no
  Web MIDI at all.
- **Node 20.19+ or 22.12+** to run it.
- **A MIDI port**, to play other instruments. On Windows that usually means
  [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) — a free
  virtual cable — unless you have hardware plugged in. Browsers can't create
  ports of their own. The built-in synth needs none; the first time it's
  switched on, it fetches the MuseScore General SoundFont and keeps it in the
  browser.

## Running it

The support website lives in `site/` alongside `app/`. Run it separately with
`pnpm --dir site dev` and open http://localhost:3001. See
[the site README](site/README.md) for its build, app-link configuration, and theme tokens.

The repository uses [pnpm](https://pnpm.io) workspaces; `packageManager` in
`package.json` pins its version, which `corepack enable` (once, with Node 24
or earlier) or `npm install -g pnpm` provides.

```bash
pnpm install
pnpm start
```

Each git worktree gets its own `node_modules`, so `@midiseq/core` resolves to
that worktree's own `packages/core`, while pnpm hard-links every package from
one store on the drive: a worktree's `pnpm install` downloads nothing and takes
almost no extra disk.

Then open the address it prints — http://localhost:3000, or the next free
port if something else already has it — and allow MIDI when the browser asks.

## Setting up MIDI

midiseq plays through its own built-in synth, through other instruments over
MIDI, or both. All of it is set in **Settings → MIDI**.

1. **To hear it straight away,** tick **Built-in synth** under **Outputs**.
   Each voice can then have an instrument of its own (see
   [The built-in synth](#the-built-in-synth)).
2. **To play something else, make a port.** In loopMIDI, add a port and call
   it something like `midiseq out`. Add a second one if you also want to
   receive clock.
3. **Point something at it.** In Signal, open its MIDI settings and enable
   `midiseq out` as an input. In a DAW, arm a track whose input is that port.
4. **Tick it under Outputs.** Every ticked output takes the whole sequence,
   each voice on a channel of its own — no two voices can share one — so one
   port can play four instruments, one to a channel.
   - Under **Voice outputs**, a voice can also go to a port of its own,
     alongside the ticked outputs. Leave the outputs unticked and give each
     voice a port to keep the four apart — though the steps' CCs and the
     clock go only to ticked outputs.
5. **To record,** tick your keyboard under **Inputs**; several can be ticked
   at once. The **Input filter** below decides what they may send in: which
   channels, which notes — a range, and a transpose — and which CCs.

If it says the browser blocked MIDI, allow MIDI devices in the site's
settings (the icon at the left of the address bar), then press **Try again**.
Until an output is ticked, the top bar says nothing is routed.

<img src="screenshots/settings-midi.png" width="738" alt="Settings → MIDI: a keyboard ticked under Inputs; the built-in synth and a loopMIDI port, midiseq out, ticked under Outputs; a port for each voice; modulation CCs; MIDI clock">

## Using it

### The window

**Transport.** **Play** starts the sequencer and **Record** arms recording.
While it plays, **Pause** takes Play's place and holds the steps and the
playhead where they are until Play plays on from there, and **Stop** comes in
to its left, which also silences anything still sounding. The tempo,
20 to 400 BPM, can be stepped, dragged or typed straight into. On the left,
the **File** menu starts a new patch, opens and saves, imports MIDI, exports
it — the sequence or one step — and renders it to audio, the **Edit** menu
holds **Undo** and **Redo**, and **Settings** opens the settings. When
nothing seems to happen, the right of the bar says why: nothing is ticked to
play through, nothing to record from, or the built-in synth is still starting.

<img src="screenshots/file-menu.png" width="417" alt="The File menu: New, Open, Save, Save as, Import MIDI, Export MIDI, Export Step MIDI, Render Audio">

**Numbers.** A number can be stepped with its **−** and **+**, typed straight
into, or dragged up and down: slowly for one at a time, quickly to sweep its
range. A drag is one undo.

### The grid

Each tile is a step holding up to four notes, one for each voice to draw
from, and any number of CC envelopes; its number brightens once it has notes.
Clicking one selects it, sounds it, and shows it in the step editor. While
the sequence plays, a click also queues that step to come next — or, while
recording, moves where the recording goes. Turn **Audition step** off if
you'd rather click silently. The step playing lights up, and while recording,
the step being recorded into has a red ring. The step editor follows the
sequence as it plays, showing each step as it sounds, and a pause holds it
on the step it paused on. Following leaves your selection alone: **Stop**
goes back to the step you had selected, or the last one you clicked while
it played.

<img src="screenshots/grid.png" width="600" alt="The grid with step 8 selected, colored jump markers, a rest on step 11 and a skip on step 15">

A step can be a **Rest** — visited, but silent bar its CCs — or a **Skip**,
never visited. Set it in the step editor.
Any step can be dragged out of the grid as a MIDI file (see [Files](#files)).

The grid, the step editor, the voices' lanes and the piano roll scroll
together. The grid starts no taller than leaves everything under it, down to
the roll, in view. As you scroll down, it stays at the top and shrinks to a
compact size while the rest carries on underneath it; the action buttons,
once under the grid, wait as icons in its title bar. Scrolling on makes the
roll taller, its bottom staying at the window's, until the lanes and the roll
fill the view under the grid. Where they don't fit there — a short window, or
a voice open — the lanes push the grid up out of the way, so they are never
under it.

### The sequencer

Down the left are the sequencer's own settings:

- **Size** — how many steps the grid has, 1 to 64, laid out as near a square
  as they go. Steps past the size are kept for when it grows again.
- **Pace** — how long each step lasts, from 16 bars down to a 32nd-note
  triplet.
- **Direction** — Forwards, Backwards, Fwd / Bwd, Bwd / Fwd, Random, or
  Random+, which never plays the same step twice running.
- **Loop** — **Recorded** plays up to the last step with notes, CCs or a
  rest; **All** plays every step; **Custom** loops back after the
  **Loop end** you give it.
- **Sync voices** — every step starts each voice from the first dot of its
  pattern (see [Voices](#voices)).
- **Notes per step** — how many notes a step holds, 1 to 4; recording fills a
  step to it.
- **Scale** and the detected scales under it — see [Scales](#scales).
- **Transpose** — how far the **Transpose** action moves new notes, up to 24
  semitones either way — and its **Scale fit** (see [Scales](#scales)).

<img src="screenshots/sequencer.png" width="1280" alt="The sequencer settings row: size, pace, direction, loop, Sync voices, Notes per step, scale, transpose and Recording fit">

### Scales

Pick a scale under **Scale** — a tonic, and one of ten scales — or click one
of the tags under it: up to four that best fit every note the steps hold,
then **Chromatic**, for no scale. The wand beside **Scale** picks the best of
them. The step editor then draws the scale's keys beside the notes and
shows any note outside it in red; notes entered by hand are let be, only
marked. The envelope editor's keyboard tints the keys in it.

Notes you record are fitted to it as the sequencer's **Recording fit** says, and
every note a voice plays — after its **Transpose** and the sequencer's — as
the voice's **Scale fit** says, whether or not either moved it: **Up** or
**Down** to the nearest note in it, **Exclude** to leave the note out, or
**Ignore** to play it anyway. The envelope editor's piano roll shows the
notes as the voices fit them.

The ten are major, minor, dorian, phrygian, lydian, mixolydian, harmonic
minor, the major and minor pentatonics, and minor blues — so that a
modulation can reach each of them at every tonic, and none, within a CC's
128 values. **Import MIDI** offers the whole library.

### The step editor

The step editor sits under the grid's action buttons. Its header names the
step — "Step 08" — with the scale and the step's pace, its notes at a glance,
**Copy**, **Paste** and **Clear**, and whether the step is **Normal**, a
**Rest** or a **Skip**. The chevron at its left folds the editor down to that
header, leaving more room for the lanes and the roll, and it stays folded or
open from one visit to the next. Open, it lists the step's notes by name, so
you can add, remove, retune or transpose them by hand — a note at a time, or
all of them by a semitone or an octave — beside the scale's keys and how many
notes the voices can play. A note can be typed as well as stepped — `G#5`, or
just `D` to stay in the octave it is already on. Lower **Notes per step** below
what a step holds and the notes past it are dimmed and silent, with **Trim to
limit** to drop them.

Right-click a step in the grid, or long-press it on a touch screen, for its
menu: copy, paste, **Export step as MIDI**, as **File → Export Step MIDI…**
writes it, convert to rest, skip, insert before or after, clear and delete.

Several steps can be selected at once: `Shift`+click a step to select those
between the selected one and it, or drag a box around steps from the space
between and around them (a step itself drags out as a MIDI file). The step
menu, **Copy**, **Paste**, **Clear** and `Ctrl+C` / `Ctrl+V` then act on the
group. A copied group pastes in at a step, the steps after it moving along to
make room; **Insert** makes as many empty steps as are selected, **Convert to rest** and
**Skip** set their state, and **Delete** takes them all out. Each is one undo.
A copy that jumped to another step in the group jumps to that step's copy, in
a colour of its own; one that jumped outside the group still jumps there, and
that step shows a target icon for each jump that leads to it, in a row along
its bottom edge. An empty step between
two steps with notes shows as a rest, its icon in place of the number.

<img src="screenshots/step-editor.png" width="693" alt="Step 8 with E3, G#3, B3 and D4; G#3 is outside C major. The jump rule sits beside Add note below the notes">

**Jumps** are what make a sequence wander. Any step can jump to any other step
when its rule passes — always, every third visit, 25% of the time, and so on.
A jump draws as a coloured pair in the grid: the source marked at its top
right, the destination at its bottom right. Failed jumps fall through to the
next step, or to a "normal" step you choose. A step has one jump, added in the
step editor with **+ Jump rule** beside **+ Add note**: one row holds its rule,
its probability, and the destination and normal step, each picked from the
grid with its crosshair button, and its **X** takes the whole jump away. The
rules are **Always**; **1x**–**7x**, which pass that many times and then fail
once; and **2:2**–**8:8**, which pass on the last of every two to eight
visits. **Probability**, 10% to 100%, is the chance the jump is taken when its
rule lets it be.

### The piano roll and envelopes

Under the voices' lanes are the lane tabs, their tools, the ruler and a piano
roll of the notes the step plays, which takes the rest of the column's height
and its full width, the keys and the value axis at their own widths. Every
voice's notes are in its colour; point at a dot and its notes are outlined,
the notes under the playhead glow, and the selected dot's notes — with those
of the holds and ties joined to it — are ringed, the first named with its
dot, note and velocity ("Dot 7 · B3 · 80").

Each voice has a **Velocity** tab: a lollipop for every note it plays on the
step — its head where the note starts, as high as it plays,
its stem as long as it sounds — over the other voices', dimmed. Drag a head or
stem up or down to set that note's velocity; click a head to return its note
to the voice's velocity; in **Draw**, drag across the notes to paint them. A
note's velocity is its dot's, so every note from that dot moves with it, and
as the notes come from the voices, none can be added. Drop a note near a
dashed line and it snaps onto that accent; anywhere else the dot keeps a
velocity of its own, and grows or shrinks for whichever level it is nearest.
How far an accent reaches is **Settings → General → Accent amount**. A
Velocity tab's row sets its voice's velocity; a CC's sets its number and
channel. When there are more tabs than fit on the row, the rest wait in a
menu at its end, beside the **+**; the open tab always stays on the row.

<img src="screenshots/velocity.png" width="693" alt="Voice 1 velocity controls with the other voices behind; disabled voices remain visible as dashed previews">

CCs each get a tab too, with their own number and channel, and an envelope: a
line of breakpoints drawn across the step, over a piano roll of the notes the
step plays. The **+** adds one, on the channel of the tab it's pressed from.
In **Edit**, click the line to add a point, or double-click anywhere; drag a
point, or drag the line to raise it; click a point to delete it. In **Draw**
(press **B** with the graph focused), drag to paint values across the grid.
In **Erase**, the mouse becomes an eraser: click a point to delete it, or drag
across several. On a stepped line either end of a step, its point or the
corner where it jumps on, erases the step, and the line steps again without
it.
Points snap to the **Grid**, 1/4 to 1/32 or triplets, unless you hold **Alt**.
Point at the line, or drag, and the value there shows beside the mouse. A CC
envelope **Steps** — each value holds until the next point, then jumps, as a
knob's messages do — or **Ramps**, running in straight lines from point to
point; pick one with the buttons beside **Draw**. New envelopes step, and a
knob recorded into one comes back as the steps it sent. Envelopes saved
before this choice existed ramp, as they always did.

<img src="screenshots/cc-envelope.png" width="693" alt="A CC 74 Brightness ramp across step 8, over the voices’ notes">

Down the left is a keyboard with a row for every key, black and white alike,
level with the roll's rows, and beside it a column ruling off each octave
under its C; the key under the mouse names itself, and keys that don't fit
scroll inside the roll. The button in the ruler's corner, over the keys,
collapses the scale to only the keys the sequence plays, and back. The roll's
columns shade in turn — by the bar zoomed out, by the beat or less zoomed in —
and the values read down the right in the envelope's colour, or a Velocity
tab's voice's. The ruler along the top counts the step in bars, beats and
sixteenths; drag on it to zoom and scroll as in Live — up zooms in around
where you pressed, down zooms back out, and sideways scrolls — one at a time,
changing over whenever the drag clearly turns. The pointer hides while you
drag, and a line through the roll marks where you pressed.

An envelope sends its first value as the sequencer lands on the step, then
follows its line until the next — starting over each time round while **Hold**
keeps the step. The open tab stays open as you click from
step to step: on a step without that CC it shows an empty, dimmed lane, and
drawing into it adds the CC there. It stays open, too, as the editor follows
the sequence.

While the step on show sounds — played in the sequence, or clicked with
**Audition step** on — a yellow playhead crosses the roll in time with it,
and again each time round while Hold keeps it.

### Voices

Each of the four voices has its own pace, gate, note-picking rule (up,
down, random, highest, and so on), transpose of up to 24 semitones either way,
scale fit (see [Scales](#scales)), velocity, channel and rhythm pattern — and,
played through the built-in synth, an instrument. Because voices run at their
own pace, a single chord step can become an arpeggio, a bass line and a lead at
once.

**Voice rules.** Each time an active pattern dot plays, its rule picks one note
from the current step's notes, ordered from lowest to highest. Rules that move
through the notes keep their place as the voice plays. A step with no notes is
silent; with one note, every rule plays that note.

| Rule | Note choice |
|---|---|
| **Nth** | Voice 1 takes the lowest note, voice 2 the second lowest, and so on; if there are fewer notes, it takes the highest. |
| **Lowest**, **Highest** | Always take the bottom or top note. |
| **Random** | Pick any note independently each time, including the previous one. |
| **Up**, **Down** | Cycle through the notes in ascending or descending order, wrapping at the end. |
| **Up / Down**, **Down / Up** | Bounce between the ends, starting at the bottom or top, without repeating a note at the turn. |
| **Up / Down +**, **Down / Up +** | Bounce as above, playing each end note twice at the turn. |
| **Rise**, **Fall** | Alternate a move of two note positions up and one down, or two down and one up, wrapping around. |
| **Outside In** | Alternate from the lowest and highest notes toward the middle, then repeat. |
| **Inside Out** | Start at the middle (the lower middle note with an even number of notes), alternate above and below it toward the ends, then repeat. |
| **Ends** | Alternate the lowest and highest notes. |
| **Shuffle** | For an unchanged chord, play every note once in a random order, then reshuffle. Where possible, the first note of a new order differs from the last note of the previous one. |
| **Walk** | Start on a random note, then move one note position up or down at random; at an end, move inward. |
| **No Repeat** | Pick randomly from notes with a different pitch from the last one played; if none is available, repeat it. |

Every voice's pattern shows at once, a lane each under the step editor, 1 to
16 dots long in sixteen columns the voices share, so the patterns line up.
Click or tap a dot to select it and open its voice without changing its state.
Click or tap the selected dot again to turn it on or off. Right-click or
long-press always selects without switching it. The
lane grows into a card in the voice's colour, with numbered dots, its pace,
gate and rule under its name, and the dot's options in a strip under the
dots — on or off, articulation, accent, velocity, ratchet, probability and
condition — and its copy, paste, shift, swap, insert and reset as buttons at
the strip's right end, or behind the **⋯** button where the strip is too
narrow for them. Click or right-click another of its dots to edit that one
instead, or use the arrow keys, Home and End to move along them; the close
button at the card's corner, or Escape, puts the voice back in its row. The
other voices shrink to rows of small dots that still show every edit. A
velocity typed there is kept exactly — an accent only if it lands on one.
The articulation, ratchet, probability and condition each have a gear while
you point at them, to drive them from a CC (see [Modulation](#modulation));
the accent and velocity are set on the dot alone. The dot then shows what it
carries: a ratchet split into its hits, an accent larger or smaller, a
probability under 100% a wedge of that share, a hold a bridge and a tie a
slur from the dot before, and a condition a mark at its corner.
Clicking or right-clicking a dot also selects its voice; clicking a lane's
number or instrument selects the voice and opens it on the dot it last had,
or closes it again, without changing any dots, and its Mute and Solo buttons
sit beside them. The figure at a lane's end is how many times its pattern
comes round in a step. The arrows on the lanes' **Patterns** header
export the four voices — their patterns and settings — to a
`.midiseqpat.json` file, to try against another sequence, or import them in
one undo, leaving the sequencer and its steps as they are.

**Enable, Mute and Solo.** The switch at the start of the tools above the dots
sets the voice's saved Enable value; its gear connects Enable automation.
Mute temporarily silences a voice while its notes stay visible as dashed
outlines. Mute and Solo do not alter the saved Enable value. Solo is a listening toggle:
it isolates one voice without changing Enable, saving an edit, or affecting
MIDI and audio exports. A disabled soloed voice stays silent unless Enable
or its automation turns it on. Press Solo again to hear all enabled voices.
Enable edits made during Solo remain when Solo ends.

Presets sits with pattern length, pace, rule and velocity. Both tool strips
stay on one line: controls progressively move into their overflow menus as
the card narrows. The dot menu folds edits first, then condition, probability,
ratchet, velocity, accent and articulation.

<img src="screenshots/voices.png" width="693" alt="Voice 4 open on dot 4, with voice settings above the pattern and dot options below">

**Where a step comes in.** Voices run on through their patterns at their own
paces from step to step, so a step usually comes in partway through them —
with a bar-long step and 8th-note voices, step 1 plays dots 1–8 and step 2
dots 9–16. The shaded band behind the dots in each pattern lane marks the
ones the step plays: while playing, the step sounding; while stopped, the step in the
editor, as the sequence would first reach it. The piano roll and its Velocity
lanes show the same notes. Stopped or paused, point at one, or at its
lollipop, and the note turns the colour of the text while the dot that played
it bounces and shows its voice's pace as a note — a sixteenth for a sixteenth
voice, a dotted eighth for a dotted eighth, as the step may modulate it —
which stands out on an off dot as on an on one. Point at a dot instead and
its notes are outlined in the roll.
**Sync voices** starts every step from the first dots instead.

**Collisions.** When two or more voices sound the same note at the same time
on the step in the editor, the dots that played it get a small downward
chevron above them — one colour per collision, so separate ones stay apart.
Hover a marked dot to name the note and the other voices, and to set every
chevron of its collision bobbing.

### Actions

Actions change the sequence as it plays, for as long as a button or its key
is held — or, with **Latch** on, from one press until the next:

| | |
|---|---|
| **Hold** | the step stops advancing while the voices keep playing |
| **Sync** | the selected voice plays at the sequencer's pace, a note each step; let go, it picks its own pace up again |
| **Flip** | plays the loop down its columns instead of along its rows, from the next step on: the same steps, in another order |
| **Transpose** | transposes new notes by the sequencer's Transpose setting |

### Modulation

A CC can drive a setting from the steps: a voice's pace, gate, rule,
transpose, transpose fit and pattern, and the sequencer's size, pace,
direction, loop mode, transpose amount, recording fit, notes per step and scale.
Hover a setting's label and a gear appears beside it. Click
it to choose the CC — it offers the next one MIDI leaves undefined that
nothing in the patch uses yet — and the range the CC's 0 to 127 runs across,
from one of the setting's values to another, then **Modulate**. From is the
low end and To the high, so the envelope's line goes up as the value does; a
longer pace counts as higher. The CC's tab
opens on the step in the editor, scrolled into view, with an envelope starting
at the setting's own value, so nothing changes until it is drawn on. A step
with an envelope for that CC plays the setting as the envelope has it; every
other step plays the field's own value. Down the envelope's right side the
numbers give way to the setting's values — paces, rules, scales — its points
snap to them, and a dashed line marks the field's own value. A step lasts as
long as the sequencer's pace as it lands; the voices follow their envelopes as
they play. Size, Direction and Loop are read from the outgoing step at each
transition; the first step starts from the saved settings. The Transpose
setting and Notes per step follow the envelope as notes play, the Transpose
setting applying while the Transpose action is on. Modulating Size or Step
notes keeps the stored steps and notes; Loop changes the mode while keeping
the custom loop end.
While the sequence plays, a modulated field shows the value the
sounding step's envelope has it at, in the envelopes' colour, and goes back to
its own value on a step without one. Point at the field, or use it, and it
shows its own value again, which is the one it changes. A modulated setting's
gear stays lit, and clicking it again lists the steps it is on, changes the CC
or the range — the envelopes follow, keeping the values they stood for as far
as the new range reaches — shows its envelope on the step in the editor, or
removes the modulation, which leaves the envelopes as plain CCs. Removing the
last of its envelopes in the envelope editor removes the modulation too, and
the gear goes back to hiding. Two settings can't share a CC. A knob recorded
on the CC lands on the setting's values. The envelope goes out as its CC as
well, unless **Send modulation CCs** is off in Settings → MIDI; an export
leaves them out when its **Modulation CCs** box is cleared, and names the
setting beside each one.

![Voice 1's Pace modulated by CC 3, from 32nd to 8th: in the envelope editor, the Pace 1 tab reading paces up its right side, the line falling as the pace shortens, a dashed line at the field's own 16th](screenshots/modulation.png)

The actions can be driven the same way. Hover **Hold**, **Sync**, **Flip** or
**Transpose** under the grid and a gear appears at its corner; the title bar's
icons have none. An action's envelope is Off or On, and a step with one turns
the action on or off whatever its button says: Hold and Flip as the step ends
— a step whose envelope has Hold on at its end is kept until the envelope
changes or the sequence stops — Sync as the step lands, and Transpose at each
note. Every other step leaves the action to its button. Sync's gear is the
selected voice's, so each voice is synced on steps of its own. While the
sequence plays, a button a step's envelope drives shows it on or off in the
envelopes' colour, until it is pointed at or pressed.

### Recording

Arm **Record**, click the step you want to start from, and play. A step fills
to **Notes per step** — four by default, one for each voice — and only then does
the target move on, so it fills whether you play a chord or one note at a
time; a key the step already holds adds nothing. With a scale set, what you
play is fitted to it (see [Scales](#scales)). Turn a knob and it records too,
into that CC's envelope: while the sequence plays, as a curve on the step you
hear it on, from the moment it moved; while stopped, spread across the record
step in the order you turned it. An envelope keeps its timing if you change
the pace afterwards: a shorter step plays what fits, a longer one holds the
last value. Turn Record off when you're done; pressing Play, starting a new
patch, opening or saving one, clearing the step or importing MIDI ends the
take too, and a take is one undo. Knob messages that aren't a control's
position — All Sound Off, All Notes Off and the other channel-mode messages,
bank select, and RPN/NRPN data entry — are left out, so a DAW's start/stop
burst can't fill a step with tabs.
Controller curves update at most about 30 times per second while you record;
the final values are written when you stop or change steps. A stopped take
over 2,048 samples shows a summarized live curve; its complete curve is
restored when the take ends. Stopped takes support up to 32,768 controller
samples per lane and 65,536 in total. At the
limit, recording stops, keeps the captured samples, and shows why beside the
transport.

### Files

**Saving.** **File → Save** writes a `.midiseq.json` file. In Chrome and Edge
it saves straight back to the file you opened; elsewhere it downloads a copy.
**New** and **Open** ask before throwing away unsaved changes, and so does
closing the tab. The working patch is kept in the browser every ten seconds,
so after a crash it comes back as it was.

**Import MIDI.** **File → Import MIDI…** reads a MIDI file into the steps,
saying it is reading while it does. Its dialog keeps the scale and a preview
of the file in view at the top while its options — which fold away, like its
MIDI filter, leaving a line that sums them up — scroll underneath. The preview
is a piano roll whose ruler zooms and scrolls it just as the envelope editor's
does — drag up to zoom in, down to zoom out, sideways to scroll. On the ruler
sits the stretch to import: drag its handles, which snap to bars or beats, or
the stretch itself. Tick the tracks to import (each track's notes on each
channel; ticking several merges them) and the CCs, and choose how many notes a
step takes, the step to start from, and how softly a note may be played and
still go in. The notes that start in the stretch go into the steps in the
order they play, that many to a step — a chord lowest first, each key once a
step, however long the notes last — and shaded bands on the preview,
numbered where there's room, show which notes land in which step. The same
**MIDI filter** as the MIDI input's — channels, note range, transpose and CCs
— starts from your input's settings and can be changed for the import alone,
its note range by the handles beside the preview's keys as well: notes it
keeps out show gray and aren't counted, as do notes too soft or that the
scale leaves out. Notes that would go past the end of the grid, whatever its
size, show red. The dialog says which steps they fill, and how many notes
don't fit; **Loop until the grid is full** goes round them again, and the
file's tempo can come too.

The scale starts as the patch's own, with the scales that best fit the file's
notes beside it to pick from. Notes outside it move **Up** or **Down** into
it, are left out (**Exclude**), or are let be (**Ignore**), and the dialog
counts them. The CCs become stepped envelopes over each step's notes. The
steps filled lose what they held, the notes a step becomes **Notes per step**, the
scale becomes the patch's, the pace is left alone, and one undo takes the
import back; the grid's steps bounce in as it lands. Where it starts — leaving
out the drum channel, bringing in CCs, looping, taking the tempo, the softest
note that goes in, and what the stretch snaps to — is set in
**Settings → MIDI Import**.

<img src="screenshots/import-midi.png" width="738" alt="The Import MIDI dialog: A minor with notes outside it moved up, the scales detected from the file, and a preview zoomed in on its last bars, where the numbered steps run out at 64 and the notes past them show red; below, the tracks, CCs and steps">

**Export MIDI.** **File → Export MIDI…** writes the sequence as a standard
MIDI file, as it plays from its start. Tick the voices to include — each on
its own channel, with its instrument set — and the CCs: every controller the
sequence sends is listed by number and channel, with **All CCs** to tick or
clear the lot. Put each voice on a track of its own, with the CCs on one more,
or everything on one track. Choose how many passes through the sequence to
write; the dialog shows how many steps and bars that comes to, and how long it
lasts. **File → Export Step MIDI…** does the same for the step in the editor
alone: a step long, as the sequence first reaches it, with that step's CCs.

These choices are kept, and shared: the two export dialogs and
**Settings → MIDI Export** all show and change the same ones. They're also
what a step dragged out of the grid holds — drag any step onto your desktop, a
folder or another app and it lands as that step's MIDI file, straight away.
Dragging a file out needs Chrome or Edge. It's worked out instantly and
silently, nothing is sent to your outputs, and chance and the random rules are
rolled afresh each time, as they would be in a performance.

**Render Audio.** **File → Render Audio…** plays the sequence from its start
through the built-in synth's SoundFont — the one chosen in
**Settings → SoundFont**, whichever outputs you play through — and writes it
as a WAV or MP3 file. Name the file, then choose the format, the sample rate
(44.1 or 48 kHz), the bit depth for a WAV (16-bit, 24-bit, or 32-bit float) or
the bitrate for an MP3 (128–320 kbps), stereo or mono, how many passes, and a
tail of up to ten seconds for the last notes and the reverb to ring out; the
dialog shows how long that comes to. **Normalize**, on by default, brings the
loudest moment up to −1 dB, as the synth on its own plays well under full
level. **Render** asks where the file goes, then renders on a thread of its
own, so the app stays responsive, showing how far along it is — loading the
SoundFont, rendering, encoding — until the file is written. **Cancel** stops
it. Chance and the random rules are rolled afresh, as for an export; the
choices are kept for next time.

<p>
  <img src="screenshots/export-midi.png" width="418" alt="The Export MIDI dialog: four voices with their channels and instruments, two CCs, one of them driving Voice 1's pace, a track per voice, and one pass of 15 steps">
  <img src="screenshots/render-audio.png" width="418" alt="The Render Audio dialog: file name, WAV at 44.1 kHz, 16-bit, stereo, one pass, a two-second tail, and Normalize">
</p>

### The built-in synth

Tick **Built-in synth** among the outputs in **Settings → MIDI** and midiseq
plays on its own, each voice with a General MIDI instrument of its own, chosen
under **Instrument** in the voice's card among the lanes. It plays MuseScore General, by
S. Christian Collins and Frank Wen (MIT), served with the app, fetched the
first time it's wanted and kept in the browser; `pnpm dev` and the build
download it for you (see `scripts/fetch-soundfont.mjs`). Its sound starts with
your first click or key press, as
browsers ask. **Settings → SoundFont** lists it, and any SF2, SF3 or DLS files
you **Add**, which are kept in the browser too; the one chosen is what the
synth and **Render Audio** play.

<img src="screenshots/settings-soundfont.png" width="738" alt="Settings → SoundFont: MuseScore_General.sf3, by S. Christian Collins and Frank Wen under the MIT licence, and an Add button">

### Clock

midiseq sends MIDI clock — start, stop and 24 ticks a beat, with stop and
continue for a pause — to every ticked output, so anything listening follows
its tempo. In **Settings → MIDI** you
can turn that off, and you can have midiseq take its *tempo* from a clock
arriving at a ticked input instead. Only the tempo: start and stop are
ignored, so playing and stopping stay yours.

### Themes

**Settings → Theme** goes **Light**, **Dark**, or **System**, which follows
your computer's light or dark setting. Under it you pick the dark theme and
the light theme to wear, each from the themes of its kind: the two defaults
and those made in the theme studio (see [Development](#themes-1)).

<img src="screenshots/settings-theme.png" width="738" alt="Settings → Theme: the mode set to System, which follows the computer's setting, with a dark theme and a light theme to choose">

![The same window in six of the themes: the default light, Neon Orchard, Parchment, Ember Room, Sea Glass and Lichen](screenshots/themes.png)

<details>
<summary>Every theme</summary>

![The same window in each of the 22 themes](screenshots/themes-all.png)

</details>

### Narrow windows

The window is one column at every width: the Sequencer settings are a row
over the grid, and a voice's settings are in its card among the lanes. Where
a row is too narrow, its last controls go behind ⋯, and narrower still it
wraps.

![The window at 1440px, the sequencer's settings and the voices tabbed on the left, and at 1000px, everything in one column with a tab each for the grid, the voices and the sequencer](screenshots/narrow.png)

**On a phone,** below 768px, the tabs are **Grid** and **Step**. The top
bar keeps the logo, one menu — the File and Edit menus' items, the
patterns' import and export, Settings, Help — and the transport. **Grid** is
the grid and its action buttons; a press held on a step opens its menu. Over
the grid one line says what the sequencer's settings are (size, pace,
direction, loop, scale, transpose), and a tap on it opens them all in the
**Sequence** sheet. **Step** has the step editor folded to
its header, with the step's menu in place of Copy, Paste and Clear, then the
open voice as two rows of eight big dots, the other voices as rows of small
dots, and the roll in the height left. A tap switches a dot and opens its
voice on it; a press held on one opens its voice without switching it; a
finger drawn across a voice's dots paints them all as the first went, in one
undo, opening nothing. Tap a note in the roll and its dot flashes. Once a dot
is selected, a bar at the bottom names it and sums up its options;
**Options** opens them all in a sheet, as rows big enough for a finger, with
the dot's edits under them. The open voice's card sums up its settings beside
its name; the settings button before Mute and Solo opens them all in a sheet
of the same rows.

![The phone Step tab with Voice 1 open, two rows of dots and the piano roll](screenshots/phone.png)

## Agents

midiseq offers itself to AI agents in the browser through
[WebMCP](https://webmachinelearning.github.io/webmcp/), so an agent can read
the sequence and write it while you watch: the steps, the voices, the
sequencer's settings, modulations, the transport, recording and the actions.
What it changes shows as it lands, with the step or voice it changed
selected, and each change it asks for is one entry in the undo history, like
any of yours — **Edit → Undo** takes it back. Saving, opening and exporting
stay yours, as do the settings, and while an agent can start recording, only
you can play into it.

WebMCP is new. On [punchermidi.app](https://www.punchermidi.app/edit/),
Chrome 149 or later has it through an origin trial, with nothing to turn on.
On localhost, turn on `chrome://flags/#enable-webmcp-testing`. Where the
browser has no WebMCP, nothing is offered.

| Tool | Does |
|---|---|
| `get_sequence` | reads it all: settings, voices and patterns, every step holding anything, the transport, the selection |
| `set_steps` | notes, rests and skips, jumps and CC envelopes, on any number of steps at once |
| `set_voices` | a voice's settings, its pattern and its dots' options |
| `list_rhythm_presets` | the named rhythms of the Presets panel, with their dots as notation |
| `apply_rhythm_preset`, `set_euclidean`, `transform_pattern` | the Presets panel: a named rhythm, E(hits, length) turned, or the Edit bar's reverse, invert, mirror, double, halve, random, clear and fill |
| `set_sequencer` | tempo, size, pace, direction, loop, scale and the rest of the sequencer's settings |
| `set_modulations` | binds a setting to a CC, as its gear does, so the steps' envelopes drive it |
| `step_menu` | what right-clicking a step offers: copy, paste, insert before or after, clear, delete |
| `play`, `pause`, `stop` | the transport |
| `set_recording` | the **Record** button, and the step recording goes into |
| `set_actions` | Hold, Sync, Flip and Transpose, on until turned off |
| `select_step` | what a click on the grid does: shows the step, sounds it, or plays it next |
| `undo`, `redo` | **Edit → Undo** and **Redo** |
| `clear_sequence` | empties the steps and resets the voices |

Steps, voices and dots are numbered from 1, as the app shows them, and notes
are named, C4 being middle C. A call asking for something the app can't do
changes nothing and says why, so the agent can put it right.

[WEBMCP.md](WEBMCP.md) has more: how to try the tools, what each one takes,
a worked example, and how it's built.

## Keyboard

| Key | Does |
|---|---|
| `Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y` | undo / redo |
| `Ctrl+S` / `Ctrl+Shift+S` | save / save as |
| `Ctrl+O` | open |
| `Ctrl+C` / `Ctrl+V` | copy the selected step or steps / paste onto it, or a copied group in at it |
| `Shift`+click a step | select the steps between the selected one and it |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | zoom the whole app in / out / back to 100%, as the browser does any page |
| `H` `Y` `F` `T` | hold Hold, Sync, Flip, Transpose — or, with Latch on, turn them on and off |
| `B` | Draw, and back to Edit, with the envelope graph focused |
| `Alt` | points and strokes off the grid, while dragging or drawing |
| `←` `→` `↑` `↓`, `Home` / `End` in the grid | select the step beside, above or below, or the first or last; with `Shift`, extend the selection there. `Tab` reaches the grid once, at the step selected |
| `←` / `→`, `Home` / `End` | the previous or next dot of the open voice, or its first or last; in a closed voice's row, move along its dots, `Enter` opening the voice on one. `Tab` reaches each row once |
| `Esc` | closes a dialog, menu or popup, or else the open voice |

On a Mac, `⌘` stands in for `Ctrl`.

## Development

| Command | Does |
|---|---|
| `pnpm start` | dev server |
| `pnpm build` | production build |
| `pnpm test` | the quick tests: all but the app's whole-app ones |
| `pnpm test:all` | all tests |
| `pnpm --dir packages/core test:performance:midi-import` | the 150,000-note MIDI import with its five-second performance gate |
| `pnpm typecheck` | `tsc --noEmit` everywhere |
| `pnpm check` | Biome lint and format |
| `pnpm format` | Biome format, rewriting files |
| `pnpm theme <theme.json>` | a theme from a VS Code theme (below) |

A second, opt-in engine in Rust/WASM exists (`VITE_PLAYBACK_ENGINE=wasm`,
`VITE_BATCH_ENGINE=wasm`; TypeScript stays the default). Its measurements are
in [performance/boundary/README.md](performance/boundary/README.md).

The app's whole-app tests, any test file that renders `<App>`, take about
half a second each and make up most of the time, so `pnpm test` leaves them
out. Run the ones for what you've changed with, say,
`pnpm --dir app test:all src/components/StepEditor`, and all of them with
`pnpm test:all`.

The normal MIDI import suite keeps the full 150,000-note correctness case,
with a 30-second runner guard. Its five-second interactive target is checked
only by `pnpm --dir packages/core test:performance:midi-import`, which runs
the same case directly without Turbo caching and prints the elapsed time.
The measured window is unchanged: after generating the events, through MIDI
serialization/read, preparation and import planning, including the existing
functional checks. Run it on a quiet machine when assessing that target.

- `packages/core` — the sequencer itself: entities, the engine, patch
  commands, the file format, and MIDI files and messages. No React, no MobX,
  fully unit-tested.
- `app` — the React app: MobX for the patch, jotai for view state, Tailwind
  for styling, the services that talk to Web MIDI, and the built-in synth.

Production builds of the docs and the editor load Google Tag Manager, which
passes what is done in them on to Google Analytics; development builds and
tests don't. The events are pushed through `app/src/services/analytics.ts`
and `site/lib/analytics.ts`.

The engine works in floating-point beats and hands the player timestamped
events; the player schedules about 100 ms ahead, ticked from a Web Worker, so
playback keeps time even when the tab is in the background. The notes each
round of the sequencer plays, which the step editor shows, are worked out on a
worker of their own, so a long step never holds up what is due. An edit no
round hears — the name, the tempo, a CC that drives nothing — has none worked
out again, and should the worker fail, another is started a little later while
the rounds keep what they last showed. In the console,
`midiseq.player.stats.report()` shows how the scheduling is keeping up: how
long ticks take, and any events sent late. `midiseq.player.roundStats.report()`
does the same for the rounds: how many were asked for, how often the patch went
with them, and how long each took to post, to play, and waiting in between.

### Releases

Use **Actions → Release → Run workflow** on main for stable releases.
Review the changes since the latest stable tag and decide whether someone
could learn a new musical workflow by watching it. Version numbers don't decide.

- **true** for a new tool or a substantial change worth demonstrating. Before
  publishing, have the release agent capture the feature from the running app,
  inspect the result and commit a PNG or a silent MP4/WebM in
  `site/public/showcase/`. Update `site/content/showcase.json` with the target
  tag, filename, dimensions, guide slug and section ID, plus a headline,
  description and media alternative in every site language. Review the
  homepage at `/#showcase` and merge the changes to main first.
- **false** for licensing, packaging, internal changes and routine fixes.
  Keep the existing feature, its original tag and its media unchanged.

For example, capture the v1.1.0 progression dialog and check a subsequent
maintenance release locally from the repository root:

```bash
pnpm verify:shot --width 840 --height 520 --dpr 2 --click "text=File" --click "text=Insert chord progression…" --clip "dialog, [role=dialog]" --wait 1200 --out <scratch>/chords.png
node scripts/check-showcase.mjs v1.1.2 false v1.1.1
pnpm --dir site test
```

Enter a new tag such as `v1.2.0` and the `merits_showcase` decision. The workflow
checks the capture against the previous stable release, scans commits, tests
and builds the site before creating the GitHub release and moving Netlify's
`release` branch. Direct GitHub releases bypass these checks and no longer
deploy automatically. Use **redeploy** with an existing published stable tag
to retry deployment or roll back. Prereleases stay off production.

### Secret checks

`pnpm install` copies the tracked pre-commit hook into the hooks folder every
worktree shares. A hook already there is kept as `pre-commit.local` and runs
first. If you use a custom hooks path, call `node scripts/secrets.mjs` from your own pre-commit
hook. Run `pnpm secrets` to scan staged changes manually. The first scan
downloads a pinned Gitleaks archive from GitHub and verifies its SHA-256.
CI also checks incoming commit history. Remove flagged credentials before
committing and rotate any that have already been exposed.

### Themes

Every colour is a CSS variable, and a theme is a set of them selected by
`data-theme` on the page. The defaults, Graphite Ink for dark and Inked Vellum
for light, live in `app/src/styles.css`, made in the theme studio (`/theme`
in development) from the projects beside the other themes.

Each project saved from the studio into `app/src/theme/themes/`
(`<name>.puncher.json`) is a theme in Settings with nothing more to do: the
build turns it into CSS (`app/scripts/savedThemes.ts`).

More can be made from any VS Code colour theme:

```bash
pnpm theme path/to/theme.json --name "Midnight"
```

The theme's JSON can have comments, as VS Code's often do. The name defaults
to the theme's own, or else its file's; `--id` and `--type dark|light`
override what the utility works out. It needs Node 22.18 or later, which runs
the TypeScript as it is.

The two don't name the same things, and most VS Code themes set only some of
their colours, so nothing is copied across one for one. A layout of the
same kind, in `app/src/theme/layout.css`, is the pattern: how much darker
the ruler is than the background, how far secondary text sits from primary,
which hue each voice and jump has. That layout is rebuilt on the VS Code
theme's background, text and accent. A VS Code colour is taken wherever it
plays the same part and sits where ours does, the title bar for the top bar
say, and the rest is tinted with the theme's hue.

The accent, the colour controls light when they're on, is the theme's own
mark for what's active: the active activity-bar or tab border, then its
button and badge. Red is left to recording unless the theme's buttons are red
themselves. A CC's envelope is drawn in the accent too. The voices take the
theme's chart colours, then its terminal's blue, yellow, green and magenta,
then its nearest syntax colours. Jumps and collision marks come from the
brights instead: the bright colours of every VS Code theme kept, gathered
into `app/src/theme/brights.ts`, so they stand out the same way whichever
theme is on. Each takes the bright nearest its built-in hue, no two alike,
and none so close to the accent, recording or a voice as to be taken for
it. Where a theme leaves a key to VS Code, the colour on its commented-out
line (as VS Code exports them) stands in for the accent and the voices.

Then everything is checked for legibility: text against its background, the
step counts against the voice colours, the ruler's numbers against the ruler.
Anything short of that is lightened or darkened just far enough.

Where the utility's choices don't suit a theme, it can be told:

| Option                        | Does                                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `--drama 0-1`                 | Pushes the grid's steps and the backgrounds apart, and colours them more               |
| `--accent key-or-colour`      | The accent, in place of the theme's own mark for what's active                         |
| `--tint key-or-colour`        | What the drama draws the grid toward, in place of the accent                           |
| `--voices a,b,c,d`            | The four voices, each a key or a colour, where the theme's names mislead               |
| `--background key-or-colour`  | The background, in place of `editor.background`                                        |
| `--set name=key-or-colour`    | Any of our colours outright, `--set ruler-label=#f7b83d` say; as many times as wanted |

A key is one of the VS Code theme's, commented-out ones included. What was
asked is kept in `themes.json`, so `--all` makes the theme the same way again.

It writes `app/src/theme/themes/<id>.css`, with a comment beside each colour
saying where it came from, and lists the theme in `themes.json`, which
Settings → Theme reads, offering it among the dark themes or the light. The
VS Code theme is kept beside it as `<id>.vscode.json`, so
`pnpm theme --all` can make every theme again: after a colour is added
to the layout, say. It gathers the brights afresh first, and draws the
default themes' jumps and collisions in `styles.css` from them too. A test
fails until that has been done.

## License

Copyright © 2026 Sam Edwards. All rights reserved. PUNCHER is proprietary: the
source is public to read, not open source. [LICENSE](LICENSE) has the terms,
and what you make with PUNCHER is yours. `pnpm build:publish` puts it in every
release as `/LICENSE.txt` and `/edit/LICENSE.txt`.

The open-source parts PUNCHER includes keep their own licences, listed in
[THIRD-PARTY-NOTICES.txt](app/public/THIRD-PARTY-NOTICES.txt).
