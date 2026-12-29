---
title: Connect MIDI
group: Start here
description: Listen in your browser, send notes to a DAW, or sync two sequencers.
order: 4
---

## Use the built-in synth {#built-in-synth}

In **Settings → MIDI → Outputs**, tick **Built-in synth**. Select a voice to choose its General MIDI instrument. No external MIDI port is needed.

Under **Settings → SoundFont**, you can add **SF2, SF3, or DLS** files. The selected SoundFont supplies both live synth playback and audio rendering. SoundFonts are stored in the browser.

![Choose the SoundFont used by the built-in synth and audio renderer.](/screenshots/settings-soundfont.png)

## Send MIDI to another instrument {#external-output}

1. Connect the hardware. For another app on the same computer, set up a virtual port with [loopMIDI](#loopmidi) on Windows or the [IAC Driver](#macos) on a Mac.
2. In your DAW or instrument, enable that port as an input. Arm or monitor the receiving track as needed.
3. In PUNCHER, tick the same port under **Settings → MIDI → Outputs**.
4. Match the receiving instruments to the voices' MIDI channels. Each voice has a different channel.

Every ticked **Output** receives all four voices. Use **Voice outputs** to send a single part to an extra port. For four separate routes, untick the shared outputs and give each voice its own port.

Step CCs go only to shared outputs. Set up MIDI clock and transport separately under **Clock**.

![Shared outputs carry all voices. Voice outputs add individual routes.](/screenshots/settings-midi.png)

## Set up loopMIDI on Windows {#loopmidi}

[loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) lets two Windows apps share a virtual MIDI cable. Create one port per connection.

1. Download and install loopMIDI, then open it.
2. Type a name for the port, such as `PUNCHER out`, and press **+**.
3. Reload PUNCHER, or reopen **Settings → MIDI**. The port appears under **Outputs** and **Inputs**.
4. Tick it under **Outputs** in PUNCHER, and choose it as the MIDI input in your DAW.

loopMIDI must be running for its ports to exist. Turn on its option to start with Windows if you use it often.

## Set up the IAC Driver on macOS {#macos}

Open **Applications → Utilities → Audio MIDI Setup** and choose **Window → Show MIDI Studio**. For help with hardware, see [Apple’s MIDI setup guide](https://support.apple.com/guide/audio-midi-setup/set-up-midi-devices-ams875bae1e0/mac).

To send MIDI to another app on the same Mac, use the built-in **IAC Driver**:

1. In MIDI Studio, double-click **IAC Driver**.
2. Tick **Device is online**. Add more ports with **+** if you want separate routes.
3. Reload PUNCHER. The IAC ports appear under **Outputs** and **Inputs** in **Settings → MIDI**.

## Safari {#safari}

To use a MIDI device in Safari, install the third-party [Safari WebMIDI extension](https://triglavmodular.hu/mods/safari-webmidi/) and allow it on this site. You can play the built-in synth without the extension. See [Browser support](/docs/introduction#browser-support) for browsers with built-in Web MIDI.

## Receive notes and controllers {#midi-input}

Tick your keyboard under **Inputs**. You can enable several inputs. Use the **Input filter** to select channels, note range, transposition, and CCs. Then follow [Record a performance](/docs/recording).

If the browser blocks access, allow MIDI devices in the site's browser permissions and press **Try again** in PUNCHER.

## MIDI clock {#clock}

Open **Settings → MIDI → Clock** to choose how PUNCHER synchronizes with hardware or another sequencer. Ableton Link, MIDI Time Code, and MIDI Machine Control are not used.

### Send clock and transport

**Send MIDI clock** sends 24 ticks per quarter note during playback. Turn on **Send Start / Stop / Continue** to control the other sequencer too. Play starts it, Pause stops it, and resuming sends Continue. Start and Continue line up with the first clock tick.

If the receiver supports Song Position Pointer, enable **Send song position on start and resume**. The selected starting step counts as zero. Position advances in sixteenth notes of elapsed playback, including repeats and jumps.

By default, sync uses the note outputs. Untick **Use note outputs for sync** to select dedicated sync outputs, including devices that receive no notes. The built-in synth does not receive MIDI sync.

### Follow another sequencer

Pick a **Sync input** to receive timing from one device. You can leave that port off for recording. **First active enabled input** listens to your enabled note inputs and follows the first to send clock or transport. To switch sources, change the sync settings.

- Enable **Take tempo from MIDI clock** alone to follow BPM while controlling playback yourself.
- Enable **Follow MIDI transport** alone to receive Start, Stop, and Continue while keeping the local tempo.
- Enable both to follow the tempo and transport together. PUNCHER accepts Song Position Pointer while stopped. Start returns to the beginning. Stop holds your place and Continue resumes from there. Start and Continue take effect on the next clock tick.

When you follow another device’s tempo, the BPM field shows **MIDI** and the incoming tempo. Check **Clock** for the source and its status. If the parts sound out of time, adjust **Sync offset** from −100 to +100 ms. Negative values play earlier, positive values later.

If the source disconnects or no clock arrives for 500 ms, playback pauses and the notes stop. Send Start or Continue from the other device to resume. Clock ticks alone won’t restart playback.

Sending clock is suspended while following tempo, and sending transport is suspended while following transport. This prevents a MIDI feedback loop. Local emergency Stop remains available.

