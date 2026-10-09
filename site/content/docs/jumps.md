---
title: Conditional jumps
group: Build a sequence
description: Repeat a phrase, take a detour, or let chance choose the next step.
order: 7
---

## Add a jump {#add-a-jump}

Select a step, then choose **+ Jump rule** beside **+ Add note**. Set a rule, a probability and a destination. Use the crosshair to pick a destination directly from the grid. Each step can have one jump.

When the rule passes and the probability roll succeeds, playback moves to the destination. When it fails, it follows the normal route or the **normal** step you specify. Use **X** to remove the jump.

![This step jumps to step 1 half the time and otherwise continues normally.](/screenshots/step-editor.png)

## Jump rules {#rules}

The rules are the same cycles a voice's [dot conditions](/docs/voices#dot-conditions) use, and the rule menu draws each one's first eight visits: ● passes, ○ fails.

| Rule | Passes when… |
| --- | --- |
| Always | Every visit. |
| 2:2–8:8 | The last visit in each group of two to eight arrives. |
| 1x–7x | The chosen number of visits pass, then one fails. The cycle repeats. |

## Probability {#probability}

**Probability** sits beside the rule, from 10% to 100%. Each time the rule passes, a new roll decides whether the jump is taken, so a 2:2 rule at 50% jumps on half of its every-second visits.

For a simple variation, give the end of a phrase an Always jump at **50%** back to its start. Some passes repeat the phrase; others continue to the next section.

Files saved before jumps had a probability open with each percentage rule as an Always rule at that probability. Their Last and Not last rules, which followed whichever jump came before anywhere in the sequence, open as Always.

## Read jumps in the grid {#read-the-grid}

A jump has two dots in the same color: one at the source's top right and one at the destination's bottom right. Follow the pair to see its route. Several pairs can coexist across the grid.

![The matching colored dots connect a jump's source and destination.](/screenshots/grid.png)

