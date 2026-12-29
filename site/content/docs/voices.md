---
title: Voices & patterns
group: Build a sequence
description: Choose which notes each voice plays and when it plays them.
order: 6
---

## Four independent voices {#independent-voices}

Start with a chord on one step. Set Voice 1 to **Lowest** and Voice 2 to **Up**. The first voice repeats the bass note while the second climbs through the chord. If the step has only one note, both rules pick it. An empty step stays silent.

Each voice has a separate pattern, pace, velocity, MIDI channel, transposition, and [scale fit](/docs/scales#scale-fit). **Gate** sets how much of the time between dots a note lasts. With the built-in synth, you can also pick an **Instrument**. Click the link beside it to give all four voices the selected instrument. They’ll share any further changes until you unlink them.

![Voice 4 open on dot 4, with voice settings above the pattern and dot options below. Other voices remain visible.](/screenshots/voices.png)

## Enable, Mute, and Solo {#enable-and-solo}

**Enable** determines whether the voice plays. PUNCHER saves it in the patch and checks its [automation](/docs/modulation#timing) at every dot.

**Mute** (speaker) silences the voice while you listen. Dashed outlines show the notes you’re missing.

**Solo** (headphones) lets you hear one voice on its own. Click another voice’s headphones to switch, or click the same pair again to hear the other voices. Solo won’t turn on a disabled voice.

Mute and Solo only affect listening. They leave your patch, automation, and exports alone. If you change **Enable** while listening in Solo, that edit stays.

## Choose a note rule {#note-rules}

| Rule | Note choice |
| --- | --- |
| Nth | Voice 1 takes the lowest note, Voice 2 the next, and so on. Falls back to the highest when needed. |
| Lowest / Highest | Always the bottom or top note. |
| Up / Down | Cycles in pitch order and wraps at the end. |
| Up / Down, Down / Up | Bounces between the ends without repeating the turning note. |
| Up / Down +, Down / Up + | Plays each turning note twice. |
| Rise / Fall | Moves two positions one way, then one back, wrapping around. |
| Outside In / Inside Out | Alternates from the edges toward the center, or from the center outward. |
| Ends | Alternates the lowest and highest notes. |
| Random | Picks a note at random each time. Repeats are possible. |
| Shuffle | Plays every note once in a random order, then reshuffles. |
| Walk | Moves one position up or down at random, turning inward at an edge. |
| No Repeat | Picks a different pitch from the last, if one is available. |

## Edit the pattern {#pattern-dots}

A pattern has **1–16 dots**. Click or tap a dot to open its voice and select the dot. Click the selected dot again to turn it on or off. Right-click or long-press to select without toggling.

The controls above the dots affect the whole voice. Use the row below to edit one dot. If you don’t see a command such as Copy, Paste, Shift, Swap, Insert, or Reset, look under **⋯**. [On a phone](/docs/the-interface#phone), tap **Options** in the bottom bar.

Use the arrow keys, Home, or End to move between dots. The piano roll outlines the notes played by the selected dot and labels the first with its pitch and velocity. Click the voice number or instrument to close the card.

### Reading the dots

- **Ratchet** splits a dot into repeated hits.
- **Probability** fills part of the circle. A half-filled dot has a 50% chance of playing.
- A corner mark means a [condition](#dot-conditions) also has to pass.
- **Accent** changes the dot’s size. Set its exact **Velocity** below the pattern.

Hover over Articulation, Ratchet, Probability, or Condition to find the gear for [modulation](/docs/modulation#dot-options).

### Hold or tie?

Use **Hold** to sound a note for the full dot, regardless of Gate. The next dot strikes again. Use **Tie** to join two dots. Two identical pitches sound as one long note. With different pitches the notes overlap briefly, so a synth with glide can slide between them. The piano roll draws a slur over tied notes.

## Line a voice up with the roll {#against-the-roll}

Click the arrows next to the close button on an open voice. Each dot now sits above the notes it plays. Zoom or scroll the ruler and the lanes follow. A dashed line marks each repeat of a short pattern.

Click a repeated dot to select it. Click again and **every occurrence** changes. The arrow keys move in time order.

In this view only one voice can be open. Press Escape once to restore the columns and again to close the voice. The arrows or the close button also restore the columns. Phone lanes always use columns.

## Rhythm presets {#rhythm-presets}

Click the **wand** beside **Pattern**. You can [select dots](#select-dots) while the panel is open. Press Escape or click outside to close it. Undo reverses one edit at a time.

**Preset** shows the matching rhythm, or **Custom** if none matches. Browse **Percussion**, **Melody**, or [your own presets](#custom-presets). Hover over a rhythm or use the arrow keys to preview it. Dashed dots show the proposed pattern. Move away to see your original again.

Click or press Enter to apply a preset. It sets the dots, length, and pace. Only some presets also change the note rule. Check the [preset table](#preset-table) for details.

To [automate preset changes](/docs/modulation#pattern-automation), click the gear on the highlighted row or press Tab to reach it. Each row opens the same settings for this voice.

On a phone, tap the wand, then **Preset**. Tap a rhythm to apply it immediately. The gear appears beside the checked rhythm and beside the Preset field.

## Your own presets {#custom-presets}

Click **Save current pattern as preset** beside **Rotate**, type a name, and press **Save** or Enter. To back out, press Escape or **Cancel**.

The new entry appears under **Custom**. It keeps the pattern length, pace, and options for every dot in the pattern. It leaves the receiving voice’s note rule alone. You can apply it to any voice, to [selected dots](#select-dots), or through [preset modulation](/docs/modulation#pattern-automation).

Each patch stores up to 16 custom presets. To make room, use the delete button at the end of a preset’s row. You can undo both saving and deleting.

Custom presets travel with the patch file. A new patch starts with none. If an envelope refers to a deleted preset, the voice plays the pattern as drawn. PUNCHER uses unused preset slots before reusing deleted ones.

## Select dots {#select-dots}

Drag across a row of dots to select a range. You can start on a dot or in empty space, including between lanes. The box selects one voice at a time and can include faded dots beyond the pattern length. If you start between lanes, the open voice takes priority when the box reaches it. Otherwise the closest row wins.

- Hold Shift and click the last dot in the range, or hold Shift and use the arrow keys, Home, or End.
- On a phone, hold a dot in the open voice, then slide along the row. With a mouse, start between dots.

The toolbar shows how many dots you’ve selected. Changes apply to all of them in one undo. **Mixed** means the dots have different values. Switching a mixed group on enables every selected dot.

If velocity reads **89–99**, type **95** to move the range to **95–105**. Dragging, stepping, or using the arrow keys also preserves the differences. Paste and Reset affect the whole selection. Copy, moves, and modulation gears require a single dot.

When the panel says **On the 4 selected dots only**, a preset changes just those positions. It repeats to fit and leaves the voice’s length, pace, and rule alone. The **Edit** commands also stay within the selection, including Double and Halve. **Hits**, **Length**, and **Rotate** always redraw the whole pattern.

Press Escape, choose **All dots**, or select a single dot to clear the range. Closing the voice clears it too.

![Voice 1’s Presets panel with Son clave 3–2 highlighted and previewed as dashed dots on its card, plus Euclidean controls, Pace, and pattern edits.](/screenshots/presets.png)

## Euclidean rhythms and edits {#euclidean}

Try **Hits** at 3 and **Length** at 8. You’ll get a tresillo, often written **E(3, 8)**. A Euclidean rhythm spreads the hits as evenly as possible across the pattern. **Rotate** shifts them later. The controls start at the current pattern’s values and redraw the pattern as you change them.

Use the gears to automate a preset change or a Euclidean rhythm. A preset can change partway through a step. Hits, Length, and Rotate last the whole step. The same voice can use only one of those two methods at a time. See [Pattern automation](/docs/modulation#pattern-automation).

**Pace** here is the same control as in the voice toolbar. Below it, use **Edit** to change the rhythm.

| Edit | What it does |
| --- | --- |
| Reverse | Plays the dots backwards. |
| Invert | Turns every on dot off and every off dot on. |
| Mirror | Makes the second half the first half played backwards. |
| Double | Plays each dot twice, doubling the length up to 16 dots. |
| Halve | Keeps every other dot, halving the length. |
| Random | Shuffles the dots, keeping as many on. |
| Clear / Fill | Turns every dot off, or every dot on. |

Dot options move with the dots. Holds stay joined while their dots remain neighbors. The bottom line shows the hit count, matching rhythm, and how many dots fit in one step.

## The built-in presets {#preset-table}

● means play, ○ means silence, and – continues the previous note. A blank rule leaves the voice’s current rule in place.

| Preset | Group | Dots | Pace | Rule |
| --- | --- | --- | --- | --- |
| Four on the floor | Drums | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ | 16th |  |
| Backbeat | Drums | ○ ○ ○ ○ ● ○ ○ ○ ○ ○ ○ ○ ● ○ ○ ○ | 16th |  |
| Eighth hats | Drums | ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ | 16th |  |
| Boom bap | Drums | ● ○ ○ ○ ○ ○ ○ ● ○ ○ ● ○ ○ ○ ○ ○ | 16th |  |
| Shaker | Drums | ● ● ● ○ ● ● ● ○ | 16th |  |
| Son clave 3–2 | Clave & Latin | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ● ○ ○ ○ | 16th |  |
| Rumba clave | Clave & Latin | ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ● ○ ○ ○ | 16th |  |
| Tresillo | Clave & Latin | ● ○ ○ ● ○ ○ ● ○ | 16th |  |
| Cinquillo | Clave & Latin | ● ○ ● ● ○ ● ● ○ | 16th |  |
| Bossa nova | Clave & Latin | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ○ | 16th |  |
| Cáscara | Clave & Latin | ● ○ ● ○ ● ● ○ ● ○ ● ○ ● ● ○ ● ○ | 16th |  |
| Five against four | Polymeters | ● ○ ● ○ ● | 16th |  |
| Seven | Polymeters | ● ○ ● ○ ● ● ○ | 16th |  |
| Gallop (8th triplet) | Polymeters | ● – ● ● – ● ● – ● ● – ● | 8th T |  |
| Ghost notes | Variations | ● ○ ● ○ ● ○ ● ● ● ○ ● ○ ● ○ ● ● | 16th |  |
| Fill every fourth | Variations | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ● ● ● (dots 14–16 on 4:4) | 16th |  |
| Every dot | Pulses | ● ● ● ● ● ● ● ● | 16th |  |
| Quarters | Pulses | ● ● ● ● | 4th |  |
| Offbeats | Pulses | ○ ● ○ ● ○ ● ○ ● | 8th |  |
| Every third | Pulses | ● ○ ○ | 16th |  |
| Sustained | Phrases | ● – – – | 4th |  |
| Quarters legato | Phrases | ● – ● – ● – ● – | 8th |  |
| Dotted eighths | Phrases | ● – – ● – – ● – – ● – – ● – – ○ | 16th |  |
| Charleston | Phrases | ● – – ● – ○ ○ ○ | 8th |  |
| Habanera | Phrases | ● – – ● ● – ● – | 16th |  |
| Pedal and answer | Phrases | ● – – – ○ ● ● ● | 8th | Ends |
| Arpeggio run | Phrases | ● ● ● ● ● ● ● – | 16th | Up |
| Call and rest | Phrases | ● ● ○ ● – ○ ○ ○ | 8th |  |

## Dot conditions {#dot-conditions}

A pass is one visit to a dot. Set **Condition** to decide which passes can sound. For example, **2:2** lets a dot play every other time, starting on the second pass.

The voice checks **Probability** after the condition passes. The menu shows the first eight passes of each cycle, just like the [jump rules](/docs/jumps#rules).

| Condition | Kind | When it plays | Passes 1–8 |
| --- | --- | --- | --- |
| Always | Constant | Every pass. The dot has no cycle restriction. | ● ● ● ● ● ● ● ● |
| 2:2 | Second of two | Plays on passes 2, 4, 6, 8… | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Third of three | Plays on passes 3, 6, 9, 12… | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Fourth of four | Plays on passes 4, 8, 12, 16… | ○ ○ ○ ● ○ ○ ○ ● |
| 5:5–8:8 | Last of five to eight | Plays on the last pass of every five, six, seven or eight. 8:8 plays once in eight passes. | ○ ○ ○ ○ ○ ○ ○ ● (8:8) |
| 1x | Once on, once off | Plays one pass, skips the next. | ● ○ ● ○ ● ○ ● ○ |
| 2x | Twice on, once off | Plays two passes in a row, then skips the third. | ● ● ○ ● ● ○ ● ● |
| 3x | Three on, once off | Plays three passes in a row, then skips the fourth. | ● ● ● ○ ● ● ● ○ |
| 4x–7x | Four to seven on, once off | Plays four to seven passes in a row, then skips one. 7x skips only the eighth. | ● ● ● ● ● ● ● ○ (7x) |
| Last | Follows the previous dot | Plays only if the voice's previous dot played. If that dot failed its probability roll or its condition, this one stays silent. | Depends on the previous dot |
| Not last | Inverse of Last | Plays only if the voice's previous dot didn't. Useful for fallback notes and alternating responses. | Depends on the previous dot |

Try setting the first dot to 50% probability and the next to **Not last**. The second dot fills the gap when the first stays silent.

## Understand where a step starts {#pattern-phase}

By default, voice patterns continue across sequencer steps. With a bar-long step and an eighth-note voice, step 1 uses dots 1–8 and step 2 uses dots 9–16 of a sixteen-dot pattern. **Sync voices** resets the patterns at every step instead.

While stopped or paused, hover over a note or its velocity marker to find the dot that played it. A note symbol on the dot shows the pace, including any modulation. Hover over a dot to find its notes in the roll.

## See the dots a step reaches {#pace-bands}

The shaded **band** shows which dots a voice reaches on this step. Divide the step duration by the voice’s pace. In one bar of 4/4, a voice reaches 16 sixteenth notes, 8 eighth notes, 4 quarter notes, or 2 half notes. The band can cover at most one full pattern.

On a phone, the voice summary gives the number of pattern cycles per step. **½×** means half the pattern, **1×** means once through, and **2⅔×** means two full cycles and two thirds of the next.

While the sequence is stopped, the bands show the step in the editor. During playback they follow the step that is sounding. Change either pace and the bands resize at once. If the step modulates a voice's pace or pattern length, the band shows the modulated value.

![Step 1 of a 1 Bar sequence. Voices at 16th, 8th, 4th, and Half pace reach 16, 8, 4, and 2 dots.](/screenshots/pace-bands.png)

## When a band wraps {#band-wraps}

Each step picks up where the last one left off. If a step runs past the end of the pattern, the band splits and continues at dot 1. Square ends mark the split.

Here Voice 2 plays 8th notes from a 12-dot pattern. Step 1 reaches dots 1–8, so step 2 plays dots 9–12 and then 1–4. With **Sync voices** on, every step starts again from dot 1.

![On step 2, Voice 2 covers dots 9–12 and 1–4. Voices 3 and 4 have moved to dots 5–8 and 3–4.](/screenshots/pace-bands-wrap.png)

## Spot voices playing the same note {#collisions}

When two or more voices sound the same key at the same time, a **link icon** appears at the lower right of each dot that played it. Each collision has its own color, so links of one color belong together. A voice striking its own key again is not a collision. The links describe the step in the editor.

Select a marked dot and the other dots playing that pitch grow larger. Hover over it to see the pitch and voice numbers. Change the selection to return them to normal size.

Here Voice 1 plays **Up** through C4, E4, and G4 in sixteenth notes. Voice 2 repeats **Lowest** in eighth notes. Both start on C4. They meet again when Voice 1 reaches dot 7 and Voice 2 reaches dot 4.

![Link icons mark notes that overlap. Selecting one dot enlarges the others that play the same pitch.](/screenshots/collision-dots.png)

## Collisions in the piano roll {#collisions-piano-roll}

In the piano roll, look for two voice colors on the same key at the same time. Collapse the keyboard to hide unused keys and bring the notes closer together.

Hover over Voice 2’s first dot to outline its C4. Look halfway through beat two for the next overlap, between dots 4 and 7.

![Voice 2's first dot under the mouse, its C4 outlined in the piano roll where Voice 1's C4 sounds at the same time.](/screenshots/collisions.png)

## Reuse a set of voices {#reuse-patterns}

Use the arrows on the **Patterns** header above the lanes to import or export a `.midiseqpat.json` file. It contains all four voices' settings and patterns. Importing replaces the voices in one undo operation and leaves the sequencer and its steps intact.

