---
title: AI agents (WebMCP)
group: Agents
description: Let an AI agent in your browser read and edit the sequence while you watch, through WebMCP.
order: 15
---

## What WebMCP is {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) is a proposed web standard that lets a page offer **tools** to an AI agent running in the browser. Each tool has a name, a description, and a description of the input it takes. An agent finds the page's tools and calls them, much as it would call tools over the [Model Context Protocol](https://modelcontextprotocol.io/), except that the tools run inside the page itself.

That means an agent works on what you see: your open patch, in your own session, with no account, server, or upload involved. Everything it changes appears in PUNCHER as it lands.

WebMCP is a draft from the W3C Web Machine Learning Community Group. The API is still changing, and no browser turns it on for every site yet.

## What an agent can do {#tools}

PUNCHER offers nineteen tools. With them an agent can read the whole sequence and change almost anything you can change by hand.

| Tool | Does |
| --- | --- |
| `get_sequence` | Reads everything: settings, voices and patterns, every step that holds anything, modulations, the transport, and the selection |
| `set_steps` | Notes, transposition, rests and skips, [jumps](/docs/jumps), and [CC envelopes](/docs/envelopes), on any number of steps |
| `set_voices` | A voice's settings, its pattern, and its dots' options |
| `list_rhythm_presets` | Lists the named rhythms of the voice's **Presets** panel, each with its group, pace, and dots |
| `apply_rhythm_preset` | Puts a named rhythm on a voice, as choosing it in the **Presets** panel does |
| `set_euclidean` | Spreads a number of hits as evenly as they go over a pattern, then turns it, as the panel's **Hits**, **Length**, and **Rotate** do |
| `transform_pattern` | What the panel's **Edit** bar does: reverse, invert, mirror, double, halve, random, clear, or fill |
| `list_chord_progressions` | Lists the chord progressions, each with its group, scale, chords, and length |
| `import_chord_progression` | What **Sequence toolbar → Insert chord progression…** does: writes a progression into the steps, as one undo |
| `set_sequencer` | Tempo, size, pace, direction, loop, scale, and the rest of the sequencer's settings |
| `set_modulations` | Binds a setting to a CC, as its gear does, so step envelopes [modulate](/docs/modulation) it |
| `step_menu` | What right-clicking a step offers: copy, paste, insert before or after, clear, delete |
| `play`, `pause`, `stop` | The transport |
| `set_recording` | The **Record** button, and the step recording goes into |
| `set_actions` | [Hold, Sync, Flip, and Transpose](/docs/actions) |
| `select_step` | What clicking a step does: shows it, sounds it, or plays it next |
| `undo`, `redo` | **Edit → Undo** and **Redo** |
| `clear_sequence` | Empties the steps and resets the voices |

Steps, voices, and dots are numbered from 1, as PUNCHER shows them. Notes are named, with C4 as middle C. When a voice's dots are a preset or a Euclidean rhythm, the tools say which beside them, as the **Presets** panel does.

## What stays yours {#limits}

An agent cannot save, open, or export files, since those need your click in a file dialog. It cannot change **Settings**: MIDI outputs and inputs, themes, and SoundFonts. It can start a recording, but only you can play into it.

Browsers also start audio only after you click or press a key on the page, and an agent's call does not count. If the built-in synth is silent, click anywhere in PUNCHER once. `play` and `get_sequence` tell the agent when nothing would be heard.

## Undo and safety {#undo}

- **Every request is one undo step.** However much a single call changes, **Edit → Undo** (Ctrl + Z) takes it back in one go. A call that changes nothing leaves no entry.
- **All or nothing.** If any part of a request cannot be done, nothing changes, and the agent is told what to fix.
- **You see it land.** The first step or voice an agent edits is selected, so the change is in view.
- **The patch stays in your browser.** The tools act on the patch open in the page. The agent sees only what its calls return, mostly through `get_sequence`, and PUNCHER's usage statistics record only which tool was called. Patch and file names can come from any file you opened, so the agent is told to treat them as untrusted content.

## Turn it on {#turn-on}

On [punchermidi.app](https://www.punchermidi.app/edit/), use **Chrome 149 or later**. PUNCHER takes part in Chrome's WebMCP [origin trial](https://developer.chrome.com/docs/web-platform/origin-trials), which turns the API on for this site with nothing for you to set. The trial runs until March 2027.

Running PUNCHER on your own computer, or on another address, needs Chrome's testing flag instead:

1. Open `chrome://flags/#enable-webmcp-testing`.
2. Set **WebMCP for testing** to **Enabled**, and relaunch Chrome.

Browser availability is changing: [Microsoft Edge also lists a WebMCP origin trial](https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a). These setup instructions target Chrome. PUNCHER exposes tools only when the page has the WebMCP API enabled; a browser name alone does not guarantee access. Without the API, the sequencer still works normally.

## Try it {#try-it}

The quickest way to see the tools is Chrome's **Model Context Tool Inspector** extension:

1. Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd).
2. Open the [editor](https://www.punchermidi.app/edit/), then click the extension's icon to open its side panel. It lists PUNCHER's tools with the input each takes.
3. Choose `get_sequence`, enter `{}`, and run it. The current patch comes back.
4. Choose `set_sequencer` and run `{ "tempo": 96, "scale": "A minor" }`. The sequencer's settings over the grid follow at once, and **Edit → Undo** puts it back.

Then ask an agent for something musical, such as *"Make a four-chord loop in A minor with a bass on voice 1 and an arpeggio on voice 2, then play it."* A good agent reads the sequence first, then makes a few calls and plays the result.

## If no tools appear {#troubleshooting}

- Check that you are in Google Chrome 149 or later, not another browser.
- Reload the editor with **Ctrl + Shift + R**.
- In DevTools, open **Application → Frames → top**. Under **Origin Trials**, Chrome shows whether it accepted PUNCHER's token for WebMCP, and why not if it did not.
- Off punchermidi.app, including on your own computer, turn on the flag described in [Turn it on](/docs/webmcp#turn-on).

## Learn more {#learn-more}

- [WebMCP specification](https://webmachinelearning.github.io/webmcp/), the W3C Web Machine Learning Community Group's draft
- [WebMCP on GitHub](https://github.com/webmachinelearning/webmcp), with the explainer, issues, and proposals
- [WebMCP early preview](https://developer.chrome.com/blog/webmcp-epp), Chrome's announcement and sign-up for its documentation and demos
- [Origin trials](https://developer.chrome.com/docs/web-platform/origin-trials), how Chrome tries out new features on real sites
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector), the extension's source and instructions
- [Model Context Protocol](https://modelcontextprotocol.io/), the protocol WebMCP is modeled on
