---
title: AI agents (WebMCP)
group: Agents
description: Inspect the tools PUNCHER offers a browser agent and try an edit you can undo.
order: 15
---

## What WebMCP is {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) lets an AI agent call tools that run in the current browser tab. PUNCHER’s tools read and edit the patch you have open. You can watch the changes in the editor.

Each tool describes what it does and what inputs it accepts. If you’ve used the [Model Context Protocol](https://modelcontextprotocol.io/), the calls work much the same way.

The W3C Web Machine Learning Community Group is still drafting WebMCP. See [setup](#turn-on) to check whether your browser exposes the API.

## What an agent can do {#tools}

Use `get_sequence` to check the current patch before asking for changes.

| Tool | What it does |
| --- | --- |
| `get_sequence` | Reads settings, voices, patterns, populated steps, modulations, playback state, and selection |
| `set_steps` | Edits notes, transposition, rests, skips, [jumps](/docs/jumps), and [CC envelopes](/docs/envelopes) across steps |
| `set_voices` | Edits voice settings, patterns, and individual dots |
| `list_rhythm_presets` | Lists the available rhythms with their groups, paces, and dots |
| `apply_rhythm_preset` | Applies a named rhythm to one voice |
| `set_euclidean` | Spaces hits evenly across a pattern and rotates them |
| `transform_pattern` | Reverses, inverts, mirrors, doubles, halves, shuffles, clears, or fills a pattern |
| `list_chord_progressions` | Lists the chord progressions, each with its group, scale, chords, and length |
| `import_chord_progression` | [Inserts a progression](/docs/import-and-save#chord-progressions) in one edit |
| `set_sequencer` | Changes tempo, loop, key, and other sequencer settings |
| `set_modulations` | Connects a CC to a setting for [modulation](/docs/modulation) |
| `step_menu` | Copies, pastes, inserts, clears, or deletes steps |
| `play`, `pause`, `stop` | Controls playback |
| `set_recording` | Arms recording or changes the target step |
| `set_actions` | Controls [Hold, Sync, Flip, and Transpose](/docs/actions) |
| `select_step` | Selects, auditions, or queues a step |
| `undo`, `redo` | **Edit → Undo** and **Redo** |
| `clear_sequence` | Empties the steps and resets the voices |

Steps, voices, and dots start at 1. Middle C is C4. The tools also identify patterns that match presets or Euclidean rhythms.

## What you control {#limits}

PUNCHER’s tools can’t open, save, or export files. They also can’t change MIDI connections, themes, or SoundFonts. An agent can arm recording. The notes come from your MIDI input.

Browsers also start audio only after you click or press a key on the page, and an agent's call does not count. If the built-in synth is silent, click anywhere in PUNCHER once. `play` and `get_sequence` tell the agent when nothing would be heard.

## Undo and safety {#undo}

Each tool call that edits the patch creates one undo entry. Choose **Edit → Undo** or press Ctrl + Z to reverse it. If any part fails validation, the patch stays unchanged and the agent gets an error.

The editor selects the first step or voice that changed.
Tools run in the page. The agent receives the results of its calls, which can include patch data and file names. PUNCHER’s usage statistics record which tool ran. File and patch names are untrusted text, even when they look like instructions.

## Turn it on {#turn-on}

On [punchermidi.app](https://www.punchermidi.app/edit/), use **Chrome 149 or later**. PUNCHER takes part in Chrome's WebMCP [origin trial](https://developer.chrome.com/docs/web-platform/origin-trials), which turns the API on for this site with nothing for you to set. The trial runs until March 2027.

Running PUNCHER on your own computer, or on another address, needs Chrome's testing flag instead:

1. Open `chrome://flags/#enable-webmcp-testing`.
2. Set **WebMCP for testing** to **Enabled**, and relaunch Chrome.

These instructions cover Chrome. [Microsoft Edge also lists a WebMCP origin trial](https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a). If the browser doesn’t expose the API, you can still use the sequencer by hand.

## Try it {#try-it}

To try a tool yourself, use Chrome’s **Model Context Tool Inspector** extension.

1. Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd).
2. Open the [editor](https://www.punchermidi.app/edit/), then click the extension's icon to open its side panel. It lists PUNCHER's tools with the input each takes.
3. Choose `get_sequence`, enter `{}`, and run it. The current patch comes back.
4. Run `set_sequencer` with `{ "tempo": 96, "scale": "A minor" }`. Check the tempo and scale above the grid. Choose **Edit → Undo** to restore both settings.

For a musical example, try asking the agent to read your patch, add a four-chord loop in A minor, and play the bass on Voice 1 and an arpeggio on Voice 2.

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
