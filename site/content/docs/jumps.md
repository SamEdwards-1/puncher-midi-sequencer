---
title: Conditional jumps
group: Build a sequence
description: Repeat a phrase on every pass, every few passes, or at random.
order: 7
---

## Add a jump {#add-a-jump}

Select a step, then choose **+ Jump rule** beside **+ Add note**. Set a rule, a probability and a destination. Use the crosshair to pick a destination directly from the grid. Each step can have one jump.

Playback jumps only if both tests pass. Otherwise it goes to **Next** or to the step you set under **Normal**. Click **×** to remove the jump.

![This step jumps to step 1 half the time and otherwise continues normally.](/screenshots/step-editor.png)

## Jump rules {#rules}

The menu previews the first eight visits to the step. A filled dot (●) means the rule passes. An empty dot (○) means it fails. [Dot conditions](/docs/voices#dot-conditions) use the same cycles.

| Rule | Passes when… |
| --- | --- |
| Always | Every visit. |
| 2:2–8:8 | The last visit in each group of two to eight arrives. |
| 1x–7x | The chosen number of visits pass, then one fails. The cycle repeats. |

## Probability {#probability}

Set **Probability** from 10% to 100%. PUNCHER checks the rule first. With **2:2** at **50%**, visits 1, 3, and 5 always follow the normal route. On visits 2, 4, and 6, the jump has a fresh 50% chance.

To repeat a phrase at random, set a jump on its last step. Choose **Always**, set **Probability** to **50%**, and target the first step of the phrase.

In older files, percentage rules open as **Always** with the same probability. The former **Last** and **Not last** jump rules open as **Always**.

## Read jumps in the grid {#read-the-grid}

Look for the same letter and color on two steps. The badge at the top right marks the step with the rule. The matching target at the bottom right marks the destination. A step can receive more than one jump.

![The blue H badges show the jump from step 8 back to step 1.](/screenshots/grid.png)

