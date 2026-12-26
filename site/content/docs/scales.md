---
title: Scales & transposition
group: Build a sequence
description: Keep a part in key or transpose it by up to two octaves.
order: 8
---

## Choose a scale {#choose-a-scale}

Set the tonic and scale in the sequencer's row over the grid. The scale list starts with up to four scales that fit the stored notes. On a phone, the **Sequence** sheet shows them as tags under the scale, plus **Chromatic** for no scale constraint. The wand selects the best match.

You can type any note into the step editor. Red notes fall outside the scale. Each voice decides how to handle them during playback. The piano roll marks the keys in the scale.

On desktop, the small keyboard to the left of the grid lights up every pitch used in the sequence. Red keys show where the sequence falls outside your chosen scale.

## Fit notes to the scale {#scale-fit}

If you record a note and hear a different pitch on playback, check both settings.

- **Recording fit** applies as notes arrive from your [MIDI keyboard](/docs/recording#record-notes). Changing it later leaves the recorded notes alone.
- **Scale fit** applies when a voice plays a note, after any transposition. This includes notes you entered by hand. Check the piano roll to see the result.

| Fit | Result |
| --- | --- |
| Up | Move to the nearest scale note above. |
| Down | Move to the nearest scale note below. |
| Exclude | Do not play the out-of-scale note. |
| Ignore | Play the note unchanged. |

MIDI import has its own fit choice and previews the affected notes before you apply it.

When you [insert chords](/docs/import-and-save#chord-progressions), PUNCHER keeps your scale if every chord tone fits. Otherwise it switches to the progression’s scale or clears the scale if none fits.

## Transpose voices or the sequence {#transpose}

Each voice can shift its notes by up to **24 semitones** in either direction with its own **Transpose** setting. The sequencer's **Transpose** amount applies to new notes while the Transpose action is held or latched.

Choose from major, minor, Dorian, Phrygian, Lydian, Mixolydian, harmonic minor, major pentatonic, minor pentatonic, and minor blues. MIDI import offers additional scales.

