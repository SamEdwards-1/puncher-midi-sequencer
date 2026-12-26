---
title: Steps & the grid
group: Build a sequence
description: Enter notes, set the loop, and choose how the sequencer travels through the grid.
order: 5
---

## Select a step {#select-a-step}

Click a step to open it in the editor. Turn on **Audition step** to hear it as you select it and to have the editor follow playback. Turn it off to keep editing one step while the sequence runs.

- During playback, click a filled step to play it next. Clicking an empty step only selects it.
- During recording, click a step to record there.
- On desktop, the selected step also appears at the right of the sequencer toolbar. Click it to hear the step again.

To make steps easier to recognize, turn on **Step avatars** below the scale keyboard or in **Settings → Theme**. Each filled step gets a pattern and color based on its contents. **Animate** varies the pattern during playback. Both settings start off, and reduced motion keeps the avatars still.

Just before a jump, dashed outlines mark the source and destination. Both badges fill in when playback reaches the destination.

![Step 8 is selected. Step 11 is a rest and step 15 is skipped.](/screenshots/grid.png)

## Read the notes with Radar {#radar}

Use the tabs above the steps to switch between **Grid** and the three Radar views. With a tab focused, use the arrow keys or press Home or End. You can switch views during playback without losing your selection or edits. On small screens, look below the chart for details.

### Pitch classes

Look here for common notes and notes outside the scale. C sits at the top. Choose **Chromatic** to go clockwise in semitones or **Fifths** to go around the circle of fifths.

Octaves share a point. One pitch makes a dot, two make a line, and a ring marks the chord root. A slash marks notes outside the selected scale. The detail lists those notes and the pitches shared with the previous step.

### Intervals

Select a count to see which pairs of pitches contribute to it. The six axes count distances of one to six semitones. Each pair counts once, using the shorter distance around the circle. That puts a perfect fifth on the same axis as a perfect fourth. Octave doubles add no pairs.

An equals sign marks steps with the same six counts. For instance, **Dm7** and **Am7** match even though they have different roots. Steps with fewer than two distinct pitches have no pairs to match.

In **Intervals**, click a pad with **Audition step** on to hear that step and the next one. **Play in context** adds the previous step when available. Select step 14 to hear 13 → 14 → 15 while keeping 14 selected. The preview stops at a rest, skip, empty step, or the end of the grid.

### Voice leading

This view compares neighbors in **grid order**, even when playback jumps or runs backwards. Step 1 follows the last step in the active grid. The chart shows up to 16 steps per page and compares across page boundaries.

PUNCHER pairs notes from low to high, including octave doubles. Longer spokes mean more movement in semitones. The detail shows which notes stayed put, rose, or fell. Rests, skips, missing notes, and mismatched note counts leave gaps in the line.

Try C major with **F3 A3 C4 E4** on step 13 and **F3 G#3 C4 D4** on step 14. Pitch classes marks G# outside the scale and shows F and C in common. Voice leading shows two held notes and descents of one and two semitones, totaling three.

Radar includes every stored note, even those above the playback limit. Voice settings still determine what you hear.

### Shape a chord in Voice leading

Stop playback and recording. Select a numbered step, then drag its point along the spoke or use **− / +**. The inner circle means zero. Small dots show available choices, and the number in the middle shows the selected value.

