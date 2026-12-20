---
title: Troubleshooting
group: Reference
description: Check the signal path, recording filters, and playback rules when something sounds wrong.
order: 17
---

## There is no sound {#no-sound}

1. Read the note in the bottom-left corner of the app (or the top-left, if it moved clear of the control you are on), if there is one.
2. Check **Settings → MIDI → Outputs**. Enable the built-in synth or the intended MIDI port.
3. If using the synth, wait for its SoundFont to load, then click Play.
4. Make sure a voice is enabled, has active pattern dots, and reads a step with notes. Check its velocity.
5. For external MIDI, check the receiving app's input, channel, track monitoring, and instrument.

A rest intentionally plays no notes. A scale fit of Exclude can also silence out-of-scale notes.

## My MIDI device is missing {#missing-midi}

Connect the device or start the virtual port utility before checking **Settings → MIDI**. Allow MIDI access in the browser's site permissions. If PUNCHER reports blocked access, use **Try again** after changing that permission.

Use a browser that [supports Web MIDI](/docs/introduction#browser-support). Safari needs an [extension](/docs/midi#safari). A browser cannot create a virtual MIDI port for you: use [loopMIDI](/docs/midi#loopmidi) on Windows or the [IAC Driver](/docs/midi#macos) on a Mac.

## MIDI stopped reaching another app on Windows {#midi-stopped-windows}

If a port that was working goes silent while the sending app still plays and loopMIDI's counter still climbs, the fault may be in Windows and not in either app. Restart the Windows MIDI Service:

1. Close your music apps.
2. Open PowerShell as administrator and run:

   ```powershell
   Restart-Service midisrv
   ```

3. Open your apps again, and choose the ports again if they were dropped.

This has been seen with no PUNCHER loaded, and its cause isn't known. A restart brought MIDI back when it was tried, but it is not a lasting fix: MIDI later stopped again and came back by itself. Before blaming a route, check the port with another app.

## Recording does not advance {#recording}

A step advances only after it reaches **Notes per step**. Playing the same key again does not fill another slot. Check the input filter and selected scale, which may reject or merge the notes you play. Lower Notes per step if you want fewer notes in each step.

## The rhythm changes between steps {#unexpected-rhythm}

Voice patterns normally continue through step changes. Enable **Sync voices** to restart them at each step. Check dot probability and conditions, jump rules, and modulation when playback varies.

If the sequence stays on one step, check the **Hold** action, Latch, and any Hold envelope. A Hold envelope that is still On at step end can keep repeating the step.
