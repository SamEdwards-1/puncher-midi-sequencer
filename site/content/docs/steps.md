---
title: Steps & the grid
group: Build a sequence
description: Enter notes, set the loop, and choose how the sequencer travels through the grid.
order: 5
---

## Select a step {#select-a-step}

Turn on **Step avatars** below the scale keyboard or in **Settings → Theme**. Each nonempty step gets a pixel pattern and a theme color based on its contents. Turn on **Animate** below it to vary the pattern with the playing step’s number and timing while keeping its color. Both options start off. Reduced motion keeps avatars still.

A dashed outline pairs the anchor and destination just before a jump. Both badges fill in when it lands and stay filled for that step.

Click a step to select it and show its notes in the editor. With **Audition step** on, it also sounds. During playback, clicking a step that has something in it queues that step to play next, and clicking an empty step only selects it; during recording, it changes the recording target. On a desktop, a copy of the selected step sits at the far right of the sequencer's row: click it to hear the step again with the grid scrolled out of view.

Audition step also makes the editor follow playback. Turn it off to keep a particular step open while the sequence runs.

![Filled steps contain material; colored pairs mark jumps. Step 8 is selected.](/screenshots/grid.png)

## Read the notes with Radar {#radar}

The tabs above the steps open **Grid**, **Pitch classes**, **Intervals**, **Voice leading**, **Voicing** and **Harmony**. Grid opens first. With the tabs focused, use the arrow keys to switch views or Home and End to jump to the first or last tab. Your selection, saved edits, playback and undo history stay in place. On small screens the detail sits below the chart.

- **Pitch classes** places C at the top and connects the notes clockwise. Choose **Chromatic / Fifths** for semitone or perfect-fifth order. Octave doubles share a point; one pitch is a dot and two form a line. An extra ring marks the chord root. A slash and color mark notes outside the selected scale; without a scale there are no exceptions. The detail names notes shared with the previous step and any scale exceptions.
- **Intervals** counts pairs of distinct pitch classes on six axes, from 1 to 6 semitones. Each pair uses the shorter distance: a perfect fifth counts as 5, alongside a perfect fourth. Octave doubles add no pairs, and each tritone counts once. Select a count to read its exact note pairs. An equals sign marks steps with the same six counts; **Dm7** and **Am7** match even though their roots differ. Equal counts do not identify a unique chord. Empty and single-pitch steps have no pairs and do not match.
- **Voice leading** compares adjacent steps in **grid order**, regardless of jumps or playback direction. The first step compares with the last across the active size. Notes are sorted low to high and paired by rank, keeping octave doubles. Longer spokes mean more total semitone movement; the detail shows held notes and each rise or fall. Rests, skips, missing notes and unequal note counts break the trace rather than implying zero movement. Larger sequences have pages of up to 16 selectable steps; comparisons continue across page boundaries.

Try C major with **F3 A3 C4 E4** on step 13 and **F3 G#3 C4 D4** on step 14. Pitch classes marks G# outside the scale and shows F and C in common. Voice leading shows two held notes and descents of one and two semitones, totaling three.

In **Intervals**, clicking a pad with **Audition step** on plays that step and the one immediately after it. **Play in context** also includes the previous step when available. For example, select step 14 to hear 13 → 14 → 15. The selection stays on 14. The preview stops at a rest, skip, empty step or the end of the grid.

The diagrams analyze every stored note, including those above the playback limit. Empty, rest, skipped and CC-only steps retain their state cues. Changing a view changes how you read the sequence, while the voice settings still determine what you hear.

### Read the wheel

Voice leading, Voicing and Harmony share a range of up to 16 steps. Drag either handle below the wheel to resize the range, or drag the middle to pan. The dots and arrows move by one group. On the last page, rewind returns to step 1. These controls leave the playback loop alone.

The dashed line projects the next step onto the first spoke, even when that step is on another page. **Show jumps** adds curves for possible jumps between visible steps. Select a step with a jump and preview its destination to hear the alternative and see its notes, even off the page. Return to the next step to compare the usual route.

### Shape a chord

