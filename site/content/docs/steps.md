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

Choose **Grid**, **Pitch classes**, **Intervals**, **Voice leading** or **Scale wheel** from the tabs above the steps. Grid opens first. With the tabs focused, use the arrow keys to switch views or Home and End to jump to the first or last tab. Your selection, saved edits, playback and undo history stay in place. On small screens the detail sits below the chart.

- **Pitch classes** places C at the top and connects the notes clockwise. Choose **Chromatic / Fifths** for semitone or perfect-fifth order. Octave doubles share a point; one pitch is a dot and two form a line. An extra ring marks the chord root. A slash and color mark notes outside the selected scale; without a scale there are no exceptions. The detail names notes shared with the previous step and any scale exceptions.
- **Intervals** counts pairs of distinct pitch classes on six axes, from 1 to 6 semitones. Each pair uses the shorter distance: a perfect fifth counts as 5, alongside a perfect fourth. Octave doubles add no pairs, and each tritone counts once. Select a count to read its exact note pairs. An equals sign marks steps with the same six counts; **Dm7** and **Am7** match even though their roots differ. Equal counts do not identify a unique chord. Empty and single-pitch steps have no pairs and do not match.
- **Voice leading** compares adjacent steps in **grid order**, regardless of jumps or playback direction. The first step compares with the last across the active size. Notes are sorted low to high and paired by rank, keeping octave doubles. Longer spokes mean more total semitone movement; the detail shows held notes and each rise or fall. Rests, skips, missing notes and unequal note counts break the trace rather than implying zero movement. Larger sequences have pages of up to 16 selectable steps; comparisons continue across page boundaries.

Try C major with **F3 A3 C4 E4** on step 13 and **F3 G#3 C4 D4** on step 14. Pitch classes marks G# outside the scale and shows F and C in common. Voice leading shows two held notes and descents of one and two semitones, totaling three.

In **Intervals**, clicking a pad with **Audition step** on plays that step and the one immediately after it. **Hear change** also includes the previous step when available. For example, select step 14 to hear 13 → 14 → 15. The selection stays on 14. The preview stops at a rest, skip, empty step or the end of the grid.

The diagrams analyze every stored note, including those above the playback limit. Empty, rest, skipped and CC-only steps retain their state cues. Changing a view changes how you read the sequence, while the voice settings still determine what you hear.

### Compare scales with the Scale wheel

Choose **Scale wheel** in Radar. The dashed outer ring starts with the sequence scale. Choose any other scale, **Step** for one chord, or **Sequence** for the distinct notes across all active steps. Octave doubles count once. Choosing **Chromatic** in a scale picker includes all twelve notes.

The solid inner ring shows the scale you’re exploring. Choose a nearby scale, use its picker, or select a tonic on the rim. The lines between rings mark shared notes. **−** lists notes only in the outer ring and **+** lists notes only in the inner ring. For example, changing C major to G major keeps six notes and replaces F with F#.

Nearby scales are ranked by how many notes you would replace, add or remove. A tie favors the same number of notes. For a step or sequence, scales that keep more of your notes come first. Each pitch set appears only once in the suggestions. The full picker still offers the different modes and names.

The outer ring chooses what to compare. **Apply to** chooses what to edit.

- **Sequence** changes the sequence scale. Stored notes stay intact. Voices with their own scales keep them.
- **Selected steps** rewrites the notes in the selected steps. Notes already in the target scale stay put. The others move the shortest total distance in semitones to distinct pitches, favoring lower notes on ties. Review the note changes before applying. Rests, skips, the sequence scale and voice settings stay as they were.
- **Selected voices** assigns the inner scale to the numbered voices you select. Their rhythms and the stored step notes stay intact. **Chromatic** lets a voice use all twelve notes even when the sequence has a scale. To remove an override, choose **Follow sequence scale** and then **Apply to voices**. Patches and pattern files remember the choice.

Use **Audition changes** to hear the selected playable steps in grid order before saving the edit. Playback uses each voice’s usual **Outside notes** setting, so **Ignore** lets outside notes through and **Exclude** can silence them. Changing the target stops the audition. Each application takes one **Undo** to reverse.

### Shape a chord in Voice leading

Stop playback and recording. Select a numbered step, then drag its point along the spoke or use **− / +**. The inner circle means zero. Small dots show available choices, and the number in the middle shows the selected value.

- **Movement** changes the octave placement or inversion while keeping the same pitch classes. Drag inward for less travel from the previous step or outward for more. The options include inversions from the chord progression builder’s Smooth setting. Watch the next point too, since its starting chord has changed.
- **Tension** changes intervals within the chord. Each distinct pitch-class pair contributes two points for a semitone or tritone, one for a whole tone and zero otherwise. Count inversions the same way, so a major seventh counts like a semitone. This score is a guide to interval content. Your key, register and the surrounding chords also affect what sounds tense. A step after a gap can still have a tension score.

For a smaller edit, use **Move one note by a semitone**. Each row holds the other notes still. Try lowering E4 in C4 E4 G4. The result is C minor, and the tension score stays at zero. A blank side means the destination pitch is occupied or outside MIDI range.

**Hear change** plays the preceding chord, the proposed chord and the following step if it has playable notes. When there’s no incoming comparison, the numbered audition button starts at the selected step. Voice patterns, scale fitting and note limits still apply. **Apply to step** saves the notes to that one step in a single undo. **Cancel**, Escape, selecting a different step or leaving Voice leading discards the preview.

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

