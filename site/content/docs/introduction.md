---
title: Introduction
group: Start here
description: How steps and voices work, what you need for sound, and when you need Web MIDI.
order: 1
---

## What PUNCHER is {#what-it-is}

PUNCHER is a MIDI step sequencer you can play in your browser. Try the built-in synth first. You can enter notes with a mouse or touchscreen and listen without connecting a keyboard.

A sequence has up to 64 **steps**. Each step holds up to four notes. The four **voices** share those notes, but each has its own rhythm and instrument. For example, one voice can play the lowest note of a chord on every beat while another cycles through the notes twice as fast.

To repeat a phrase, add a [jump](/docs/jumps) from its last step back to its first. To change how a step sounds as it plays, draw a [velocity or controller envelope](/docs/envelopes).

## Instruments and MIDI {#sound}

The **built-in synth** plays General MIDI instruments from a SoundFont. You can also [send MIDI](/docs/midi) to a hardware synth or a track in your DAW, or record notes from a MIDI keyboard.

## Browser support {#browser-support}

To use a MIDI device, choose a browser with **Web MIDI** support.

| Browser | Version |
| --- | --- |
| Microsoft Edge | 79 or later |
| Google Chrome | 43 or later |
| Opera | 30 or later |
| Mozilla Firefox | 108 or later |

Allow MIDI access when the browser asks. Firefox may also ask you to install a site permission add-on.

For MIDI devices in Safari, see [the Safari extension instructions](/docs/midi#safari).

If you see a Web MIDI warning, you can still use the built-in synth.