Stop playback and recording. Select a numbered step, then drag its point along the spoke or use **− / +**. Small dots show available choices. The center shows the selected value. A dash means there is no score.

- **Movement** changes the octave placement or inversion while keeping the same pitch classes. Drag inward for less travel from the previous step or outward for more. Watch the next point too, since its starting chord has changed.
- **Tension** changes intervals within the chord. Try a nearby pitch and listen to the result. See [how tension is scored](#tension).
- **Continuity** counts pitches held in the same octave across a change. Two shared notes between a triad and a four-note chord give 2 out of 4, or 50%. Check both sides of your edit in the diagram.

In **Voicing**, try C3 G3 B3 E4. **Spread** measures the distance between the lowest and highest notes, here 16 semitones. Move E4 down an octave and the spread becomes 11. **Top line** now follows B3, the new highest note.

In **Harmony**, choose a major key. **Brightness** places the distinct notes on the circle of fifths and averages their positions. **Gravity** counts cues that suggest a return to the tonic. In C major, G in the bass, B and F each add one point. The score describes a possible resolution even if the next chord goes elsewhere. [Chromaticism](#chromaticism) works with any selected scale.

Edit the center column of the piano roll. Tap to add or remove a note, or drag to move it. Dim notes show the neighboring chords. Colors identify pitch classes across octaves. **Keep bass** fixes the lowest pitch and **Keep pitch classes** preserves the set of note names. Release a lock to allow more changes.

**Play in context** plays the proposed chord with its available neighbors. Voice patterns, scale fitting and note limits still apply. **Apply to step** saves the notes to that one step in a single undo. **Cancel**, Escape, selecting a different step or switching tabs discards the preview.

### How tension is scored {#tension}

Tension measures how much the notes of one chord clash with each other. It ignores octaves and repeated notes, then adds points for every pair of different notes:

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

The score counts clashing intervals. It doesn’t tell you how strongly a chord wants to resolve:

- Your key and the surrounding chords don’t change it. G7 scores 3 in any key, though it pulls hardest toward C.
- Spacing doesn’t change it. Two notes a semitone apart score the same when they are octaves apart, where they sound milder.
- An augmented chord scores 0, like a major chord, though it often sounds unsettled.

## Chromaticism {#chromaticism}

Choose **Harmony**, then **Chromaticism**. Chromaticism measures how much of a chord falls outside the selected scale. The same note in different octaves counts once.

Read the steps clockwise from the top, one per spoke. The inner ring is 0% and the outer ring is 100%. Each ring adds 25 percentage points.

In this example, E♭ replaces E and takes one of three notes outside the scale.

![In C major, C E G scores 0%. Lowering E to E♭ raises the score to 33%.](/screenshots/chromaticism.png)

## Select several steps {#select-several}

Hold **Shift** and click a step to select every step from the selected one through it. Or drag a box around steps, starting from the space between or around them; a step itself can't start one, because dragging a step out of the browser exports it as MIDI. The editor keeps showing the first step selected.

Right-click a step, or long-press it on a touch screen, to open the step menu. A group is what the step menu, **Copy**, **Paste** and **Clear** act on, along with **Ctrl + C** and **Ctrl + V**. Right-click a step in the group to keep it selected; right-click one outside it to select that step alone.

- **Copy** takes the steps in sequence order. **Paste** puts a copied group in at the selected step, moving the steps from there on along to make room; a single copied step still replaces the step it is pasted onto. The steps pasted are selected afterward.
- **Insert before** and **Insert after** make as many empty steps as are selected.
- **Convert to rest** and **Skip** set each step's state. An empty step that is not a rest has nothing to copy, so those two are off for it.
- **Export step as MIDI** writes the step the editor shows as a MIDI file, as [Export Step MIDI](/docs/export) does.
- **Clear** empties each step, unless every step selected is a rest, which has nothing to clear; **Delete** does what the Delete or Backspace key does with the steps selected: steps in a run reaching the end of the sequence are cleared and stay, and any others are taken out, the later steps moving back to close the gaps and the sequence getting that many steps shorter (selecting every step only clears them).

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

