---
title: Find your way around
group: Start here
description: The sequencer sets the route. The grid holds the notes. The voices turn them into a performance.
order: 3
---

## The window {#the-window}

The window is one column: the **sequencer**'s settings in a row across the top, then the **grid**, the **step editor**, the voices' **pattern lanes**, with the open voice's settings in its card, and the **piano roll**, one under the next. The top bar contains the file and edit menus, settings, transport, and tempo.

The column scrolls as one. The sequencer's row scrolls away first. The grid stays at the top, shrinking as you scroll, and the piano roll grows to the bottom of the window.

![PUNCHER's main areas: the sequencer, the grid with the step editor, pattern lanes and piano roll under it, and the voices. Open any screenshot for a closer look.](/screenshots/midiseq.png)

## Step editor {#step-editor}

The step editor sits under the grid. Its header shows the selected step's number, scale, pace, and notes, with **Copy**, **Paste**, **Clear**, and the step's state. Use the chevron at its left to fold the editor down to that header and leave more room for the lanes and the roll. Unfolded, it lists the notes for editing, with the step's [jump](/docs/jumps). See [Steps & the grid](/docs/steps#notes).

## Voice settings {#voice-settings}

Open a voice — click one of its dots, or its number and instrument at the start of its lane — and its card holds its settings: **Enable** and **Solo** beside its name, then a strip across the top: the **Presets** wand, then its settings in joined groups — how many dots its pattern has with its pace, rule and velocity; its **Gate**, how long each note sounds; its transposition with its scale fit — and its instrument and MIDI channel. Where the card is too narrow for them all, the channel and instrument are behind the **⋯** button at the strip's end. The wand opens the voice's **Presets** panel under its card: named rhythms to choose from, Euclidean steppers, and edits such as Reverse and Double. See [Rhythm presets](/docs/voices#rhythm-presets). On a phone, the open voice's settings button opens its settings in a sheet. See [Voices & patterns](/docs/voices).

![The selected voice opens as a card, with its settings above its numbered pattern dots.](/screenshots/voice-tabs.png)

## Pattern dots {#pattern-dots}

Under the step editor, each voice has a lane of **pattern dots**: its rhythm. The four lanes share sixteen columns, so their dots line up. A colored dot plays a note and a grey dot is silent. Faded dots lie past the end of a shorter pattern. Click or tap a dot to select it and open its voice without changing the rhythm. Click or tap the selected dot again to turn it on or off. Right-click or long-press selects without toggling. A band marks the dots the step reaches ([pace bands](/docs/voices#pace-bands)), and chevrons mark voices playing the same note at once ([collisions](/docs/voices#collisions)). The figure at a lane's right end, such as **2×** or **¼×**, is how many times its pattern comes round in one step.

Each lane starts with the voice’s number and instrument; click them to open or close its card. **Enable** is its saved, automatable power toggle. **Solo** independently isolates the voice for listening without changing Enable. The arrows on the **Patterns** header import and export all four voices’ patterns. See [Enable and Solo](/docs/voices#enable-and-solo) and [Edit the pattern](/docs/voices#pattern-dots).

![Four pattern lanes, one for each voice, with its number, instrument, Enable, and Solo at the start.](/screenshots/pattern-dots.png)

## Envelope editor {#envelope-editor}

Under the lanes, the envelope editor shows the selected step as a piano roll of the notes the voices play. It takes the column's full width and the rest of its height. Its tabs hold a velocity lane for each voice, then the step's CC envelopes and modulated settings. Press **+** to add a CC.

Choose **Edit**, **Draw**, or **Erase** to work with points, and **Steps** or **Ramps** for how the value moves between them. **Grid** sets where new points snap. See [Velocity & CC envelopes](/docs/envelopes).

![The envelope editor with a CC 74 envelope ramping over the step's notes.](/screenshots/envelope-editor.png)

## Narrow windows {#narrow-windows}

In a narrower window the layout stays the same. Where the sequencer's row or an open voice's strip runs out of room, its controls go behind the **⋯** button at its end one after another, the least used first, rather than wrapping onto more lines.

## On a phone {#phone}

Below 768 px, the tabs are **Grid** and **Step**. The top bar keeps one menu, with the File and Edit commands, pattern import and export, Settings, and Help, beside the transport.

- **Grid** shows the grid and its action buttons. Long-press a step for its menu. Over the grid, one line sums up the sequencer's settings: size, pace, direction, loop, scale, and transpose. Tap it for the **Sequence** sheet, which has every setting the sequencer's row has, the scales found in the notes as chips under the scale.
- **Step** shows the step editor folded to its header, the open voice as two rows of eight dots, the other voices as small dots, and the piano roll.
- Click or tap a dot to select it and open its voice without changing the rhythm. Click or tap the selected dot again to turn it on or off. Right-click or long-press selects without toggling. Draw a finger across a voice's dots to paint them all the way the first one went; that opens nothing. In the open voice, hold a dot and then draw along the row to [select dots](/docs/voices#select-dots) instead.
- Tap a note in the piano roll to flash the dot that plays it.
- Once a dot is selected, the bar at the bottom names it. **Options** opens all of the dot's options in a sheet.
- The open voice's card sums up its settings beside its name. The settings button beside **Enable** and **Solo** opens them all in a sheet: pace, pattern, rule, velocity, gate, transposition and scale fit, MIDI channel, and instrument.
- The wand beside it opens the voice's **Presets** in a sheet: **Preset** opens the list of named rhythms in a sheet of its own, and choosing one sets the dots at once. Under it are the Euclidean steppers, the voice's pace, and the edits. See [Rhythm presets](/docs/voices#rhythm-presets).

![The phone’s Step tab with Voice 1 open, two rows of pattern dots, and the piano roll below.](/screenshots/phone.png)

## Transport and tempo {#transport}

**Play** starts the sequence from the selected step, or from the start of the loop range when that step is outside it. **Audition step** stays off until the sequence is stopped. **Record** arms MIDI input recording, starting on the selected step. Set the tempo from **20 to 400 BPM** by typing, dragging vertically, or using the minus and plus buttons.

The clock counter before the transport reads **measure:beat**, starting at **001:01**, with four quarter-note beats per measure. It advances during sequence playback, Play step, and click auditions. Pause holds the count. Stop resets the counter, selects step **01**, and hides the counter; an audition's counter also hides when the sound ends.

If you cannot hear or record anything, read the note in the bottom-left corner (it moves to the top-left while it would cover the control you are on; Escape dismisses it). It reports missing routes, missing inputs, synth loading, and a browser without Web MIDI.

## Editing values {#editing-values}

Number controls support typing, minus and plus buttons, and vertical dragging. Slow dragging makes small changes; faster dragging covers more of the range. A drag creates one undo entry.

**Edit → Undo** and **Redo** also work for step edits, recording takes, and MIDI imports.
