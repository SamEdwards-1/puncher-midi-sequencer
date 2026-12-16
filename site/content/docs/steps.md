---
title: Steps & the grid
group: Build a sequence
description: Enter notes, set the loop, and choose how the sequencer travels through the grid.
order: 5
---

## Select a step {#select-a-step}

Click a step to select it and show its notes in the editor. With **Audition step** on, it also sounds. During playback, clicking a step that has something in it queues that step to play next, and clicking an empty step only selects it; during recording, it changes the recording target. On a desktop, a copy of the selected step sits at the far right of the sequencer's row: click it to hear the step again with the grid scrolled out of view.

Audition step also makes the editor follow playback. Turn it off to keep a particular step open while the sequence runs.

![Filled steps contain material; colored pairs mark jumps. Step 8 is selected.](/screenshots/grid.png)

## Read the notes with Radar {#radar}

Use **Grid / Radar** beside **Audition step** to switch views. Grid is the default; Radar remembers your last lens during the session. Switching keeps your selection, edits, playback and undo history. Select a numbered step to inspect it in the detail and edit its notes in the usual editor. On small screens the detail sits below the chart.

- **Pitch classes** places C at the top and connects the notes clockwise. Choose **Chromatic / Fifths** for semitone or perfect-fifth order. Octave doubles share a point; one pitch is a dot and two form a line. An extra ring marks the chord root. A slash and color mark notes outside the selected scale; without a scale there are no exceptions. The detail names notes shared with the previous step and any scale exceptions.
- **Intervals** counts pairs of distinct pitch classes on six axes, from 1 to 6 semitones. Each pair uses the shorter distance: a perfect fifth counts as 5, alongside a perfect fourth. Octave doubles add no pairs, and each tritone counts once. Select a count to read its exact note pairs. An equals sign marks steps with the same six counts; **Dm7** and **Am7** match even though their roots differ. Equal counts do not identify a unique chord. Empty and single-pitch steps have no pairs and do not match.
- **Voice leading** compares adjacent steps in **grid order**, regardless of jumps or playback direction. The first step compares with the last across the active size. Notes are sorted low to high and paired by rank, keeping octave doubles. Longer spokes mean more total semitone movement; the detail shows held notes and each rise or fall. Rests, skips, missing notes and unequal note counts break the trace rather than implying zero movement. Larger sequences have pages of up to 16 selectable steps; comparisons continue across page boundaries.

Try C major with **F3 A3 C4 E4** on step 13 and **F3 G#3 C4 D4** on step 14. Pitch classes marks G# outside the scale and shows F and C in common. Voice leading shows two held notes and descents of one and two semitones, totaling three. **Hear change** previews the previous and selected stored voicings through the actual player, with the usual voice patterns and note limits; it is available for valid comparisons. **Audition step** also works in Radar.

The diagrams analyze every stored note, including those above the playback limit. Empty, rest, skipped and CC-only steps retain their state cues. Changing a view changes how you read the sequence, while the voice settings still determine what you hear.

## Select several steps {#select-several}

Hold **Shift** and click a step to select every step from the selected one through it. Or drag a box around steps, starting from the space between or around them; a step itself can't start one, because dragging a step out of the browser exports it as MIDI. The editor keeps showing the first step selected.

Right-click a step, or long-press it on a touch screen, to open the step menu. A group is what the step menu, **Copy**, **Paste** and **Clear** act on, along with **Ctrl + C** and **Ctrl + V**. Right-click a step in the group to keep it selected; right-click one outside it to select that step alone.

- **Copy** takes the steps in sequence order. **Paste** puts a copied group in at the selected step, moving the steps from there on along to make room; a single copied step still replaces the step it is pasted onto. The steps pasted are selected afterward.
- **Insert before** and **Insert after** make as many empty steps as are selected.
- **Convert to rest** and **Skip** set each step's state. An empty step that is not a rest has nothing to copy or delete, so those two are off for it.
- **Export step as MIDI** writes the step the editor shows as a MIDI file, as [Export Step MIDI](/docs/export) does.
- **Clear** empties each step, unless every step selected is a rest, which has nothing to clear; **Delete** takes them all out, closing the gaps.

Each is one undo.

Copies keep their jumps in step with the copy. A copied step that jumped to another step in the group jumps to that step's copy, and takes a jump color of its own. One that jumped to a step outside the group still jumps there, and that step shows a target icon for each jump that leads to it, in a row along its bottom edge, right-justified, in each jump's color.

An empty step with a step that has notes before it and after it shows as a rest, with the rest icon in place of its number. It plays as it did; only its look changes.

## Edit the notes {#notes}

The step editor's header names the selected step and shows its notes at a glance. Use the chevron at its left to fold the editor down to the header, or open it again.

The chord diagram lights every note stored in the selected step, including notes above the playback limit and notes whose voices are off. Notes an octave apart share a key. A note outside the selected scale is red with a diagonal slash. A dot marks the root, and **Chord** shows the name, such as **Am**, **G7**, or **Cmaj7**. If the lowest note differs from the root, its name follows a slash, as in **C/E**. Unrecognized chords show their note names, such as **C D F#**. A single note shows its own name. An empty step shows a grey keyboard. The diagram recognizes major, minor, diminished, augmented, sus2, sus4, 6, m6, 7, maj7, m7, m7b5, and dim7 chords. If several fit, it prefers the one rooted on the lowest note.

Use **+ Add note**, then type or step a note name. `G#5` sets pitch and octave; `D` keeps the existing octave. The editor can transpose one note or the whole chord by a semitone or octave. **Copy**, **Paste**, and **Clear** apply to the selected step.

**Notes per step** sets the active note limit, from 1 to 4. Lowering it dims and silences extra notes without deleting them. **Trim to limit** removes those extras.

## Set the route and timing {#sequencer-settings}

| Control | Behavior |
| --- | --- |
| Size | 1–64 steps. Steps beyond the current size are kept. |
| Pace | Duration of each step, from 16 bars to a 32nd-note triplet. Above 1 Bar, every even number of bars up to 16 is a pace, its note marked with the count in roman numerals: 2 Bars is II, 16 Bars XVI. |
| Direction | Forwards, Backwards, alternating directions, Random, or Random+. |
| Random+ | Chooses a different step from the one just played. |
| Loop: Recorded | Ends at the last step holding notes, CCs, or a rest. |
| Loop: All | Includes the entire grid. |
| Loop: Custom | Ends at the chosen Loop end. |
| Sync voices | Starts each voice's pattern from its first dot on every step. |

![Sequencer settings control the grid's timing and route, independently of the voices.](/screenshots/sequencer.png)

