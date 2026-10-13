---
title: Performance actions
group: Shape the performance
description: Hold a step, change the route, or shift the notes while the sequence plays.
order: 11
---

## The four actions {#actions}

| Action | Key | Effect |
| --- | --- | --- |
| Hold | H | Keeps the current step while the voices continue playing. |
| Sync | Y | Makes the selected voice play at the sequencer's pace, one note per step. |
| Flip | F | Plays the loop down its columns instead of along its rows, from the next step onward. It plays the same steps as the loop does unflipped, only in another order: down each column as far as the loop reaches, then on to the next column. A loop of the first two rows of a 4-wide grid plays 1, 5, 2, 6, 3, 7, 4, 8; one ending halfway along the second row, at step 6, plays 1, 5, 2, 6, 3, 4; a loop within one row plays as it would unflipped. The playhead and the step editor following it follow that order. Recording moves on down the whole grid's column instead, and from its foot to the top of the next, so a growing Recorded loop fills column by column. |
| Transpose | T | Applies the sequencer's Transpose amount to new notes. |

Hold the button or key for as long as you want the action; with a button focused, holding Space or Enter works too. With **Latch** enabled, one click (or Space or Enter on the button) turns it on and the next turns it off. These keys do not take over while you type in an input, and **Settings → General → Single-key action shortcuts** turns H, Y, F and T off altogether.

## Try a held variation {#try-a-variation}

Start a sequence and hold **H** on a chord you want to stay on. The voices keep running their patterns over it. Hold **T** to apply the configured transposition, then release both to continue.

To make an action part of a patch, use its gear to add [modulation](/docs/modulation). An action envelope overrides the button on steps that contain it; other steps use the button's state.

