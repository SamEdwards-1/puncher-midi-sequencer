---
title: Modulation
group: Shape the performance
description: Draw changes to a setting, such as the pace of a single voice, and hear them on one step.
order: 10
---

## Connect an envelope to a setting {#bind-a-setting}

To speed up Voice 1 during a step, hover over its **Pace** label and click the **gear**. Choose a MIDI controller (CC), set **From** to **32nd** and **To** to **8th**, then press **Modulate**. PUNCHER suggests an unused CC. Each setting needs its own.

The new envelope starts at the saved pace. Draw a line from the top of the graph to the bottom. You’ll hear the notes get faster as their duration gets shorter. The labels on the right show the actual pace. **From** is always the low end of the range and **To** is the high end.

![Voice 1's pace is controlled by a CC envelope, with a range from thirty-second to eighth notes.](/screenshots/modulation.png)

## Base values and playback values {#base-values}

During playback, the field shows the current value in the envelope’s color. Hover over the field to see the saved value, or edit it to change what you hear on steps without an envelope.

Click the gear again to change the mapping, find the affected steps, or remove the binding. Removing a binding keeps the envelopes as ordinary CCs.

## When changes take effect {#timing}

| Setting | When PUNCHER reads it |
| --- | --- |
| Sequencer **Pace**, **Sync voices**, and the **Sync** action | At the start of the step |
| **Hold** and **Flip** | At the end of the step |
| Voice **Enable** | At each dot |
| **Transpose** action and voice **Channel** | At each new note |

To automate a performance action, use the gear on its button. If **Hold** is still on at the end of a step, the same step can keep repeating. **Solo** only affects monitoring and has no gear.

Lowering **Notes per step** leaves the extra notes in the patch. Changing **Instrument** sends a program change before the next note. A step without that envelope restores the saved instrument. MIDI exports include these changes.

The sequencer’s **Size**, **Direction**, **Loop**, **Scale**, tonic, **Transpose**, and **Recording fit** cannot be modulated. Older patches discard those bindings on load but keep their envelopes as ordinary CCs. A voice’s own Transpose and Scale fit still support modulation.

## Modulate one dot {#dot-options}

Select a dot and hover over **Articulation**, **Ratchet**, **Probability**, or **Condition**. Click the gear to assign a CC to that option. The voice checks it each time it reaches the dot.

Set **Accent** and **Velocity** directly on the dot or edit the [velocity lane](/docs/envelopes#velocity). Older patches keep any envelopes for these settings as ordinary CCs.

A dot modulation belongs to the dot's place in the pattern. Shifting, swapping, or inserting dots doesn't move it.

## Modulate a voice's rhythm {#rhythm}

Open [Presets](/docs/voices#rhythm-presets) and use the gear on any highlighted preset. The gear controls the same setting from every row. The range follows the list, starting with **As drawn** and ending with [your custom presets](/docs/voices#custom-presets). You can narrow it with **From** and **To**. If you delete a preset, its place in the envelope plays the original dots.

The gears beside **Hits**, **Length**, and **Rotate** create Euclidean envelopes. **Euclidean length** redraws the rhythm. The voice’s **Pattern** control only changes how many dots play.

Your hand edits stay in the patch. You’ll hear them on steps without an envelope and whenever the envelope matches the pattern you drew.

## Pattern automation {#pattern-automation}

Switch a **Preset** envelope to Offbeats halfway through the first pattern cycle. Only dots starting after the switch use Offbeats. Each takes the dot at the same position in the preset, repeating shorter presets as needed. Switch back to **As drawn** to hear the original dots.

The envelope runs for one cycle, calculated from the pattern length and pace at the start of the step. If the step lasts longer, the remaining dots use the envelope’s starting value.

Preset automation leaves **Pattern**, **Pace**, and **Rule** alone. Use their own gears to change them. While a preset is automated, use the Pace gear in the voice toolbar.

## Euclidean automation {#euclidean-automation}

PUNCHER reads Hits, Length, and Rotate once at the start of the step. The resulting rhythm changes which dots play and keeps their individual options. If **Pattern** length also has an envelope, that length takes priority.

Choose either preset or Euclidean automation for each voice. The panel explains why the other gears are unavailable. If an older patch uses both, PUNCHER keeps preset automation and treats the Euclidean envelopes as ordinary CCs.

While the sequence plays, the panel shows the step's preset and values in the envelope color. The dots on the card stay the ones you drew.

## Sending modulation CCs {#external-ccs}

Modulation envelopes also send their MIDI CC messages unless **Settings → MIDI → Send modulation CCs** is off. Disable this when the controller would unintentionally change an external instrument. MIDI export has a separate **Modulation CCs** choice.

