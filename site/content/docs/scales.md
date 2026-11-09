---
title: Scales & transposition
group: Build a sequence
description: Choose a tonal center and decide what happens to notes outside it.
order: 8
---

## Choose a scale {#choose-a-scale}

Set the tonic and scale in the sequencer's row over the grid. The scale list starts with up to four scales that fit the stored notes. On a phone, the **Sequence** sheet shows them as tags under the scale, plus **Chromatic** for no scale constraint. The wand selects the best match.

The step editor marks notes outside the scale in red, but does not change notes entered by hand; each voice fits them as it plays. The envelope editor's keyboard also marks the scale's keys.

On a desktop, a second keyboard under the sequence's name, left of the grid, lights every pitch class the steps use: the sequence's own scale. Any of those notes outside the scale that is set are lit in red.

## Fit notes to the scale {#scale-fit}

Two fit settings decide what happens to notes outside the scale, at different times:

- **Recording fit** (the sequencer's row) — applies only to notes coming in while you [record](/docs/recording#record-notes). It never changes playback.
- **Scale fit** (each voice) — applies to every note the voice plays, after the voice's own **Transpose** and the sequencer's. It applies even when neither moves the note, so steps entered by hand with notes outside the scale are fitted too. The piano roll shows the notes as the voices fit them.

| Fit | Result |
| --- | --- |
| Up | Move to the nearest scale note above. |
| Down | Move to the nearest scale note below. |
| Exclude | Do not play the out-of-scale note. |
| Ignore | Play the note unchanged. |

MIDI import has its own fit choice and previews the affected notes before you apply it.

Inserting a chord progression keeps the scale if it holds every chord note, replaces it with the progression's scale if not, and clears it when no listed scale holds them, because a voice would otherwise bend the chord.

## Transpose voices or the sequence {#transpose}

Each voice can shift its notes by up to **24 semitones** in either direction with its own **Transpose** setting. The sequencer's **Transpose** amount applies to new notes while the Transpose action is held or latched.

The patch offers major, minor, dorian, phrygian, lydian, mixolydian, harmonic minor, major pentatonic, minor pentatonic, and minor blues. MIDI import offers the wider scale library.

