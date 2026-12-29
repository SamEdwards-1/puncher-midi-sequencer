# Feature inventory (#431)

Every musical feature of the app and core, how the plug-in covers it, and
the test that proves parity. Built from `packages/core/src/entities`,
`packages/core/src/engine` and `app/src/services` at this branch's head.
When a feature is added or changed, update its row here in the same PR.

**How the plug-in covers it**
- **Native**: the Rust engine plays it on the host's process thread.
- **Editor**: the React editor does it in TypeScript, exactly as the
  browser does. Native receives the result as a patch edit or as events.
- **Not in plugin**: absent by design, with the reason given.

**Parity tests (three layers)**
- **Host path**: `plugin/tests/HostParityTest.cpp`. The plug-in's own MIDI
  output from EngineRunner + HostTransport, compared sample by sample with
  TypeScript (`native-host-parity-v1.json`, [budgets.md](budgets.md)
  "Parity"). The case names are quoted in the table.
- **Every value**: `packages/core/src/wasm/WasmEngine.test.ts`. TS == WASM
  for every direction, voice rule, pace and modulation target
  (`parityFixtures.ts`). The native build is the same Rust crate.
- **C ABI**: `packages/engine-wasm/native/tests/abi.rs`. The native library
  equals the TS fixture `native-events-v1.json`, including stop and restore.

## Sequencing (native)

| Feature | Values | Covered by | Parity proof |
| --- | --- | --- | --- |
| Pattern dots: on/off, length 1–16 | 16 dots a voice | Native | Host path: every case; "inventory every condition and probability" (length 16) |
| Joins: hold and tie (a dot joined to the next) | none, hold, tie | Native | Host path: "ties, duplicate times and CCs", "maximum"; `engine/tie.test.ts` |
| Ratchets | 1–4 | Native | Host path: "ties, …", "maximum" (all ratchet 4), "modulation dot.ratchet" |
| Accent and velocity offset; accent amount | +, −, none; amount 1–64 | Native (amount is the Accent parameter) | Host path: "ties, …" (accents, offsets), "host automation over the dense patch" (accent 20 → 44) |
| Voice velocity | 1–127 | Native | Host path: "inventory four-note chords, …" (1, 64, 100, 127) |
| Paces, sequencer and per voice | 24 (bars, notes, dotted, triplets) | Native | Every value: WasmEngine.test. Host path: "pace 32ndT", "pace 8thD", "pace 1bar", "modulation voice.pace" |
| Direction | fwd, bwd, fwdbwd, bwdfwd, random, random+ | Native | Every value: WasmEngine.test. Host path: "direction fwdbwd", "direction random", "inventory random+ direction from a restored seed" |
| Step jumps: destination, normal, probability, rule | always, times n (1–7), every n (2–8) | Native | Host path: "ties, …" (times 2), "inventory jump rules always, every and times" |
| Loop range | recorded, all, custom end | Native | Host path: "demo" (recorded), "ties, …" (all), "inventory custom loop with rest and skip steps" |
| Step states | normal, rest, skip | Native | Host path: "ties, …", "inventory custom loop …" |
| Step notes, notes per step | up to 4; maxNotesPerStep 1–4 | Native | Host path: "inventory four-note chords, …", "modulation sequencer.maxNotesPerStep" |
| Grid size | 1–64 steps | Native | Host path: "ties, …" (7), "inventory jump rules …" (12), "maximum" (64) |
| Queued step | any step | Native (`QueueStep`, epoch-checked) | `EngineRunnerTest` "a step queued in an old epoch is dropped"; HostSmokeTest bridge checks |
| Probability and seed | 10, 25, 33, 50, 67, 75, 90, 100; mulberry32 seed | Native (fresh instance seed 1; a restore carries its seed) | Host path: "inventory every condition and probability" (every level); "inventory random+ direction from a restored seed" (seed 0x9E3779B9 through `SubmitRestore`); `EngineRunnerTest` seeded restarts |
| Pattern conditions | always, 2:2–8:8, 1x–7x, last, notLast (17) | Native | Host path: "inventory every condition and probability" (all 17, five dots at 32nd triplets so every cycle up to 8:8 and 7x comes round in the run), "modulation dot.condition" |
| Voice rules | 18 (nth … norepeat) | Native | Every value: WasmEngine.test. Host path: "voice rule random", "voice rule shuffle", "voice rule walk", "demo" |
| Scales and fit | named and custom scales, any tonic; fit up, down, exclude, ignore | Native | Host path: "ties, …" (custom, down), "inventory scale major fit up, per-voice transpose and fit" (all four per-voice fits), "inventory scale exclude with sequencer transpose" |
| Transpose: per voice, sequencer, Transpose action | ±24; per-voice fit | Native | Host path: the two scale cases, "modulation action.transpose", automation cases (Transpose on/off) |
| Gate | 0.1–1 | Native | Host path: "inventory four-note chords, …" (0.1, 0.5, 0.75, 1), "modulation voice.gate" |
| Sync voices; Sync action on the selected voice | on/off | Native | Host path: "inventory four-note chords, …" (syncVoices), "modulation action.sync", automation cases (Sync on/off) |
| Channels per voice | 1–16 | Native | Host path: "inventory four-note chords, …" (1, 2, 10, 16), "maximum" |

## Modulation and envelopes (native)