- **Movement** changes the octave placement or inversion while keeping the same pitch classes. Drag inward for less travel from the previous step or outward for more. The options include inversions from the chord progression builder’s Smooth setting. Watch the next point too, since its starting chord has changed.
- **Tension** changes the intervals within the chord, usually to another chord type on the same root. Each value offers the notes closest to the ones you have. See [how tension is scored](#tension).

For a smaller edit, use **Move one note by a semitone**. Each row holds the other notes still. Try lowering E4 in C4 E4 G4. The result is C minor, and the tension score stays at zero. A blank side means the destination pitch is occupied or outside MIDI range.

**Play in context** plays the preceding chord, the proposed chord and the following step if it has playable notes. When there’s no incoming comparison, the numbered audition button starts at the selected step. Voice patterns, scale fitting and note limits still apply. **Apply to step** saves the notes to that one step in a single undo. **Cancel**, Escape, selecting a different step or leaving Voice leading discards the preview.

## How tension is scored {#tension}

The score adds up the points for each pair of distinct pitches in a chord. Octaves and repeated notes count only once.

| Distance between two notes | Points |
|---|---|
| Semitone or major seventh | 2 |
| Tritone | 2 |
| Whole tone or minor seventh | 1 |
| Third, fourth, fifth or sixth | 0 |

| Chord | Score | Pairs that add points |
|---|---|---|
| C or Cm | 0 | None |
| Am7 | 1 | A–G |
| Csus4 | 1 | F–G |
| Cmaj7 | 2 | B–C |
| C7 | 3 | E–A# (2) and A#–C (1) |
| Cdim7 | 4 | C–F# and D#–A (2 each) |

On the wheel, a point farther from the center is a tenser chord, so the line shows tension rising and falling through the sequence. **Movement** compares a step with the one before it. Tension looks only at the step itself, so a step after a gap still has a score.

The same score can sound different depending on the music around it.

- Your key and the surrounding chords don’t change it. G7 scores 3 in any key, though it pulls hardest toward C.
- Spacing doesn’t change it. Two notes a semitone apart score the same when they are octaves apart, where they sound milder.
- An augmented chord scores 0, like a major chord, though it often sounds unsettled.

## Select several steps {#select-several}

**Shift-click** to select a range. To draw a selection box, start dragging in the space between steps. Dragging a step itself starts a MIDI export. The editor stays on the first selected step.

Right-click or long-press inside a selection to open the menu for the group. Doing this outside the selection picks just that step. Each command below takes one undo.

- **Copy** (Ctrl + C) keeps steps in sequence order. **Paste** (Ctrl + V) replaces the current step if you copied one step. A copied group goes before the current step and moves later steps forward. The pasted steps become the new selection.
- **Insert before** and **Insert after** make as many empty steps as are selected.
- **Convert to rest** and **Skip** change the selected steps’ state. These commands are unavailable for empty steps that aren’t rests.
- **Export step as MIDI** [exports the step shown in the editor](/docs/export#export-a-step), even when you’ve selected a group.
- **Clear** empties the selected steps in place. It’s unavailable if all are rests.
- **Delete** or Backspace removes steps and closes the gaps. A selected run that reaches the end of the sequence clears in place. Selecting everything and pressing Delete also keeps the sequence length.

If both ends of a jump are in the copied group, the new jump connects the two copies and gets its own color. Jumps outside the group keep their original destination. Each incoming jump adds a target badge at the bottom of that step.

An empty step between two steps with notes shows a rest icon. This visual cue doesn’t change playback.

## Edit the notes {#notes}

The step editor's header names the selected step and shows its notes at a glance. Use the chevron at its left to fold the editor down to the header, or open it again.

The chord diagram lights up every stored pitch, including notes above the playback limit and notes assigned to disabled voices. Octaves share a key. A red slash marks notes outside the scale. An empty step has a gray keyboard.

A dot marks the root. **Chord** shows the name, such as **Am**, **G7**, or **Cmaj7**. A slash gives the bass note when it differs from the root. For example, **C/E** means C major with E in the bass.

PUNCHER recognizes major, minor, diminished, augmented, sus2, sus4, 6, m6, 7, maj7, m7, m7b5, and dim7 chords. If several names fit, it prefers the one rooted on the lowest note. Otherwise it lists the individual notes.

Click **+ Add note** and enter a note name. Type `G#5` to set both pitch and octave. Type `D` to keep the current octave. The **±1** and **±12** controls transpose by a semitone or an octave. You can shift one note or the whole chord.

**Notes per step** sets the active note limit, from 1 to 4. Lowering it dims and silences extra notes without deleting them. **Trim to limit** removes those extras.

## Set the route and timing {#sequencer-settings}

| Control | Behavior |
| --- | --- |
| Size | 1–64 steps. Steps beyond the current size are kept. |
| Pace | How long a step lasts, from 16 bars to a 32nd-note triplet. For multi-bar steps, choose an even number from 2 to 16. Roman numerals show the bar count. |
| Direction | Forwards, Backwards, alternating directions, Random, or Random+. |
| Random+ | Chooses a different step from the one just played. |
| Loop: Recorded | Ends at the last step holding notes, CCs, or a rest. |
| Loop: All | Includes the entire grid. |
| Loop: Custom | Ends at the chosen Loop end. |
| Sync voices | Starts each voice's pattern from its first dot on every step. |

![Sequencer settings control the grid's timing and route, independently of the voices.](/screenshots/sequencer.png)

