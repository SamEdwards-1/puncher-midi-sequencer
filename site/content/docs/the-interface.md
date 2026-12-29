---
title: The PUNCHER editor
group: Start here
description: Where to edit a chord, change a rhythm, or check which notes a voice plays.
order: 3
---

## Find the controls {#the-window}

Use the top bar to open a file, change settings, or start playback. The row just below it sets the length, timing, and key of the sequence.

Select a step in the **grid** to see its notes in the **step editor**. Below that, the four **pattern lanes** show each voice’s rhythm. Scroll down for more room in the **piano roll**. The grid shrinks and stays at the top so you can still switch steps.

![Step 8 is selected. Below the grid, Voice 1 is open above the piano roll.](/screenshots/midiseq.png)

## Step editor {#step-editor}

Click the arrow beside the step number to show or hide its notes and [jump rule](/docs/jumps). Even with the editor closed, you can see the notes, scale, and pace, change the step’s state, or use **Copy**, **Paste**, and **Clear**. [How to edit notes](/docs/steps#notes)

## Voice settings {#voice-settings}

Click a voice’s number or instrument to open its settings. The top row controls the whole voice. The row below the dots controls just the selected dot.

Use **Enable** to save a voice’s on or off state with the patch. Use **Mute** or **Solo** to listen to individual parts while editing. The wand beside **Pattern** opens the rhythm presets.

[Enable and Solo](/docs/voices#enable-and-solo) · [Rhythm presets](/docs/voices#rhythm-presets) · [Voices & patterns](/docs/voices)

![The selected voice opens as a card, with its settings above its numbered pattern dots.](/screenshots/voice-tabs.png)

## Pattern dots {#pattern-dots}

Read each row from left to right. Colored dots play notes, gray dots are silent, and faded dots fall beyond the pattern’s length. A [shaded band](/docs/voices#pace-bands) shows how far the pattern gets during this step. A [link icon](/docs/voices#collisions) marks two voices playing the same pitch at once.

Select a dot to see its settings. Click it again to turn it on or off. To select without toggling, right-click or long-press. The arrows beside **Patterns** [import or export all four voices](/docs/voices#reuse-patterns).

![Four pattern lanes, one for each voice, with its number, instrument, Mute, and Solo at the start.](/screenshots/pattern-dots.png)

## Envelope editor {#envelope-editor}

The piano roll shows what the voices play on the selected step. Choose a **Velocity** tab to edit one voice’s dynamics. The remaining tabs show MIDI controllers (CCs) and any settings they control. Press **+** to add a controller.

Choose **Edit**, **Draw**, or **Erase** to work with points, and **Steps** or **Ramps** for how the value moves between them. **Grid** sets where new points snap. See [Velocity & CC envelopes](/docs/envelopes).

![The envelope editor with a CC 74 envelope ramping over the step's notes.](/screenshots/envelope-editor.png)

## Narrow windows {#narrow-windows}

If a control is missing from the sequencer or voice toolbar, open **⋯** at the end of the row.

## On a phone {#phone}

Below 768 px, the tabs are **Grid** and **Step**. The top bar keeps one menu, with the File and Edit commands, pattern import and export, Settings, and Help, beside the transport.

- **Grid** shows the steps. Long-press a step for its menu. Tap the summary above the grid for all **Sequence** settings, including suggested scales.
- **Step** shows the step editor folded to its header, the open voice as two rows of eight dots, the other voices as small dots, and the piano roll.
- Tap a dot to select it. Tap again to switch it on or off. Drag across dots to give them the same state as the first one. To [select a range](/docs/voices#select-dots) instead, hold a dot in the open voice before dragging.
- Tap a note in the piano roll to flash the dot that plays it.
- Tap **Options** in the bottom bar to edit the selected dot.
- Tap the sliders beside the voice name to change its rhythm, pitch, instrument, or MIDI channel.
- Tap the wand, then **Preset**, to [choose a rhythm](/docs/voices#rhythm-presets). The pattern changes as soon as you choose one.

![The phone’s Step tab with Voice 1 open, two rows of pattern dots, and the piano roll below.](/screenshots/phone.png)

## Transport and tempo {#transport}

**Play** starts at the selected step. If it’s outside the loop, playback starts at the beginning of the loop. Use **Step** to hear the selected step while stopped. **Record** starts a MIDI take at the selection.

Set the tempo from **20 to 400 BPM**. Click the time signature beside it (usually **4/4**) to set the meter or add a change at a particular bar.

The counter reads **bar.beat.sixteenth**. For example, **1.2.1** is the start of beat two in the first bar. Pause keeps your place. Stop resets the counter and hides it. The counter also appears while you audition a step.

If playback or recording is silent, check the message in the upper or lower left corner. It can tell you which MIDI connection is missing or whether the synth is still loading. Press Escape to dismiss it.

## Editing values {#editing-values}

Type a value, use the minus and plus buttons, or drag vertically. Drag slowly for small adjustments or faster to cover more of the range. Undo reverses the whole drag.

**Edit → Undo** and **Redo** also work for step edits, recording takes, and MIDI imports.
