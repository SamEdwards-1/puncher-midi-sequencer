---
title: Record a performance
group: Files & recording
description: Record chords from a MIDI keyboard and turn a knob to record controller changes.
order: 12
---

## Record notes {#record-notes}

1. Enable your keyboard in **Settings → MIDI → Inputs**.
2. Set **Notes per step** to the number of notes each step should hold.
3. Select the first step you want to fill and press **Record**. Click another step at any time to record there.
4. Play a chord or enter notes one at a time.

With **Notes per step** set to 3, play C, E, and G to fill a step. Playing C twice counts only once. PUNCHER advances when the step is full. If you chose a scale, [Recording fit](/docs/scales#scale-fit) determines which pitches reach the step.

## Record controller movements {#record-controllers}

Turn a MIDI knob while recording to capture a CC envelope. During playback, messages are timed against the sounding step. While stopped, they are spread across the recording step in arrival order.

A later pace change keeps the recorded timing. A shorter step plays only the part that fits. A longer step holds the last value. PUNCHER ignores channel-mode messages, bank select, and RPN/NRPN data entry.

## Finish a take {#finish-a-take}

Press **Record** again to finish. You can undo the whole take at once. Pressing Play, clearing the step, importing MIDI, or starting, opening, or saving a patch also ends the take.

If nothing arrives, check the enabled input and its channel, note, and CC filters before trying another take.

