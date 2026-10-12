---
title: Modulation
group: Shape the performance
description: Use a step's envelope to change voice settings, sequencer settings, or performance actions.
order: 10
---

## Connect an envelope to a setting {#bind-a-setting}

Hover a setting's label and click its **gear**. Choose a CC and the range of values it should cover, then press **Modulate**. PUNCHER suggests an unused, undefined MIDI controller number. Two settings cannot share a CC.

The envelope opens on the selected step at the setting's current value. Draw a change to hear the modulation. Its vertical axis shows the setting's actual values, such as note paces or rules, instead of raw CC numbers.

![Voice 1's pace is controlled by a CC envelope, with a range from eighth to thirty-second notes.](/screenshots/modulation.png)

## Base values and playback values {#base-values}

A step with a bound CC envelope drives the setting. A step without one uses the field's saved value. During playback, the field displays the envelope's value in the envelope color. Hover or edit the field to see and change its saved value.

Click the gear again to change the mapping, find the affected steps, or remove the binding. Removing a binding keeps the envelopes as ordinary CCs.

## When changes take effect {#timing}

A step's duration is determined by the sequencer pace when the step begins. Voices follow their envelopes as they play. Size, Direction, and Loop are read from the outgoing step at each transition. **Sync voices** is read as each step begins, so its envelope's Off/On value at the start of the step decides whether the voices restart there. Changes to Size or Notes per step keep the underlying stored steps and notes.

**Hold**, **Sync**, **Flip**, and **Transpose** also accept modulation from their action buttons' gears. Their envelopes use Off and On. Hold and Flip are read at step end, Sync at step entry, and Transpose at each note.

A voice's **Enable** switch has a gear too, with Off and On, so an envelope can mute or bring in a voice on chosen steps. It is read at each of the voice's dots. Mute and solo change the saved value, which steps without an envelope keep.

A voice's **Channel** and **Instrument** have gears as well. A modulated channel moves the voice's notes to another MIDI channel as they start. A modulated instrument sends the built-in synth a program change before the voice's next note whenever the instrument changes, and switches back on steps without an envelope. MIDI exports include those program changes.

The sequencer's **Scale** has two gears, one on the tonic and one on the scale, so an envelope can move the key, the scale, or both. The tonic alone keeps whichever scale the patch has. Patches saved before this split keep their scale modulation's range of scale names.

The small **Hold**, **Sync**, **Flip**, and **Transpose** icons in the grid's title bar show the same gears on hover as the buttons under the grid.

## Modulate one dot {#dot-options}

Click a dot, or right-click it to leave it as it is, to open its options under its voice's dots. **Articulation**, **Ratchet**, **Probability**, and **Condition** each have a gear, shown while you point at the control, which binds that option of that dot, in that voice, to a CC of its own. A dot's options are read each time the voice reaches it.

A dot's **Accent** and **Velocity** have no gear: set them on the dot, or draw them in the voice's [Velocity tab](/docs/envelopes#velocity). Patches saved with a modulation of either open without it, and its envelopes stay as plain CCs.

A dot modulation belongs to the dot's place in the pattern. Shifting, swapping, or inserting dots doesn't move it.

## Modulate a voice's rhythm {#rhythm}

In a voice's [Presets](/docs/voices#rhythm-presets), **Preset**, **Hits**, **Length**, **Rotate**, and **Pace** each have a gear. Preset's gear shows while you point at its name or the list, and runs through the presets in the order the list has them, as a menu's modulation runs through its options. Its first value, **As drawn**, is the voice's own dots. Hits, Length, and Rotate are the Euclidean rhythm's, and their envelopes are named **Euclidean hits**, **Euclidean length**, and **Euclidean rotate**. Euclidean length is not the voice's **Pattern**: it redraws the dots as well as setting how many play.

The dots you draw stay the voice's own. A step without an envelope plays them as drawn, hand edits and all, and so does a step whose envelope holds the value the dots already are: the preset they match, or the hits, length, and rotate they read as. Only a step whose value differs redraws them, and only for that step. A preset puts on its dots, length, pace, and rule, as choosing it does. Hits, Length, and Rotate turn the dots on and off as that Euclidean rhythm, and each dot keeps its other options. Where a step drives both, the preset goes on first and the Euclidean values are read against its dots. A step driving the voice's Pace or Rule as well has the last word over a preset's.

These are read as the step begins, so the rhythm never changes partway through a step. While the sequence plays, the panel shows the step's preset and values in the envelope color, and the band over the card's dots reaches as far as the step's length and pace take it. The dots themselves stay the ones you drew.

## Sending modulation CCs {#external-ccs}

Modulation envelopes also send their MIDI CC messages unless **Settings → MIDI → Send modulation CCs** is off. Disable this when the controller would unintentionally change an external instrument. MIDI export has a separate **Modulation CCs** choice.

