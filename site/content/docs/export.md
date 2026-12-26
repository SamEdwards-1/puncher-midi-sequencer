---
title: Export MIDI or audio
group: Files & recording
description: Save a MIDI file for your DAW or render a WAV or MP3 with the built-in synth.
order: 14
---

## Export the sequence as MIDI {#export-midi}

Choose **File → Export MIDI…** and tick the voices and controllers you want. Choose how many passes to play. The preview shows the resulting length in steps, bars, and time.

Choose **All on one track** for a single MIDI track. To edit the parts separately in your DAW, choose **A track per voice**. CCs then get their own track. Both layouts preserve MIDI channels and instruments. Export runs silently.

![Choose voices, controllers, track layout, and the number of passes.](/screenshots/export-midi.png)

## Export one step {#export-a-step}

Select a step and choose **File → Export Step MIDI…**, or right-click the step and choose **Export step as MIDI**. The file captures one step, including its CCs, as it sounds the first time through the sequence. You can change the shared export options under **Settings → MIDI Export**.

In Chrome or Edge, you can also drag a grid step onto the desktop, a folder, or an app that accepts MIDI files. It uses those same export settings.

## Render audio {#render-audio}

Choose **File → Render Audio…** for a WAV or MP3 rendered through the SoundFont selected in **Settings → SoundFont**. This uses the built-in synth even when live playback is routed elsewhere.

Choose 44.1 or 48 kHz, stereo or mono, and the number of passes. For WAV, choose 16-bit, 24-bit, or 32-bit float. For MP3, choose 128–320 kbps.

If the last note cuts off, add up to ten seconds of **Tail** for the release and reverb. **Normalize** sets the loudest peak to −1 dB.

Press **Render**, choose a destination, and wait for loading, rendering, and encoding to finish. **Cancel** stops the render.

![Audio render settings, including the release tail and normalization.](/screenshots/render-audio.png)

## Why two exports can sound different {#randomness}

PUNCHER makes new random choices each time it exports MIDI or renders audio. If you like a particular take, keep that file. Save the patch too if you want to edit the sequence later.

