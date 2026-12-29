# plugin/ — Puncher VST3 (Windows x64, MIDI only)

The native plug-in, "Puncher (dev)": an iPlug2 VST3 with one stereo audio
output (Live will not open a plug-in without it), silent but for step
auditions (#466, "Audition sound"), and one MIDI event bus each way (the
#422 host shell), with the React editor embedded and the versioned native
bridge to it (#426). The Rust engine sequences from the host's transport on
the process thread (#427), and saved state restores with no editor ever
opened (#429); the #422 test generator is now a dev switch for the
qualification pass. No synthesis code natively: an audition's sound is
rendered by the editor and only played here.

The plan and working agreement is [PLAN.md](PLAN.md); the issues under #421
are the spec. Repository rules are in the root `AGENTS.md`.

## Commands

From the repo root, Windows, no admin:

| Command | Does |
| --- | --- |
| `pnpm vst3:fetch` | Fetch iPlug2, the VST 3 SDK, WIL and WebView2 at the pins into `plugin/.deps/` (gitignored). No-op when current. `PUNCHER_VST3_DEPS=<dir>` uses a shared cache instead |
| `pnpm vst3:build` | Check the toolchain against the pins, fetch, build the editor (`pnpm --dir app build:plugin`) and the Rust engine library, configure, build Release, run the C++ tests (CTest). `--skip-editor` reuses `app/dist-plugin`, and fails when an editor source is newer |
| `pnpm vst3:validate` | Build the SDK `validator` and `HostSmokeTest`, run both on the bundle (20 real editor open/close cycles; `--editor-cycles N`), save `qualification/validator/default.txt` |
| `scripts\vst3\install-dev.ps1` | **User only.** Copy a build to a folder the DAW scans; see [qualification/](qualification/) |
| `pnpm vst3:build --release`, `pnpm vst3:package` | Release config, its gates, and the user/symbols zips: [RELEASE.md](RELEASE.md) (#432) |

Output: `plugin/build/default/out/PuncherDev.vst3`. Build output stays in the
worktree so parallel lanes never overwrite each other's binaries. Nothing is
ever installed by the build (`IPLUG_DEPLOY_PLUGINS` is forced OFF; iPlug2's
default would copy into `C:\Program Files\Common Files\VST3`).

## Pins

`scripts/vst3/pins.json` is the single source. Git sources are pinned by
commit, the WebView2 package by sha256; `build.mjs` fails when the installed
toolchain differs (`--allow-toolchain-drift` reports instead).

| Input | Pin |
| --- | --- |
| iPlug2 | `39ea73aafe6f62fa0b52b9c633d2a480f5abb353` (master, 2026-10-18) |
| VST 3 SDK | `3cdf9ca5d1f5b1b21e0a86832aa4abe55607bd96` (v3.8.1_build_84); submodules base `fcf9da0b`, cmake `054c9143`, pluginterfaces `4f547e8e`, public.sdk `586dc5e6` |
| WIL | `f0c6a81c0c9a4b23b6801f40554b8bec425a83b4` (v1.0.240803.1, the tag iPlug2's WebView.cmake names) |
| WebView2 SDK | 1.0.2903.40, sha256 `ef128016…5542ad74` (the version iPlug2 names) |
| MSVC / Windows SDK | 14.38 (14.38.33130) / 10.0.22621.0, Visual Studio 2022 generator, x64 |
| CMake | 3.27.2-msvc1 (bundled with Visual Studio 2022) |
| Rust | 1.90.0, `x86_64-pc-windows-msvc` (matches `packages/engine-wasm/rust-toolchain.toml`; nothing Rust is linked yet, #423) |

The one change made to a fetched tree is in `scripts/vst3/fetch.mjs`
(`SOURCE_EDITS`): a hook in iPlug2's `WebViewCachePath()` so the plug-in
picks its own WebView2 user data folder (L10). It fails loudly if a pin bump
moves the code.

## Identity

Frozen for dev builds; a Live set finds a plug-in by class ID, so changing
one orphans every saved set that used it.

| What | Value |
| --- | --- |
| Display name / vendor | `Puncher (dev)` / `Puncher` |
| Bundle | `PuncherDev.vst3`, version 0.0.1 |
| Dev processor class ID | `CB49EE76-3F1E2C60-4297651F-3D6ECC70` |
| Controller class ID | `680A95C2-B114D2F2-CA2AD691-9C3A86FD` (unused while iPlug2 builds a single-component VST3) |
| Reserved for release | `9F375516-8E7CD1D4-2F394866-90ADAF1D` — not used by any build yet |
| iPlug2 four-char codes | `PnDv` (plug-in), `Pnch` (manufacturer); not used for the VST3 IDs |

Frozen-for-release candidates: the reserved release class ID above, and the
parameter IDs below ("Host parameters"). Saved state keys host parameters by ID (the chunk's
`PARM` section), so a parameter ID, once released, is never renumbered or
reused; the chunk names no class ID, so a version bump of the plug-in alone
never orphans a saved project (`StateChunkTest`'s frozen chunk).

Dev builds have their own class ID (the "Dev build identity" open decision,
taken this way pending the user's say): a set saved with the dev build never
silently binds a release, and both can be installed at once.

## Bus layout and category (L1, L2)

- **One stereo output** (`"0-2"` I/O, every build). Live 11.3.43
  refused the earlier zero-bus build (Log.txt: "VST3: No valid output bus could be found for input bus 0", then "VST3: Failed: Puncher (dev)"), so
  the user decided on one stereo output that is always silent (PLAN.md,
  Decided), and later on step auditions being heard on it (#466).
  `ProcessBlock` writes zeros to every output channel every block, then adds
  an audition's sound; `HostSmokeTest` fails on any non-zero sample from
  sequencing, playing, stopped, offline or with no `ProcessContext`. The shell is an instrument (`PLUG_TYPE 1`):
  iPlug2's MIDI-effect type (`PLUG_TYPE 2`) adds a 0-channel "Dummy Output"
  bus at the pinned commit (`IPlug/VST3/IPlugVST3_ProcessorBase.h`).
- **Event buses: 16 channels each way** (`VST3_NUM_MIDI_*_CHANS=16`; iPlug2's
  default is 1). `VST3_NUM_CC_CHANS=16` (`CMakeLists.txt`, #570): every
  CC on every channel maps through `IMidiMapping`, the only way a DAW hands
  a VST3 a track's CCs. See "Host parameters" for the 2,080 hidden
  parameters that adds.
- **Five event outputs**: "MIDI Output" (every voice, as always) and
  "Voice 1" to "Voice 4", added in `PuncherDev::initialize`. See
  [Voice buses](#voice-buses).
- **Subcategory `Instrument`** (iPlug2 would emit `Instrument|Synth` for
  `PLUG_TYPE 1`). Live has no VST MIDI-effect slot; an instrument loads on a
  MIDI track and gets clip MIDI, and the shell synthesises nothing, so not
  `Synth`. Confirmed or refuted by the user's Live pass (L2).
- **MIDI output encoding** (pinned iPlug2, `ProcessMidiOut`): notes as
  `kNoteOnEvent`/`kNoteOffEvent`; CC, pitch bend and channel aftertouch as
  `kLegacyMIDICCOutEvent` (controlNumber = CC, `kPitchBend` 129,
  `kAfterTouch` 128). This is the encoding L4 measures in Live.

## Host transport (#427)

The host's process callback is the only clock: there is no browser
scheduler, look-ahead or wall clock, and the webview is never in the timing
path. `HostTransport.{h,cpp}` turns each block's `ProcessContext` into beat
segments; `EngineRunner.{h,cpp}` runs the engine on them and writes MIDI at
sample offsets in the current block. The contracts (threads, bounds, the
lock-free handoff) are at the top of both headers. The engine's beat is the
host's PPQ position, and every block is placed from the host's own position,
so nothing drifts across block sizes, sample rates or long sessions.

| Situation | What the plug-in does |
| --- | --- |
| Host starts playing | Starts the engine at the host's position from the seed (deterministic: the same start gives the same notes) |
| Host stops | Note-off for every sounding note at sample 0 of the first stopped block; nothing is sequenced while stopped (audition still plays, "Host MIDI") |
| No `ProcessContext` | Treated as stopped |
| Seek while playing (position jumps > 16 samples from where the last block ended) | Note-offs at sample 0, then a seeded start at the new position |
| Loop brace, host reports the cycle (`kCycleValid` + `kCycleActive`) | The block is split at the cycle end's sample: note-offs there, then a seeded start at the cycle start. Every pass plays the same |
| Loop brace, cycle not reported (L7: Live may not) | Seen at the next block as a jump: note-offs at its sample 0, seeded start where the host is. Up to one block late |
| Tempo change, including tempo automation | Not a discontinuity: the engine is beat-based, the new tempo only changes the beat-to-sample mapping. One tempo per block (all the host gives), so a ramp is followed block by block |
| Time signature (`kTimeSigValid`), including changes | The host's signature replaces the patch's for paces counted in bars (#457); beats stay quarter notes. Followed block by block, like tempo. The bar line comes from `barPositionMusic` when the host sets `kBarPositionValid`; Live 11 doesn't, so bars count from beat 0 and a change seen while playing moves them to the old signature's bar line at or before the block. A bar-paced step that landed on that line before the host reported the change is re-timed to the new bar (`HostMeterFollower`, `midiseq_engine_set_host_meter`). A signature the engine can't hold (numerator over 99, denominator not a power of two to 32), or none at all, leaves the patch's own signatures in charge |
| No tempo / no PPQ | Last valid tempo (else 120 BPM) / position continued from the last block, else `projectTimeSamples` × tempo. Counted in the host report |
| Pre-roll, count-in (negative PPQ) | Nothing before beat 0; a block crossing 0 starts the engine at beat 0's sample |
| Bypass | Note-offs at sample 0 of the first bypassed block; the block after the bypass is a fresh start |
| Editor's Play while the host is stopped (#473) | Own play: native runs the engine on a clock of its own from beat 0 (the selected step first), at the host's tempo (else the patch's) and signature, sample-placed as when following the host (`EngineRunner::OwnTime` feeds `HostTransport` a synthesized playing context). Stop sends the note-offs at sample 0. The host starting takes over: own play's notes off at sample 0, then a fresh start at the host's position. The host stopping doesn't restart it. It plays on with the editor closed; a panic, reset, bypass or arming record ends it; it isn't saved |
| Deactivation, sample-rate change | VST3 gives no process call to send note-offs from, so held notes get theirs at sample 0 of the first block after reactivation |
| Offline (Export, Freeze; `kOffline`) | The same code and the same notes; no unit budget (the host waits), never waits for the UI |
| Editor play/stop/pause | Refused (`unsupported`): the plug-in can't start the DAW. Queued steps work, applied at the next block if the transport epoch is unchanged |
| Editor panic | Every note off at the next block; silent until the host starts, seeks or loops again (as the browser's panic stops) |

The editor's clock and playhead (#458): the clock reads `bars.beats.sixteenths`,
one-based and unpadded (`25.3.1`), as Live and REAPER write the arrangement
position, from the host's PPQ in the transport snapshot. Bars are counted from
the PPQ in 4/4 (time signatures are #457): Live 11's captured host reports
never show `kBarPositionValid`, so `barPositionMusic` can't be relied on (its host reports
read `bar: 0.000` throughout), and nothing here depends on it. Each snapshot
carries the PPQ, the `age` in ms since the block that read it, the tempo, the
host's loop when it reports one (`cycle`; none seen from Live 11 in its captured host reports) and `stepBeat`,
where the engine's step began. The editor draws the position between snapshots
from those (`app/src/plugin/hostPosition.ts`): it moves at the host's tempo,
snaps on a new transport epoch (start, seek, loop wrap) and wraps at a reported
loop end. Before #458 the clock showed the last snapshot's beat, unextrapolated, as 
`MMM:BB` (whole beats, counted from 0): a snapshot's delay (the 33 ms throttle,
a busy page) read as a whole beat of disagreement whenever it straddled a beat
line, and the format could not show anything finer. That is the cause found by
reading the path; the gap was not reproduced outside Live, so the Live 11 and
REAPER pass confirms it.
The step arc (the playhead round the step number) follows the same
position.

Determinism: every start comes from the creation seed. The process thread
resets the one engine in place before each start (`midiseq_engine_reset`,
process-safe and allocation-free since ABI 2, #442), so real time and
offline restart the same way however many restarts come between two idle
ticks, and a looped Export plays every pass from the seed. A restored
project restarts from its saved seed too (#429). A reset the engine refuses
(a note still held, a bug) is counted (`restartsUnseeded`).

Overload: at most 512 messages per block (iPlug2's VST3 MIDI queue), 4,096
engine work units per real-time block. Beyond that events wait for the next
block (counted late), never dropped; 64 slots are always kept for note-offs.

Mute and solo filter note-ons; the engine still runs the muted voice, so a
mute never changes the other voices' random choices (the browser disables
the voice instead, a documented deviation in `EngineRunner.h`).

Events go out sorted by offset; a note-off for a note never sent (a muted
voice, or a note dropped at a discontinuity) is not sent; anything the engine
lost track of is force-released at a discontinuity (counted; zero in every
test).

## Host MIDI (#428)

One event input bus and one event output bus; the four voices keep their
MIDI channels. Instruments are the DAW's: no program or bank change is ever
sent (the engine's program events are filtered; the browser sends them only
to its built-in synth).

**Output** (`EngineRunner::Emit`). The host's one output is the browser's
"All" port, so note ownership is `AllOutDedupe`'s: per (channel, key) the
voices holding it. Two voices starting a key on the same sample send one
note-on; a held key started again sends note-off then note-on; the note-off
goes out when the last holder lets go. Every note-on gets its note-off on
the same channel and key. On one sample, note-offs go out before note-ons
on every channel (#455): a DAW recording the plug-in from another track
may merge channels (Live does), and a note-off of one channel's key after
another channel's note-on of that key would record the new note
zero-length. A note-off never passes its own key's note-on on its own
channel, nor a CC on its channel that holds notes or resets the channel
(64, 66, 69, 120-127). CCs go out as `LegacyMIDICCOutEvent` (the pinned
iPlug2's `ProcessMidiOut`: value2 0); note velocity as a float /127. The
host report lists `ccNumbersSent` for the L4 rows. Panic: note-offs, then
All Notes Off (CC 123) on each channel used since the last panic.

**Input** (`PuncherDev::ProcessMidiMsg` → `EngineRunner::QueueInput`). What
reaches the plug-in from its own track (clips, keyboard):

| Message | Path in the pinned iPlug2 | Plug-in |
| --- | --- | --- |
| Note on/off | event bus (`ProcessMidiIn`); velocity float × 127, truncated | stamped, to the editor |
| CC 0–127 | `IMidiMapping` → parameter → CC, all 16 channels (#570, `VST3_NUM_CC_CHANS` 16; HostSmokeTest checks the mapping). iPlug2 hands over each CC queue's **last point per block**, value × 127 truncated | stamped, to the editor; a CC bound to a host parameter also moves it (below, "CC bindings") |
| Pitch bend, channel aftertouch | `IMidiMapping`, as for CCs | counted (`inputIgnored`) |
| Poly aftertouch | event bus | counted |
| Program change | mapped to "CC 130" by the wrapper | counted |
| SysEx, MIDI clock, MPE, other ports | not handled | deferred (out of scope) |

Each forwarded message is stamped on the process thread at its sample: the
engine's step then (or none while not sequencing), the beats into that step,
the host beat and the epoch. `OnIdle` sends them as `input` messages; the
editor hands them to its `MIDIInput` (its filter applies) and `MIDIRecorder`,
which records against the stamp (`BridgePlayer.stepProgress`), so a take is
timed by the host transport and lands as normal patch edits (one undo
entry, native revisions). No thru: input is never echoed to the output, so
routing track B back to A can't loop.

**Record armed** (#472, `EngineRunner::SetArmed`). While the editor's Record
is armed, the sequence sits out the host's transport: Play starts nothing
(no MIDI out, no playhead), notes sounding when it arms are let go at once,
and input is stamped with no step, so every note records into the record
target whether the host plays or not. Auditions still sound. Voice outputs
of an armed main go quiet too. Disarming while the host plays joins at the
host's position, as after a seek; a voice output joins with it when its
main rejoined in the same block, else at the next start, seek or loop.
The host report splits `inputNotes` into `inputNotesStopped` and
`inputNotesPlaying`. Stopped input reaches the editor (HostSmokeTest); if
a pass records nothing while Live is stopped and `inputNotesStopped` stays
0, nothing arrived: a source that only plays with the transport (another
sequencer plug-in, a clip) sends no MIDI while Live is stopped.

**Recording with the editor closed.** The recorder lives in the editor, so
the editor sends its arm state and record target (`recording`) and native
keeps it (`EditorBridge::Recording`). While armed with no editor open, the
stamped input stays in `EngineRunner`'s input ring (2048 messages; past that
it is dropped and counted as `inputOverflow`, never blocking the process
thread). The next editor re-arms from `ready.recording`, then receives the
held input and records it against its stamps. Not armed, input with no
editor is dropped (`inputUndelivered`). Limits: the take reaches the patch,
and so the saved state, only once an editor records it, so a project saved
(or closed) before the editor reopens loses it; a reopened take starts
fresh on the record target. A native recorder writing the patch itself is
the follow-up that lifts both (qualification row R8).

**Audition** (`previewStep`). The editor sends the step's events (the core's
`stepEvents`, as the browser player's fallback) and its length; native plays
them through the output only while not sequencing, at the host tempo, with
the same ownership, and releases every audition note at the step's end (at
most 64 beats), at `stopPreview`, panic, reset, bypass and when the
transport starts. It needs the host to call `process` while stopped (L6);
where it doesn't, audition is silent. Queued steps apply only while playing,
as in the browser. The events go out whether or not the audition sound
(below) is ready (#499), so an instrument on another track hears the step.

**Audition sound** (#466, `AuditionSound.h`). The editor renders a step's
audition with the browser app's synth (`app/src/audio/audition.worker.ts`:
spessasynth_core and MuseScore_General, which ships in the bundle at
`Contents/Resources/web/soundfonts/` and loads when the editor opens) at
the host's sample rate, from the step's MIDI as the MIDI audition plays it
plus a 1 s tail, each voice on its own instrument. Chunks of 2048, 4096,
8192, then 16384 frames go through the WebView2 shared buffer native posts
the page (4 slots of 16384 stereo float32 frames, 512 KiB; `auditionAudio`
names the slot and native copies it before the ack), into a clip reserved
on the control side; the process thread plays it from the start of the
next block, sample for sample, and allocates nothing. The longest clip is
20 s. Another audition, stopPreview, panic, the host starting, a reset, the
editor closing and a bypassed block fade it over 3 ms. Live's device off
calls no `process` at all, so nothing can fade there; when processing comes
back after more than 250 ms, what was left of the audition fades out rather
than resuming. While the
SoundFont loads (or if it fails, or the WebView2 runtime has no shared
buffers), an audition is MIDI only. Click to sound: the first
chunk leaves the editor 15–22 ms after the click (38 ms on the first
audition after the editor opens; each voice's instrument is decoded ahead
of it), then at most one host block (5–11 ms at 256–512 samples, 48 kHz).
Sound is heard only where the host calls `process` while stopped (L6).

Routing recipes and per-host limits are the qualification rows (section 16
of `qualification/live11/` and `reaper/`); nothing here is a host claim.

## Host parameters (#430)

A deliberately small set, so Live's *Configure* list and automation lanes
stay usable: the controls a performer plays live. **Frozen for release
(candidates):** the ID is the VST3 ParamID and the PARM key in saved state;
once released an ID is never renumbered, reused or repurposed, and new
parameters only append. The table lives in `HostParams.h`; its frozen copy
is `tests/fixtures/parameters-v1.txt` (StateChunkTest fails on any change
but an append), and HostSmokeTest restates it against the bundle.

| ID | Name | Range (plain) | Units | Default | Mirrors |
| --- | --- | --- | --- | --- | --- |
| 0 | Hold | Off / On | | Off | the Hold action |
| 1 | Sync | Off / On | | Off | the Sync action |
| 2 | Flip | Off / On | | Off | the Flip action |
| 3 | Transpose | Off / On | | Off | the Transpose action |
| 4–7 | Mute 1 – Mute 4 | Off / On | | Off | voice 1–4 mute |
| 8 | Solo | Off, Voice 1 … Voice 4 | | Off | the soloed voice |
| 9 | Accent | 1 – 64, whole steps | vel | 20 | the accent amount (Settings; the browser's range) |
| 10 | Pace | 32nd T, 32nd, 16th T, 32nd D, 16th, 8th T, 16th D, 8th, 4th T, 8th D, 4th, Half T, 4th D, Half, Half D, 1 Bar, 2, 4, 6, 8, 10, 12, 14, 16 Bars (0 – 23) | | 8th | the sequencer's Pace (#570, patch) |
| 11 | Notes per step | 1 – 4 | | 4 | the sequencer's Notes per step (#570, patch `maxNotesPerStep`) |
| 12 | Sync voices | Off / On | | Off | the sequencer's Sync voices (#570, patch `syncVoices`) |

All stepped and automatable; normalized = (plain - min) / steps (iPlug2's
stepped mapping). IDs 0-9 are *live* controls: stored in the saved state
(PARM, and CTRL as before), never in the patch, so automating one never adds
an undo step or a patch revision.

**Which parameters (#570).** The rule: a Mute for every voice the plug-in
holds (4, `VOICE_COUNT`: already IDs 4-7), and every sequencer-level setting
a step can modulate, the core's `ModulationTarget` targets that aren't per
step or per voice: the actions Hold, Flip, Transpose (already IDs 0-3) and
the three `SequencerSetting`s, Pace, Notes per step and Sync voices (IDs
10-12). Not added: per-voice targets (a voice's settings, its own Sync) and
dots (per step). Pace lists the paces shortest first, the core's
`PACES_RISING` order, so a lane rises as a modulation's envelope does
(`kPaceStates`, checked against the core by `bridgeProtocol.test.ts`).

**Patch settings (IDs 10-12).** The patch owns them, so they are patch
edits, not controls. An editor edit that changes one (HandlePatch compares
the old and new patch) is a gesture, as a control's is; a fresh instance's
first patch is not an edit, so the host is only told the values
(`SyncHostParams`: `kParamValuesChanged`) and opening the editor records
nothing. A host point is
taken per block (the last one; `PuncherDev::process`), and on the next idle
tick `EditorBridge::AdoptHostSettings` edits native's patch through the same
file checks as an editor patch, hands the runner the engine patch (applied
at its next block start, tens of ms after the point, not at its sample) and
pushes the editor a `patch` marked `automation`, which it adopts keeping its
undo history. The revision moves on, so an editor edit in flight at that
moment is stale and resynced. With no patch yet (a fresh instance, the editor
never opened) host points for them change nothing. PARM saves their values
as the host sees them; on restore the document wins. A long offline export
may run ahead of the idle tick, so a lane on these is not export-exact (P8).
Not parameters, on purpose: per-voice patch fields such as transpose and
velocity, the selected voice, modulation-CC sending, audition and queued steps
(transient, and routed separately).

**Gesture spans (#570, `HostGestures.h`).** The editor sends `pointer` as
its pointer goes down and up anywhere in the page. An edit made while it is
down opens one gesture (begin, a perform per value) that ends when it goes up,
so a drag is one lane and one undo step in the host; with the pointer up an
edit is begin, perform, end at once. The smallest design that meets "press to
release": no control is tagged; a hello or the editor closing ends what its
pointer held.

**CC bindings (#570, `CcBindings.h`).** Any of the 13 can follow a CC from
the plug-in's track. Right-click a host-parameter control (or the menu key)
and choose **Bind to CC** (`HostParamMenu.tsx`, which finds the control by
its accessible name, so no shared component changes); native arms a learn,
and the next CC on any channel binds (channel and number). The same menu
stops a learn or removes the binding; Settings › MIDI lists them. A CC binds
to one parameter. On the process thread (`RouteHostCC`, atomics only) a bound
CC moves a control at its sample as a host point does, and every move is
reported to the main thread, which edits the patch for a patch setting and
tells the host (begin, performs, end 300 ms after the CC's last move), so
Live can record it as automation. The CC still reaches the recorder. Saved per
instance in the state chunk's optional `CCBD` section (an older build skips
it). The 16 × 130 MIDI CC parameters `IMidiMapping` needs (IDs from 65538)
are marked hidden (`PuncherDev::initialize`); whether Live honours that is
row P1. There is no Enabled/Bypass parameter:
iPlug2 adds a bypass parameter only for effects, so the host's device
on/off deactivates the plug-in or stops processing it (README "Host
transport": bypass and deactivation release every note).

**Who wins.** One rule: the last change to reach the process thread.
- The process thread owns the controls as played (`EngineRunner`). The
  editor's changes reach it at the next block start, and only the fields the
  editor changed, so a field it merely restated can't overwrite automation
  it hadn't seen yet. The host's points apply at their sample in the block.
- Editor change: native sends the host one begin/perform/end gesture per
  parameter whose value changed (`PuncherDev::SendHostGestures`), spanning a
  drag while the pointer is down (#570), so Live records automation and can
  undo it. A bound CC's move is a gesture too. A restore or host automation
  never makes one.
- Host automation: applied on the process thread with no allocation, then
  published to the main thread, which updates the controls, republishes the
  saved state and pushes one `controls` message to an open editor. The
  editor adopts it without sending anything back.
- No loop: the host echoing an editor gesture through its queue applies the
  same value, the bridge sees no difference and sends nothing. While a lane
  plays, an editor change is overridden by the lane at its next point (the
  host's own touch/latch rules decide when automation resumes).
- State restore sets every parameter (PARM wins over CTRL; an unknown ID is
  ignored; a missing one keeps CTRL's value, so a later addition needs no
  chunk version) and the host's parameter values; patch edits never touch
  parameters.

**Granularity, found in the pinned iPlug2.** Its
`IPlugVST3ProcessorBase::ProcessParameterChanges` reads only the **last
point** of each parameter queue and reports it once per block (its offset
goes to `OnParamChange`). So `PuncherDev::process` reads every queue itself
before iPlug2 does, and `EngineRunner` applies each point at its own sample
offset: the render is split there, a mute silences note-ons from that
sample, and an action or accent change reaches the engine between the two
renders (an event exactly on the point's sample hears the new value). Up to
256 points a block; past that the last value per parameter applies at the
block end (counted, `paramLate`). Points in a 0-sample flush call, a
stopped block or a bypassed one apply at once (no notes to place).
Audition (stopped transport) follows block granularity. **Not claimed:**
sample-accurate automation in a DAW. That depends on how many points and
which offsets the host sends; Live may send one point per block or ramp in
steps. The qualification rows (section 17) are where it is measured.

**`VST3_NUM_CC_CHANS` = 16 (#570).** A DAW hands a VST3 a track's CCs only
through `IMidiMapping`, so every channel maps. That adds 130 parameters a
channel (128 CCs, aftertouch, pitch bend) from ID 65538 in a "MIDI CC"
unit: 2,080 after the 13 above. iPlug2 lists them with flags 0 (not
automatable); `PuncherDev::initialize` adds `kIsHidden` so a host lists only
the 13 (HostSmokeTest checks both; Live honouring it is row P1). The 13 IDs,
their state and the automation path don't depend on it.

## Test generator and host report

`TestGenerator.h` (pattern documented there): eighth-note steps at the host
tempo over channels 1–4, each step sending CC 1, 11, 74, CC 20 (undefined),
pitch bend, channel aftertouch and a note; notes an octave lower while the
transport is stopped. Since #427 it is a dev switch for the qualification
pass (L3–L6 measure exactly these messages): it plays only when the host was
started with `PUNCHER_TEST_GENERATOR=1`, and only until the editor's first
patch reaches the engine. Release builds (`PUNCHER_RELEASE_BUILD`, #432) compile it
out, switch included.

The plug-in overrides `process()` to record the raw `ProcessContext` flags
and fields (L6, L7), counts every event it sends and every MIDI message it
receives, and on the main thread writes them once a second to
`%LOCALAPPDATA%\Puncher\dev\host-report.txt` (`-2`, `-3`… for more
instances). The status page
shows the same fields. The report exists even if the editor is never opened.
Since #427 it also carries the transport counters (`engineStarts`, `seeks`,
`loopWraps`, `loopJumps`, `offline`, `lateEvents`, …): the qualification's
evidence for what the host's transport did.

## Editor (L9, L10, #426)

The React editor (`app/plugin.html`, `app/src/plugin/`), built by
`pnpm --dir app build:plugin` into `app/dist-plugin/` and copied by a
post-build step (`CMakeLists.txt`) into `<bundle>\Contents\Resources\web\`,
with `plugin.html` renamed `index.html`. `PuncherDev` loads it with
`BundleResourcePath(path, gHINSTANCE)` + `web\index.html` → `LoadFile()`,
which maps the folder to `https://iplug.example/` (WebView2
`SetVirtualHostNameToFolderMapping`), so chunks, CSS, fonts and workers load
from the bundle with no server, checkout or internet. Not `LoadIndexHtml()`:
its Release branch in the pinned iPlug2 passes a bare `index.html` and loads
nothing on Windows. No iPlug2 source edit.

Navigation is limited to `https://iplug.example/`, so only bundled content
reaches the bridge; downloads are refused (iPlug2's default). WebView2 user
data goes to `%LOCALAPPDATA%\Puncher\dev\WebView2` (L10), one folder every
instance shares, so nothing that belongs to an instance is kept in its local
storage: the theme is saved in the state chunk (`THEM`, #569;
`app/src/plugin/InstanceTheme.ts`), and the shared `midiseq.theme` key only
says which theme a new instance starts on (the last one chosen). Default size
1024×720, host-resizable from 400×480 to 3840×2160 (`config.h`). The size
the host last set is kept for the next opening and saved with the instance
(`WSIZ`, #454): `PuncherDev::OnParentWindowResize` records it, as the pinned
iPlug2's webview delegate resizes the page but never stores the size, so
VST3 `getSize` would report the default again.

**The webview is kept at the host window's own size** (`PuncherDev::FitWebView`,
on opening, on every `onSize` and checked each idle tick), not at what iPlug2
works out. The pinned iPlug2 sets the webview's bounds only in `onSize`, and
multiplies the size it is given by the window's DPI scale. FL Studio 21
(2026-12-13, in Patcher) sends no `onSize` when it opens the window, so the
bounds were never set (the webview's window measured 65535x0: a blank
editor), and the sizes it does send are already in pixels, so after a manual
resize the page was drawn larger than the window and cut off.

**Idle on the editor's thread** (`IdlePump.h`). iPlug2's idle timer is a
thread timer made in the constructor; in FL Studio it never fired (no host
report was written, which `OnIdle` does within a second). From the first
editor opening on, a message-only window's timer on the editor's thread
runs `OnIdle` instead, for the rest of the instance's life, and stands down
wherever iPlug2's timer does tick on that thread (Live 11, REAPER). Before
the first opening such a host gets no idle tick: a restored project still
plays (the restore is applied on the thread it arrives on,
`OnMainThread`), but nothing else `OnIdle` does happens until the editor
has been opened once: automation of the patch settings, voice ports, the
saved runtime, the host report. The report's `idle:` and `threads:` lines
say which timer runs and where.

The #422 status page (`resources/web/index.html`, compiled in) is now a
diagnostic view: shown when the bundle has no `web\` folder or the host was
started with `PUNCHER_STATUS_PAGE=1`. Release builds (`PUNCHER_RELEASE_BUILD`) compile it out:
the page, its inlined HTML and the switch; they always load the bundled
editor.

### Bridge

Protocol 1: the message list and rules are in
`app/src/plugin/nativeBridge.ts`; the native end is `EditorBridge.{h,cpp}`
(validation, authoritative patch/revision/epoch/controls, engine
preparation), carried by `PuncherDev.cpp` ("Main thread: editor bridge").
In short: `hello` → `ready` (session, capabilities, native state); edits
name their `baseRevision` and are acked once prepared and handed to the
process thread, which adopts them at its next block start; stale or invalid
edits get an error and one resync per revision; no echoes either way. The
bridge runs on the main thread; it reaches the process thread only through
`EngineRunner` (patches, controls, queued steps, panic), and the transport
epoch (+1 on every start, stop, seek and loop) comes back from it. The
editor sends each patch twice:
as PatchJSON (the document native keeps) and as the engine's MSQB message
(`enginePatchMessage.ts`), which `midiseq_patch_prepare` validates. Since
#429 the document also passes the browser's full file checks
(`midiseq_document_prepare`) and what plays is the engine patch derived from
it, so the document and the engine can't disagree. The Rust library links
statically with `+crt-static` (iPlug2 builds `/MT`).

**Cost per edit.** That check runs on the main thread (Live's UI thread)
for every patch the editor sends, and the editor sends one per change,
drags included. It is linear in the patch: measured for
`midiseq_document_prepare` alone in a release build (#429 review), about
2 ms for the demo patch (16 KB), 7 ms at 50 KB, 40 ms at 400 KB, 110 ms at
1.1 MB and 0.9 to 1.4 s at the 11.6 MB maximum (300,000 envelope points),
on top of the editor message's own check and publishing the saved state.
Patches people draw are tens of KB, so edits stay well inside a frame; a
patch past about 1 MB would make the host's UI hitch on each edit. If such
patches turn up, prepare off the main thread and ack when done, or coalesce
the editor's sends during a drag (`BridgePlayer.setPatch`).

### Saved state (#429)

`StateChunk.{h,cpp}` (format and invariants in the header): a versioned,
CRC-checked, bounded chunk with the patch as a browser-format midiseq file,
the seed, the controls, host parameters and the engine's stopped runtime.
On restore the file runs through the browser's own parseFile and migrations
(ported to Rust in `packages/engine-wasm/src/document`, held to the
TypeScript by generated fixtures) before any editor exists; a refused chunk
keeps the state the instance had and is counted in the host report with its
reason (`stateError`). `SerializeState` copies bytes the main thread
publishes after every change, so a host's getState on any thread never
touches the bridge. Policy: no held notes and no transport position are
saved; a transport reset returns to the saved seed.

A restore goes through the engine runner (#427): `EditorBridge::Restore`
hands `EngineRunner::SubmitRestore` a new engine at the saved seed with the
derived patch and the saved runtime already adopted, and the process thread
swaps it in whole at its next block start, releasing every held note
(audition included) and carrying on from the host's position. It needs no
editor and no earlier patch. Because every start resets to the seed, a
restored project plays exactly what a fresh instance given the same
document plays; recording, audition and the transport carry on as before.

The save path never touches the process thread's engine. `SerializeState`
copies the published bytes; the runtime section in them is the engine's
last stopped state: in `OnIdle`, `EditorBridge::ServiceRuntime` asks the
runner for an export whenever its runtime changed, the process thread lends
the engine at the end of a real-time block that left it stopped, and the
control side exports it (`midiseq_engine_snapshot_export` allocates) and
hands it back, then republishes. Saving while the host plays saves the
current document with the runtime from the last stop (none before the first
export). A block that needs the engine (offline, or the host playing) takes
back a loan the control side hasn't begun exporting, so a start keeps its
downbeat and an offline render never waits for `OnIdle`; only a real-time
start during the export itself (microseconds) waits one block
(`loanDelayedBlocks`). A loan of an engine a restore has since replaced is
returned unexported, so the old project's runtime is never saved beside
the restored document.

## Voice outputs (#464)

Each voice can play its own instrument on its own track, while the main
instance's output stays all voices combined. Live 11 merges a plug-in's
MIDI out into one stream per device, with no channel or bus choice on the
receiving track, so the split happens in the plug-in: an instance is a
**main** (the default: the editor's pattern, every voice out) or a **voice
output**, which plays one voice of a main. Per-voice event output ports
don't do it in Live: a build offering five had Live 11.3.43 list one name and
never activate the other four (`qualification/live11/RESULTS.md`); they
exist for hosts that do show them ([Voice buses](#voice-buses)). OS
virtual MIDI ports made by the plug-in failed too: Live renames every
teVirtualMIDI port "MIDI-out (Port N)". No MIDI reached it in that test, but
ports without Puncher's code went silent the same way, so delivery isn't
settled (same file). What one Puncher
uses instead is [Voice ports](#voice-ports-516), ports already on the
computer.

**Not reachable from the editor right now (#513)**: the transport bar menu
that made an instance a voice output (*Puncher 1 · voice outputs: none*,
*Use this instance as a voice output*) is gone, because one Puncher is to
split voices on its own. Everything else below is still in place: a saved
set whose instance is a voice output opens to its panel, which has **Use
as a main** to go back. Nothing in the editor sets the role now, so the
steps below can't be followed until a way in comes back or the code goes.

**Set-up, Live 11** (as it was when the menu existed)

1. Track A: Puncher as today.
2. Track B (a MIDI track): another Puncher, made a voice output (this was
   the transport bar menu). The window becomes
   the voice-output panel: pick **Main** (*Puncher 1*) and **Voice**.
3. Track C: the voice's instrument, with *MIDI From* set to track B and
   *Puncher*, monitoring *In*. (Puncher is an instrument, so Live won't
   put another instrument after it on track B.)
4. Repeat 2-3 per voice.

**Own play (#473)**: an output plays its voice of its main's own play on
its own clock too, started when it reads the main's start. That is sample
for sample with the main when the host processes the main first in a cycle,
else one block later (the output reads the main's start a block late; the
join gate admits it, the main having started at beat 0). Stop likewise
lands up to a block apart. The host starting takes over both together.

**Set-up, REAPER**: put the voice output on its own track and the
instrument after it in the same FX chain (REAPER passes MIDI down the
chain), or send the track's MIDI to an instrument track.

**How it plays**: a voice output runs its own copy of the engine
(`VoiceLinks.h`) over the main's pattern and seed, follows the host's
transport from its own process calls, and sends only its voice's notes
and the CCs on that voice's MIDI channel. Every start resets to the seed,
so it plays what the main plays on the same samples: **measured latency 0
samples** against the main's own output, in either process order, across
play, stop, seek and loop (`tests/host/VoiceOutputChecks.cpp`). The issue's
design was a queue fed by the main a block ahead; a queue is a block late
after every start, seek or Live loop whenever the output runs first, which
the copy never is.

What reaches a voice output from its main, and when:

| From the main | Reaches the output |
| --- | --- |
| Pattern edits, a restored set | at once (prepared on the control side); each instance adopts at its next block |
| Mute, Solo, actions, accent, host automation, queued steps, panic | from the main's last block: the same block when the main runs first, one block later when the output does |
| Transport (start, stop, seek, loop) | the host's own, read by each instance: never late |

So Hold, Flip, Sync or a queued step that changes inside that one block,
before a step boundary in it, can put the output on another step than the
main (one step ahead or behind, or other random choices) until the next
start, seek or loop; a Live loop region ends it at every pass. Automation
of those on the grid lands on a step boundary by design, so with the output
processed first it diverges nearly every time. No design avoids this
without delaying the main: a queue fed by the main is as late. Mute, Solo,
accent and Transpose only change notes in that block. Notes don't hang
either way. REAPER's anticipative FX can run tracks several blocks apart,
which widens the window to that many blocks.

- **Joining**: an output linked while the host plays (or whose main was
  replaced or restored meanwhile, or whose own track wasn't processed for
  a while) stays silent until the next start, seek or loop that its main
  makes too, since starting mid-run at another beat would play other notes
  (`EngineRunner::SetJoinGate`: the main publishes where its last block
  played).
- **Letting go**: the output sends note-offs for everything it holds, and
  shows its state, when its link changes, its main is bypassed, deleted,
  or no longer processed for 64 of its blocks (Live keeps a deleted device
  alive for undo), or when the host stops, seeks or loops (as the main).
- **Shared keys**: where two voices share a MIDI channel and key, the
  combined output merges their notes (#428's rule); voice outputs don't.
- **Numbers**: a main is picked by its host-report number (lowest free,
  so creation order), 1-64. A host that reloads a set in another order
  can renumber instances; the panel then says *Main missing* or shows the
  wrong main, and picking again fixes it. Keep each main on a track above
  its voice outputs, so a reload in track order gives it the number its
  outputs saved. Saved in the voice output's
  state (`VOUT`, `StateChunk.h`).
- Out of scope: separate VST3 event output buses (Live 11 doesn't route
  them to separate tracks) and per-voice audio.

## Voice buses

Each voice also has its own VST3 event output: after "MIDI Output" (every
voice, unchanged) come "Voice 1" to "Voice 4". A host that lists a plug-in's
event outputs apart can wire each voice to its own instrument from one
Puncher, with no loopback ports. `VoiceBuses.h` has the invariants.

**FL Studio doesn't list them** (FL Studio 21, 2026-12-13): with this build
loaded in Patcher, Outputs › Events still showed the one "MIDI output". That
entry is the wrapper's own MIDI output port, one per plug-in whatever buses
the VST3 declares, so nothing in a VST3 gives Patcher an output per voice.
What does reach separate instruments there is each voice on its own MIDI
channel in the combined output, split after Puncher, or [Voice
ports](#voice-ports-516). The host report's `voiceBus1..4` lines say whether
a host activated each output and how many events it was sent; the plug-in
writes a last report when it is deleted, since FL runs no idle before the
editor first opens.

**The picture in Patcher**: FL draws a plug-in on Patcher's map from
`<name in its plug-in database>.png` in the user's
`Documents\Image-Line\FL Studio\Artwork\Thumbnails`, and as a puzzle piece
when there is none; its own set (`System\Config\Thumbnails`, 184x128) covers
Image-Line's plug-ins only. `resources/fl-studio/Puncher (dev).png` is the
app's icon, small in the middle of that size, and `install-dev.ps1` copies it there. FL reads the
folder when it starts. A release needs the file under the release name, put
there by its installer.

- **What a voice output carries**: the voice's own stream, the same messages
  a voice port gets (`PortEvent`): its notes, the CCs on its channel, its
  step auditions, and the note-offs of a stop, bypass or panic.
- **Only while the host has it active.** An inactive output is sent nothing,
  so a host that reads the whole list as one stream (or shows one output, as
  Live 11 does) never gets a note twice. With no voice output active the
  host's list is written exactly as before.
- **One list, in sample order**: with a voice output active, iPlug2 writes
  the combined output into a collector and `MergeVoiceBuses` writes both
  streams to the host in one pass (`PuncherDev::process`).
- **Offline too**: an export gets the voice outputs' events (a voice port
  doesn't: it is a real-time port).
- **A voice-output instance** (#464) sends nothing on them.

## Voice ports (#516)

Each voice of one Puncher can also go to a MIDI output port already on the
computer, chosen in the plug-in's Settings → MIDI. In Live 11 this is how one
Puncher reaches a track per voice. It is not a voice output (#464), which is an
instance's role. **Puncher creates no port** and ships no driver: it opens what
it finds through WinMM (`VoicePorts.h` has the threads and the reasoning). That
makes this feature Windows only until it has a CoreMIDI sender
([PLAN.md](PLAN.md), "Platform dependencies").

**Set-up, Live 11**

1. In [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html), add
   one port per voice you want apart. **Use ports nothing else uses.** One a
   control surface listens to (the LK surface, say) would get Puncher's notes as
   commands.
2. In Live's Preferences → Link/Tempo/MIDI, turn **Track** on for each port's
   input.
3. In Puncher: Settings → MIDI → Voice MIDI ports, give each voice its port.
4. On each instrument track, set *MIDI From* to that port and monitoring to In.

**Don't choose a port that feeds Puncher's own track**: its notes would come
back in as host input. Live 11 shows every loopMIDI port as "MIDI-out (Port N)"
in *MIDI From* (it builds that name itself, for this driver's ports), while
Puncher's menu shows the real names; N is the port's position in loopMIDI's list.

**What goes to a port**: everything the voice sends, the same events the main
output gets: notes, the CCs on the voice's channel and step auditions. The main
output doesn't change and still carries every voice. Latency is about 1.5 ms
behind the block's timing and varied by 1.3 ms at worst in two paced runs,
outside Live; nothing has been measured inside it.

- **Note-offs**: a stop, a bypass and a panic send theirs through the same
  path. Puncher also ends a voice's notes itself when the voice changes port,
  when the plug-in is removed, and 250 ms after the host stops calling it.
- **Offline**: an export or freeze sends nothing to a port.
- **Saved by name** with the plug-in's state (`VPRT` in `StateChunk.h`), one
  port per voice, not per pattern, so pages (#485) keep them. A saved port
  that's missing stays in its menu as *(disconnected)*, and Puncher sends
  nothing to it. It's looked for every 2 s and picked up when it's back.
- **The list** refreshes when the settings' MIDI tab opens.
- **Two Punchers** can use one port: within a host they share one handle, so a
  driver that refuses a second open doesn't matter. Their notes merge there.
- **Names**: WinMM's, 31 characters at most. Of two ports with one name, the
  first in WinMM's order is used.
- **A voice output** (#464) sends nothing to ports, whatever it has saved.
- **The host report** lists each voice's port, whether it's open and what was
  sent, with drops and send failures. A full ring (8192 events) drops the event
  and counts it.

**Closing ports and hangs**: WinMM can leave a process stuck at exit
(`ExitProcess` → wdmaud2's `CMidiPorts::~CMidiPorts` →
`CM_Unregister_Notification`, waiting for ever; 3 of 13 runs on
`vst3/virtual-ports-test`, which created and closed ports). That stack is
Windows', at process exit, and no plug-in code can reach it. In those tests it
needed the device list to change around the exit, and Puncher no longer changes
the device list. Opening and closing an existing port (Microsoft GS Wavetable
Synth, with the same worker threads) and exiting at once left 0 of 50 processes
stuck, 25 of them while another process opened and closed the same port. That's
a scratch test of the WinMM calls, not of Live quitting (checklist row P10).
What the plug-in can control it does: no `midiOutClose` on a thread the host
waits for. The destructor waits at most 1 s for the sender's note-offs, each
close runs on its own thread, and every such thread pins the DLL, so one stuck
in a driver is abandoned rather than joined. Changing ports in loopMIDI while
the host is quitting could still trigger Windows' hang; that one isn't ours to
prevent.

**Checking**: `HostSmokeTest` runs the delivery checks only on a port named
*Puncher Test* (or `PUNCHER_TEST_PORT`) that is both an input and an output, and
says it skipped them otherwise. It never picks a port by itself, since it sends
real notes. MIDI delivery on the test PC has stopped and restarted with no known
cause, with no plug-in code loaded, so a silent port with sends counted needs
checking from a separate process before it's blamed on this code. When a separate
process gets nothing either, an elevated `Restart-Service midisrv` has brought it
back: on 2026-11-06 a process with no Puncher code went from 0 of 40 messages
received to 40 of 40, and these checks went from nothing arriving to passing.

## Tests

| Test | Runs in | Proves |
| --- | --- | --- |
| `tests/TestGeneratorTest.cpp` | `vst3:build` (CTest) | Pattern contents, note-off never dropped, stopped-octave marker, offsets in block |
| `tests/EditorBridgeTest.cpp` | `vst3:build` (CTest) | Bridge bounds: nesting and size refused before parsing, ill-formed UTF-8 and overflowing numbers, outbox overflow → one resync; #570: a drag is one host gesture from press to release, a CC knob turn one that ends when quiet, an editor closing mid-drag ends its gesture, `pointer` taken once, a CC learn binding the next CC |
| `tests/EngineRunnerTest.cpp` | `vst3:build` (CTest) | The real engine through `EngineRunner` against the engine alone: same messages on the same samples for blocks of 1, 64, 512 and changing sizes, at 44.1/48/96 kHz, exact boundary events; seeded restarts, offline = real time; stop, seek, loop wrap (reported or not), tempo change and jump, sample-rate change, pre-roll, panic, bypass, mute, stale queued steps; no stuck notes; zero heap calls on the process thread (import hook on the heap and CRT); a block timing bound. #428: shared-key ownership and retriggers, note-offs before other channels' note-ons on one sample (#455), audition end/stop/cut/refusal, panic CC 123 per used channel, input stamping (also before a loop wrap in its block), ordering, filtering and bypass discard. #429: restores play from their seed (also with no patch before), release held notes while playing, keep audition, input and transport working; in-place resets with no idle tick; the runtime exported only from a stopped, lent engine, save → restore → save giving the same runtime, a host start or offline render during the lend taking it back, no export from an engine a restore replaced. #570: a bound CC mutes from its own sample, allocating nothing, and a learn binds the next CC |
| `tests/StateChunkTest.cpp` | `vst3:build` (CTest) | Saved state: round trip, the #422 stub, corrupt/truncated/oversized/future/crafted chunks, older file versions migrated, restore with no editor, a patch the file checks refuse, and the frozen chunk in `tests/fixtures/` restoring in a newer build; the instance's theme (`THEM`, #569) through save, restore and an open editor; #570: the `CCBD` round trip and a reader that doesn't know it skipping it, host automation of Pace/Notes/Sync voices editing the patch with no gesture, an editor Pace edit being one |
| `tests/host/HostSmokeTest.cpp` | `vst3:validate` | Loads the bundle like a host: buses, class name and subcategory, generator MIDI out while playing / stopped / without context (`PUNCHER_TEST_GENERATOR=1`), CC encodings, state round trip, foreign chunk rejected |
| `tests/host/TransportChecks.cpp` | `vst3:validate` (in HostSmokeTest) | The engine through the VST3 entry points: play, stop, play again (identical), seek, loop brace, tempo change, deactivate → 96 kHz → reactivate, a `kOffline` render (identical); note-offs on the discontinuity's sample, no stuck notes, offsets in block. Host MIDI (#428): IMidiMapping assigns every CC on every channel (#570); a note event and a CC on its parameter reach the probe's `input` messages stamped and are never echoed; panic CC 123; audition ownership, stopPreview, refusal while playing; input held for the next editor only while armed; record armed (#472): stopped input on no step, the host playing sends nothing, disarming joins with nothing stuck. Own play (#473): Play with the host stopped gives the host's run's events on the same samples, Stop's note-offs, the host taking over with nothing hanging or doubled, armed refuses Play |
| `tests/host/BridgeChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Through the dev-build probe (`PUNCHER_DEV_BRIDGE_PROBE`): handshake, Unicode and ~11.6 MB (largest valid) patch round trips; saved state through getState/setState with the editor never opened (then playing exactly as a fresh instance given the same document), the runtime exported through the idle timer and round-tripping, a save while playing (current document, last stopped runtime), older files, refused chunks, duplicates; stale/malformed/oversized messages; real WebView2 editor open/close cycles with no leaks or echoes; the webview filling the host's window with no `onSize` sent, and an instance made on a thread with no message loop idling through the pump once its editor opens (both FL Studio, 2026-12-13); two instances playing identically whatever the editor does |
| `tests/host/ParameterChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Host parameters (#430): the 13 listed as frozen, the 2,080 MIDI CC parameters hidden (#570); a mute lane on for one sample inside a block mutes exactly that note (every point, at its sample) while a second instance in the same blocks plays on; host automation reaches the editor once and never the host; an editor change is one begin/perform/end, the host's echo of it reaches nobody; getState/setState keeps every value. EngineRunnerTest and StateChunkTest cover the same at unit level (granularity, editor-vs-host fields, zero heap calls; PARM over CTRL, older and newer chunks, the frozen table) |
| `tests/HostParityTest.cpp` | `vst3:build` (CTest) | #431: TypeScript's events (`native-host-parity-v1.json`, from `hostParityFixture.test.ts`, equal to WASM) against the plug-in's own MIDI from `EngineRunner` + `HostTransport`, sample by sample: 32 patches covering [qualification/feature-inventory.md](qualification/feature-inventory.md), 5 host configurations (44.1/48/96 kHz, blocks 1–2048, fixed and ramped tempos, real time and offline; one-sample blocks put every loop wrap and beat-0 crossing on a block boundary), plain/loop/seek/count-in and host automation; exact samples. Tolerances: [qualification/budgets.md](qualification/budgets.md) |
| `tests/host/VoiceOutputChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Voice outputs (#464): a main and two linked outputs, once outputs first and once main first in every block: each output is the main's MIDI on its voice's channel sample for sample across play, stop, play again, seek and stop, nothing stuck; a second main muting those voices changes nothing (mains don't cross); an instance made an output while playing stays silent until the next seek, then plays the main's notes; a main no longer processed mid-note lets go of its outputs; a destroyed main shows as missing. StateChunkTest covers the saved link (`VOUT`) |
| `tests/host/VoiceBusChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Voice buses: five event outputs, named; left inactive, every event on the combined output; active, each voice output is the combined output's events on that voice's channel sample for sample, nothing stuck, the host's list in sample order; an output turned off again sent nothing |
| `tests/host/VoicePortChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Voice ports (#516): `ready` and a refresh list the computer's ports; a missing port is kept by name and sent nothing; the choice survives getState/setState. With a loopback port (skipped, and says so, without one), read through WinMM: one voice's notes and no other's, the main output unchanged, note-offs on stop, panic, a process gap and removal, nothing from an offline render, two Punchers on one port. EngineRunnerTest covers each voice's own stream (shared keys, CCs by channel, auditions, stop and bypass); StateChunkTest `VPRT` |
| `tests/BudgetBench.cpp` | `vst3:build` (CTest `--quick`); by hand for [qualification/budgets.md](qualification/budgets.md) | #431: callback time (mean, p99, worst) and memory, dense and maximum patches, 1 and 8 instances, ten minutes of audio a row by hand |
| `tests/host/BridgeChecks.cpp` "Stress" | `vst3:validate` (in HostSmokeTest) | #431: the open editor's WebView2 suspended under a host-MIDI flood (playback identical to an untouched instance; scripts in flight capped; outbox drops and resyncs; the editor recovers); host bypass leaves no stuck note; with main's module released, 5 load → restore → play → unload cycles play the same notes and unload the DLL |
| `tests/host/AuditionChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Audition sound (#466): PCM written through the probe's stand-in for the shared buffer comes out of the stereo output sample for sample from the block after its first chunk, silent before and after, no underrun; chunks of a played-out or cut audition, or at another rate, are stale; stopPreview, another audition, panic, the host starting and processing resuming after a gap each fade it out over 3 ms and leave silence |
| `scripts/vst3/absence.mjs` | `vst3:validate` | #431: no audio export, Web Audio or native synth in the bundle's files, the binary or the editor's code; since #466 the audition synth only in the audition worker and the auditions' one SoundFont, and the bundled notices list them and no encoder (`vst3:build` puts the plug-in-only notices from `package-notices.mjs` in the bundle) |
| SDK `validator` | `vst3:validate` | Steinberg's conformance suite |

None of these prove a DAW routes the MIDI; that is the user's pass in
[qualification/](qualification/).

## Landmines

- **Host CC input is 2,080 hidden parameters.** `CMakeLists.txt` sets
  `VST3_NUM_CC_CHANS=16` (#570): IDs 65538-67617 are iPlug2's CC
  parameters, hidden by `PuncherDev::initialize`. Lowering it loses CC input
  (bindings and recording) on the channels above it; dropping the hidden
  flag lists them all in the host (HostSmokeTest's `kDawCcInput` and
  ParameterChecks check both).
- **Patch-setting parameters (IDs 10-12) aren't controls.** They are read
  from and written to the patch (`PatchParamPlain`), never `LiveControls`:
  EngineRunner's field mask stops at `kLiveParamCount`. A new parameter
  that is a patch field goes there too, with its key in `PatchParamPlain`.
- **Host parameter IDs are frozen** (`HostParams.h`). Append only; a new
  parameter extends `tests/fixtures/parameters-v1.txt`
  (`PUNCHER_UPDATE_PARAMETER_FIXTURE=1`), HostSmokeTest's `kExpected` and
  the README table. Read the host queue in `PuncherDev::process`, never in
  `OnParamChange` (iPlug2 hands that only each queue's last point).
- **The WebView2 hook is a source edit** (#466). The shared buffer needs
  the editor's `ICoreWebView2`, which the pinned iPlug2 keeps private;
  `scripts/vst3/fetch.mjs` edits `IPlugWebView_win.cpp` to call
  `PuncherWebViewCreated` (defined in `PuncherDev.cpp`). A pin bump that
  moves that code fails the fetch loudly; re-derive the edit then.
- **Never size the webview from `onSize` alone.** FL Studio sends none on
  opening and its sizes are already in pixels; `FitWebView` uses the host
  window's client size. Calling iPlug2's `SetWebViewBounds` with a host's
  numbers directly brings back the blank or cut-off editor.
- **`OnIdle` has two callers** (iPlug2's timer and `IdlePump`), never both
  on one instance at a time, and its thread is the main thread
  (`mMainThreadId`). Don't assume the constructor's thread is.
- **Note ownership is shared with audition.** Owner bits 0–3 are the
  engine's voices, 4–7 the same voices auditioning (`EngineRunner.h`); a
  release that clears all bits instead of its own leaves the other owner's
  note-off unsent or doubles it. `EngineRunnerTest`'s oracle applies the
  same rule; change both together.

- **No SDKs in a fresh worktree.** `plugin/.deps/` is gitignored; run
  `pnpm vst3:fetch` (or any `vst3:` command). Never copy another lane's
  `.deps` by hand; share with `PUNCHER_VST3_DEPS` instead.
- **Live and REAPER lock the loaded DLL.** Close the DAW before rebuilding a
  bundle it has loaded or reinstalling, then rescan.
- **The state chunk is a saved-project format** (`StateChunk.h`, version 2).
  Change it only additively (a new section tag) or bump `kStateChunkVersion`
  and keep reading every older version; `tests/fixtures/state-chunk-v2.b64`
  is a chunk this build saved and must keep restoring (regenerate it only
  with a version bump, keeping the old one as a legacy case). iPlug2 appends
  its own bypass word after it.
- **Process-thread code** (`process`, `ProcessBlock`, `ProcessMidiMsg`,
  `EngineRunner::Process`) must not allocate, lock, log or touch files or the
  webview. Only `[process]` engine calls; anything that allocates or frees
  goes through `EngineRunner`'s slots to the main thread (`Service()` in
  `OnIdle`). `EngineRunnerTest` counts heap calls and fails on one.
- **One engine per instance, reset in place.** `EngineRunner::Start` calls
  `midiseq_engine_reset` on the process thread before every start; that is
  what makes restarts seeded. It is `[process]` only since ABI 2 (#442):
  keep it allocation-free (the Rust counting-allocator tests and
  `EngineRunnerTest`'s heap hook both fail otherwise), and don't bring back
  #441's spare engine.
- **512 messages per block.** iPlug2's VST3 MIDI queue is preallocated to
  512; `SendMidiMsg` past that reallocs on the process thread.
  `EngineRunner::kMaxBlockEvents` holds the engine (and the dev generator's
  64) under it.
- **`index.html` must stay under 15,000 bytes** (MSVC string-literal limit);
  CMake fails the configure above that. (The status page, not the editor.)
- **Voice outputs rely on determinism** (#464, `VoiceLinks.h`): an output
  is a second engine fed the main's document and seed, matching it only
  because every start resets to the seed and the same controls play the
  same notes. Anything that makes two engines over one patch diverge (a
  clock, a second RNG source, state carried across starts) breaks them;
  `VoiceOutputChecks.cpp` fails on it.
- **Voice port threads aren't joined on purpose** (#516, `VoicePorts.h`): a
  joined thread or a `midiOutClose` in a destructor would turn a stuck driver
  call into the host hanging on unload. The process thread makes no WinMM call.
- **The bridge has three ends that change together**: `nativeBridge.ts`,
  `fakeNativeBridge.ts` and `EditorBridge.cpp`. A rule changed in one and
  not the others makes the browser loop lie.
- **The bridge probe is dev-only.** `PUNCHER_DEV_BRIDGE_PROBE` (and the
  `queryInterface` override that exposes `IConnectionPoint`) is a CMake
  option, on for dev bundles; `vst3:build --release` (#432) configures with
  `-DPUNCHER_DEV_BRIDGE_PROBE=OFF` and `package-check.mjs` fails the release
  if the probe's strings are in the DLL. Dev-only code added later belongs
  behind `PUNCHER_RELEASE_BUILD`, with a marker in that check
  ([RELEASE.md](RELEASE.md)).