| Feature | Values | Covered by | Parity proof |
| --- | --- | --- | --- |
| Step envelopes: CC, channel, points | per step, several; 0–127 | Native | Host path: "ties, …" (4 a step, duplicate times), "maximum" (4 ramped a step) |
| Envelope shape | steps, ramps | Native | Host path: "ties, …" (both) |
| Modulation (a CC drives a setting) | voice: enabled, pace, gate, rule, transposeAmt, transposeFit, patternLength, channel, program, preset, euclidHits/Length/Rotate; sequencer: pace, maxNotesPerStep, syncVoices; dot: articulation, ratchet, probability, condition | Native | Every value: WasmEngine.test. Host path: 8 "modulation …" cases. C ABI: "modulation voice.preset to a custom preset" |
| Rhythm presets, Euclid and custom presets as modulation targets | 28 built-in presets, 16 custom slots | Native (the tables are generated from TS, `document/tables.rs`) | Host path: "modulation voice.euclidHits". C ABI: custom preset case. `nativeDocuments.test.ts` (tables) |
| Action envelopes (Hold, Flip, Transpose, Sync from a CC) | 4 actions | Native | Host path: "modulation action.hold / flip / transpose / sync" |
| Modulation CCs sent or not | sendModulationCCs | Native (the editor's setting) | Host path: two of the five matrix configurations send them, three filter them |
| Mod outputs | seqX, seqY, phase, actionOr, voice1–4Random; min, max, smoothing | Native | Host path: "inventory mod outputs from every source", "maximum". Known gap in both engines: `actionOr` is declared but nothing emits it, so it matches by both emitting nothing |

## Performance (native, host-automatable)

| Feature | Covered by | Parity proof |
| --- | --- | --- |
| Hold, Sync, Flip, Transpose actions | Native, host parameters 0–3 (#430) | Host path: "host automation over the demo patch" and "… dense patch" (each toggled at its own sample) |
| Accent amount | Native, parameter 9 (1–64) | Host path: automation cases |
| Mute 1–4, Solo | Native, parameters 4–8. Filters output (approved deviation from the browser, which disables the voice) | Not compared to TS by design: `EngineRunnerTest` mute tests, HostSmokeTest parameter checks |
| Panic | Native: note-offs, then All Notes Off per used channel | `EngineRunnerTest` "a panic releases everything …" |
| Step preview / audition | Editor computes the step's events; native plays them while stopped (#428) | `EngineRunnerTest` audition tests; HostSmokeTest host MIDI checks |
| Note ownership on the shared output (AllOutDedupe) | Native (`EngineRunner::Emit`) | Host path: applied to every TS case; `EngineRunnerTest` ownership tests |

## Editor-only

| Feature | Covered by | Proof |
| --- | --- | --- |
| Recording host notes into steps (scale fit, notes per step, Flip direction) | Editor: `MIDIRecorder` fed by native's stamped `input` messages (#428). Native holds them for an armed recorder with the editor closed | `MIDIRecorder.test.ts`, `app/src/plugin/pluginStore.test.ts`; HostSmokeTest input stamping; host matrix R3, R8 |
| Recording CCs into envelopes | **Not in this build.** `VST3_NUM_CC_CHANS=0`, so a DAW sends the plug-in no CC, pitch bend or aftertouch: CC input is not supported (user decision pending) | Host matrix states it; it has no row to test |
| MIDI file export (type 1, PPQ 480; per voice or combined) and step drag-out | Editor (TS `midiExport.ts` in its worker), same code as the browser | `file/midiExport.test.ts`, `MidiExporter.test.ts`; File menu present (`pluginEditor.test.tsx`) |
| MIDI file import | Editor, same code as the browser | `file/midiImport.test.ts` |
| Chord progression import | Editor, same code as the browser: the import reaches native as a patch edit; the dialog's audition sends native the candidate patch's step events (#484) | `entities/chordProgressions.test.ts`, `commands/chordCommands.test.ts`; `pluginEditor.test.tsx`, `pluginStore.test.ts` (audition) |
| Pattern transforms (reverse, invert, mirror, double, halve, random, clear, fill) | Editor: their results reach native as patch edits | `commands/patternTransforms.test.ts`; the edited patch is covered above |
| Euclid generator, rhythm preset picker, saving custom presets | Editor: patch edits | `entities/euclid.test.ts`, `entities/rhythmPresets.test.ts`, `entities/modulation.test.ts` (custom presets) |
| Undo/redo, file open/save of `.midiseq`, themes, localization | Editor; the project lives in the host's state chunk (#429) | `StateChunkTest`, HostSmokeTest saved-state checks; host matrix checks 11 to 15. The theme is shared by every instance today; one per instance is #569 |

## Not in the plug-in

| Feature | Why |
| --- | --- |
| Voice instruments, built-in SoundFont synth, instrument picker, synth mute | MIDI-only product. The plug-in drives an instrument the user picks on another track. Checked by `scripts/vst3/absence.mjs` (bundle, DLL, editor code), `pluginEditor.test.tsx` (every menu and Settings tab), `pluginBundleCheck.ts` (editor build) |
| Audio render / audio export (WAV, MP3) | Same. Checked by the same three. Live's own Export Audio/Video and Freeze of a Puncher track aren't claimed or tested either |
| Program changes | The browser sends them only to its synth. Native filters them (`EngineRunner.h`); HostParityTest fails on any 0xC0 |
| MIDI clock out, transport out, external sync, clock follower | The host owns the transport (`HostTransport.h`). The setters are no-ops |
| Per-voice output ports | VST3 gives one event output. Voices are told apart by channel (L5) |
| Browser autosave, analytics | The host saves the project. Analytics resolve to a no-op module |

## Counts

Rows above, the "Counts" section excluded:

- **Native: 34.** All have parity evidence: 30 compare against TypeScript.
  The queued step, mute/solo, panic and audition are proven against the runner's
  documented rules instead.
- **Editor-only: 6.** CC recording is counted under missing.
- **Missing from the plug-in: 7.** The 6 by design, plus CC input
  (pending a user decision).
- **Known gap in both engines:** the `actionOr` mod source. It matches only
  because neither engine emits it.
