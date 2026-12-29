---
title: Troubleshooting
group: Reference
description: Find the cause of silent playback, missing MIDI devices, or a recording stuck on one step.
order: 17
---

## There is no sound {#no-sound}

1. Check the message on the left side of the window for a missing output or a SoundFont that’s still loading.
2. Check **Settings → MIDI → Outputs**. Enable the built-in synth or the intended MIDI port.
3. If using the synth, wait for its SoundFont to load, then click Play.
4. Choose a step with notes. Check that at least one voice is enabled, unmuted, and has active dots and a velocity above zero. Check **Solo** on the other voices too.
5. For external MIDI, check the receiving app's input, channel, track monitoring, and instrument.

If only some notes are missing, check for rests and for voices with **Scale fit** set to **Exclude**.

## My MIDI device is missing {#missing-midi}

Connect the device or start the virtual port utility before checking **Settings → MIDI**. Allow MIDI access in the browser's site permissions. If PUNCHER reports blocked access, use **Try again** after changing that permission.

Use a browser that [supports Web MIDI](/docs/introduction#browser-support). Safari needs an [extension](/docs/midi#safari). To connect two apps on the same computer, set up a virtual port with [loopMIDI](/docs/midi#loopmidi) on Windows or the [IAC Driver](/docs/midi#macos) on a Mac.

## MIDI stopped reaching another app on Windows {#midi-stopped-windows}

If loopMIDI’s counter keeps rising but the receiving app goes silent, try the same port in another app. If it fails there too, restarting the Windows MIDI Service may restore the connection.

1. Close your music apps.
2. Open PowerShell as administrator and run:

   ```powershell
   Restart-Service midisrv
   ```

3. Open your apps again, and choose the ports again if they were dropped.

This is a temporary workaround. If MIDI drops out again, the cause may lie elsewhere.

## Recording does not advance {#recording}

A step advances only after it reaches **Notes per step**. Playing the same key again does not fill another slot. Check the input filter and selected scale, which may reject or merge the notes you play. Lower Notes per step if you want fewer notes in each step.

## The rhythm changes between steps {#unexpected-rhythm}

Voice patterns normally continue through step changes. Enable **Sync voices** to restart them at each step. Check dot probability and conditions, jump rules, and modulation when playback varies.

If the sequence stays on one step, check the **Hold** action, Latch, and any Hold envelope. A Hold envelope that is still On at step end can keep repeating the step.
