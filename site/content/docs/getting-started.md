---
title: Your first sequence
group: Start here
description: Play a C major arpeggio over a bass line using just one step.
order: 2
---

## Before you start {#before-you-start}

Save any patch you want to keep, then choose **File → New** in PUNCHER. You’ll use the built-in synth for this example. You only need [Web MIDI](/docs/introduction#browser-support) if you want to connect a MIDI device.

You’ll enter one chord and play it two ways. Voice 1 will pick out the notes one at a time. Voice 2 will play the bass.

## 1. Choose a sound {#choose-a-sound}

In **Settings → MIDI → Outputs**, tick **Built-in synth**. The first time you use it, wait for the SoundFont to download. Close Settings, then click **1** at the left of the first voice and choose an **Instrument**.

If you want to send MIDI to a DAW or hardware instead, follow [Connect MIDI](/docs/midi).

![Enable the built-in synth to hear the sequence directly in your browser.](/screenshots/settings-midi.png)

## 2. Enter a chord {#enter-a-chord}

Click **step 1** in the grid. In the editor below it, use **+ Add note** three times. Type **C3**, **E3**, and **G3** into the three note fields.

Above the grid, set **Size** to **4**, **Pace** to **1 Bar**, and **Loop** to **Recorded**. The loop ends at the last step with notes, controllers, or a rest. For now, you’ll hear just step 1.

![Step 1 with C3, E3, and G3. The editor shows C beside the keyboard when it recognizes the chord.](/screenshots/first-chord.png)

## 3. Give it a rhythm {#give-it-a-rhythm}

In **Voice 1**, turn on **Enable**. Set **Pace** to **8th** and **Rule** to **Up**. Leave the other voices off.

Press **Play**. You should hear C, E, and G in order. The chord lasts a bar, but the voice plays a note every eighth note. To leave a gap, select a colored dot and click it again to switch it off. [More about pattern dots](/docs/voices#pattern-dots)

## 4. Add a second voice {#add-a-second-voice}

Enable **Voice 2** and set its **Rule** to **Lowest**, **Pace** to **4th**, and **Transpose** to **−12**. Try a bass instrument.

Listen for a low C on each beat under the arpeggio. Add chords to steps 2–4 and both parts will follow the changes.

## 5. Save your patch {#save-your-patch}

Choose **File → Save** to keep an editable `.midiseq.json` file. It includes your notes, voice settings, patterns, and modulation.

To use what you hear in another app, [export MIDI or audio](/docs/export).

