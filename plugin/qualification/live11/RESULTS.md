# Ableton Live 11 Suite results (#422)

A row passes only on evidence from the user's pass. What is still open is
the 19 checks in [HOST-MATRIX.md](../HOST-MATRIX.md), recorded under
"Open checks" below; the long table after it is the 2026-10-26 pass, whose
steps are in [CHECKLIST.md](CHECKLIST.md). Its rows still saying "awaiting
user pass" are either one of the 19 or were cut, and need no separate
answer. Rerunning a pass means re-recording the versions.

## Open checks (HOST-MATRIX.md)

| # | Check | Result |
| --- | --- | --- |
| 1 | Play and stop | not run |
| 2 | Loop | not run |
| 3 | Tempo | not run |
| 4 | Time signature | not run |
| 5 | The editor's own Play (#473) | not run |
| 6 | Audition (#466, #499) | not run |
| 7 | Record (#470, #472) | not run |
| 8 | CCs in a recorded clip | not run |
| 9 | Recording automation | not run |
| 10 | Playing automation back, editor open and closed | not run |
| 11 | Save and reopen | not run |
| 12 | Device preset | not run |
| 13 | Keys Live keeps | not run |
| 14 | 150 % display scaling | not run |
| 15 | What the editor shows (#476, #513, no audio export, no network) | not run |
| 16 | Voice ports (#516) | not run |
| 17 | Eight at once | not run |
| 18 | A theme each (#569) | not run |
| 19 | Binding a control to a knob (#570) | not run |

## Versions

| Item | Value |
| --- | --- |
| Live edition | Suite (`E:\ProgramData\Ableton\Live 11 Suite\Program`) |
| Live build (Help › About Live) | 11.3.43 (host report `host: Ableton Live 11.3.43`) |
| Windows | Windows 11 x64, build 26300 |
| Audio driver / sample rate / buffer | driver awaiting user pass / 48000 Hz / 128 samples (host report) |
| Plug-in build (editor › Build) | `7b8877608fe1 EXPERIMENT-silent-stereo-out` (host report, 2026-10-26) |
| Install location used (per-user or system folder) | system folder, `C:\Program Files\Common Files\VST3` |

## Results

| # | Question | Step | Result |
| --- | --- | --- | --- |
| L1 | Live lists, loads and calls `process` on the zero-audio-bus build | 1, 3 | **Fail** (2026-10-25). Listed under Plug-Ins › VST3 › Puncher, but the device shows "This VST3 plug-in could not be opened". Live's Log.txt: `VST3: plugin processor successfully loaded`, then `error: VST3: No valid output bus could be found for input bus 0` and `VST3: Failed: Puncher (dev)`. Live 11 won't open an instrument with no audio output. |
| L1b | Experiment build (silent stereo out) behaves differently | 3b | **Pass** (2026-10-26). Live opens it and plays it when Play is pressed. Built from `vst3/release-candidate` with `pnpm vst3:build --experiment-silent-stereo-out`. Decision: one silent stereo output becomes the standard build. |
| L2 | Lands on a MIDI track as an instrument; clip MIDI reaches it ("MIDI received" rises) | 1, 2 | **Pass** (2026-10-26, silent-out build). Live shows it as an instrument on a MIDI track, not an effect. With a 4-note clip playing on track A, `midiIn` and `inputNotes` went 0 → 142 → 490. Track B's lower MIDI From chooser offers Pre FX, Post FX and the plug-in. |
| L3 | Notes reach track B; recorded clip shows 60 64 67 72 | 4 | **Pass** (2026-10-26). Notes reach track B with B's MIDI From set to the Puncher track and the plug-in's name in the lower chooser (Live gives an instrument track no MIDI To; the receiving track pulls the MIDI). Test-loop instance (2026-10-26): Live started with `PUNCHER_TEST_GENERATOR=1`; the instance whose saved state failed its checksum (S4) has no patch and its editor never opened, so it plays the test loop. Track 4 recorded it for about 4 bars; read from the saved `.als`. The clip holds 39 notes, exactly 60 64 67 72 repeating, one per eighth, each 0.25 beats long (half an eighth). |
| L4 | CC 1 reaches track B | 5 | **Pass** (2026-10-26). In the L3 clip: a CC 1 envelope stepping 0→112 by 16, repeating every 8 notes. |
| L4 | CC 11 reaches track B | 5 | **Pass** (2026-10-26). CC 11 envelope, the same 0→112 ramp (plus one 127). |
| L4 | CC 74 reaches track B | 5 | **Pass** (2026-10-26). CC 74 envelope, the same ramp. |
| L4 | CC 20 (undefined) reaches track B | 5 | **Pass** (2026-10-26). CC 20 (undefined) envelope, the same ramp. |
| L4 | Pitch bend reaches track B | 5 | **Pass** (2026-10-26). A Pitch Bend envelope alternating -4097, 0, +4097. Not checked by ear. |
| L4 | Channel aftertouch reaches track B | 5 | **Pass** (2026-10-26). A Channel Pressure envelope with the same 0→112 ramp. |
| L5 | Track B can take one channel; B1–B4 split by channel | 6 | awaiting user pass |
| L6 | `process` called while stopped; B plays the octave-lower figure | 7 | `process` called while stopped: yes (2026-10-26, `callsStopped: 2315664` of 3338304 calls). With the transport stopped, the test-loop instance kept sending (`notesOn` +30 in 3 s, with CCs, pitch bend and aftertouch), so Live does call it while stopped. Whether B's figure is an octave lower was not checked. |
| L7 | ProcessContext flags and fields (paste host report) | 8 | Partly checked (2026-10-26, report below): Live sets `kPlaying kProjectTimeMusicValid kBarPositionValid kCycleValid kTempoValid kTimeSigValid`; `callsNoContext: 0`, `callsZeroFrames: 0`. Tempo 120, 4/4 and the position agree with each other (130314240 samples at 48 kHz = 5429.76 quarter notes = `ppq`). |
| L7 | Loop: `kCycleActive` / cycle range reported | 8 | **Pass** (2026-10-26). Live reports the loop range (`cycle: 8.000..24.000`, `kCycleValid`) with the loop off, and adds `kCycleActive` when the loop is on. |
| L7 | Tempo and time-signature changes followed | 8 | awaiting user pass |
| — | Notes on B with the editor never opened | 9 | **Pass** (2026-10-26), with a caveat. Live opens the plug-in window by itself when the plug-in is loaded, so a new instance always reports `editorOpens: 1`. An instance restored from a set without opening its editor does play: see S1, and the test-loop instance in L3. |
| — | Notes on B with the editor open | 9 | awaiting user pass |
| — | Notes on B with the editor closed | 9 | awaiting user pass |
| L8 | Track A frozen: B still receives / records | 10 | **Dropped** (2026-11-12): Live's offline export and freeze aren't claimed or tested (HOST-MATRIX.md, "Cut from the old matrix"). |
| L8 | Export Audio/Video contains the figure at the right tempo | 10 | **Dropped** (2026-11-12): Live's offline export and freeze aren't claimed or tested (HOST-MATRIX.md, "Cut from the old matrix"). |
| L9 | Keys reaching the typing box vs taken by Live | 11 | awaiting user pass |
| L9 | 150 % DPI with and without Auto-Scale Plug-In Window | 11 | awaiting user pass |
| L10 | WebView2 data in `%LOCALAPPDATA%\Puncher\dev\WebView2`, nothing beside Live's exe | 12 | **Pass** (2026-10-26). The real `%LOCALAPPDATA%\Puncher\dev\WebView2\EBWebView` exists (412 entries); Live's Program folder holds nothing named WebView2. |
| — | Set save/reopen: restores ≥ 1, failures 0 | 13 | **Pass** (2026-10-26). Set with two Puncher copies saved, Live quit and reopened, set opened: both reports show `stateRestores: 1`, `stateRestoreFailures: 0`, empty `stateError`. |
| S1 | Reopened with the editor never opened: report shows the restore; B plays as before saving; edits there when the editor opens | 13 | **Pass, partly** (2026-10-26). After changing the scale to A minor and the tempo to 121 and closing the editor, saving, quitting and reopening: `stateRestores: 1`, failures 0, `editorOpens: 0`, and notes played (`notesOn` 167 in 4 s) before the editor was opened. Opening it then showed A minor at 121 BPM. Not checked: B playing the same notes as before saving. |
| S2 | Live device preset: inserted on a new track it brings the patch; loaded while playing, no stuck notes | 13 | awaiting user pass |
| S3 | Duplicated track: same patch, edits stay apart | 13 | **Pass** (2026-10-26). Ctrl+D on the Puncher track: the copy (instance 3) reported `stateRestores: 1` and opened on the same A minor patch. Switching the copy to C major left the original on A minor. |
| S4 | Corrupt chunk: no crash, fresh state, failure and `stateError` in the report | 13 | **Pass** (2026-10-26). Two hex digits changed in the middle of the first Puncher's `<ProcessorState>` (script, in a copy of the S1 set). Live opened it with no crash; that copy reported `stateRestoreFailures: 1`, `stateError: the state is corrupt (checksum mismatch)`, `stateRestores: 0`, and kept processing. The other two copies restored normally. |
| L9 E1 | React editor loads from the bundle with the network off | 14 | awaiting user pass |
| L9 E2 | Focus: Tab moves a visible focus ring; focus returns after clicking the host | 14 | awaiting user pass |
| L9 E3 | Keys the host takes from the editor (name field, Space, Delete, arrows, undo) | 14 | awaiting user pass |
| L9 E4 | Resize: window resizes and the layout reflows | 14 | **Pass** (2026-10-26). Live lets you drag the window's corner. Shrunk to about 500 px wide, the editor switches to its phone layout (Grid/Step tabs); enlarged, it returns to the full layout, nothing cut off. Finding: the editor doesn't remember its size. Closed and reopened, it comes back at the default 1024×720 (its content scrolls). |
| L9 E5 | 150 % DPI: crisp, right size, clicks on target | 14 | awaiting user pass |
| L9 E6 | Close/reopen keeps edits; 10 quick cycles while playing don't interrupt notes | 14 | **Pass, partly** (2026-10-26). 6 quick close/open cycles while playing: `editorOpens` 1 → 7, notes kept flowing, with `lateEvents`, `overloadBlocks`, `forcedNoteOffs` and `engineErrors` all 0. Edits (tempo, scale) were still there after reopening. Not checked: listening to B for stutter. |
| L9 E7 | Two instances: edits stay in their own editor | 14 | **Pass** (2026-10-26). A second Puncher on a new MIDI track (instance 2, its own report). Switching its scale to E phrygian left the first copy on C major. Live shows one plug-in window at a time, so the first click on the other device's window button can close it instead of switching. |
| L6 T1 | Start/stop: plays from the host's start, silent and no hanging note on stop, same notes each take; nothing sequenced while stopped | 15 | **Pass, partly** (2026-10-26, by computer control). Three play/stop takes of about 2 bars: each take sent 74-75 note-ons, and after every stop `notesOn` = `notesOff` with `forcedNoteOffs: 0` (nothing left sounding). While stopped, `callsStopped` kept rising and `notesOn` stayed put (nothing sequenced). Not checked: listening to B, or comparing recorded takes note by note. |
| L7 T2 | Loop brace: every pass the same, no hanging note at the wrap; `loopWraps` or `seeks` (does Live report the cycle?) | 15 | **Pass, partly** (2026-10-26). With Live's loop on (bars 3-7), the flags add `kCycleActive`. Live wraps on a block boundary, so the plug-in counts each pass in `loopJumps` (4 in 23 s at 8 s a pass), not `loopWraps`; `seeks` stayed 0, `forcedNoteOffs` 0. `orphanNoteOffs` rose to 14: engine note-offs for notes the wrap had already released, which are counted and not sent. Not checked: every pass identical note by note. |
| L7 T3 | Tempo automation: notes follow a 90 → 140 ramp, none doubled or missing, no seeks | 15 | awaiting user pass |
| L7 T4 | Time-signature change (7/8 at bar 3): pattern carries on, no restart or gap | 15 | awaiting user pass |
| L7 T5 | Playhead jumps (click, locator, scrub): no hanging note, restarts where it lands | 15 | **Pass** (2026-10-26). In Arrangement view, while playing, three clicks in the scrub strip (bars 9, 33, 17): `seeks` 0 → 3, one per jump, and `ppq` landed where clicked. `notesOn` = `notesOff` after stop, `forcedNoteOffs: 0`. (Clicks on the bar-number row itself don't move the playhead in Live 11; the strip just below does.) |
| L8 T6 | Export (offline): same notes as a real-time recording; `offline` = 1 | 15 | **Dropped** (2026-11-12): Live's offline export and freeze aren't claimed or tested (HOST-MATRIX.md, "Cut from the old matrix"). |
| L8 T7 | Freeze: B gets the same notes from the frozen track | 15 | **Dropped** (2026-11-12): Live's offline export and freeze aren't claimed or tested (HOST-MATRIX.md, "Cut from the old matrix"). |
| L3 R1 | Two-track routing with the real sequencer: B gets the pattern on channels 1–4 | 16 | **Pass, partly** (2026-10-26). Track B with MIDI From = the Puncher track and the plug-in, armed: it recorded the default pattern (157 notes in about 4 bars, 20 pitches from 36 to 79, on the 16th grid). Channels can't be checked from the clip, because Live merges them. No MIDI monitor was used. |
| L5 R2 | Per-channel split: can track C/D take one channel of A's output? | 16 | **Answered** (2026-10-26): no. Track B's lower MIDI From chooser offers Pre FX, Post FX and the plug-in, with no channel choice. The fallback is one multitimbral synth on B, or a channel filter per track (PLAN.md open decision). |
| — R3 | Recording track A's clip (notes only; CC input is not supported in this build) into the pattern; stopped and playing; undo | 16 | awaiting user pass |
| — R4 | Recording the plug-in's output onto B: matches R1, no hanging notes | 16 | **Fail, minor** (2026-10-26). The recorded clip has 4 zero-length notes out of 157, all MIDI 67, each where one 67 ends and another starts on the same beat (e.g. 1.0-1.25, then 1.25). The plug-in's per-channel dedupe saw no retrigger (`retriggers: 0`), so this is most likely two channels' note-on and note-off at the same sample, which Live merges. #455. No hanging notes: `notesOn` = `notesOff` after stop. |
| L6 R5 | Audition while stopped: plays the step, cut by another step and by start | 16 | **Pass, partly** (2026-10-26). With the transport stopped, the editor's Step (audition) button sent the step's notes: `auditionsStarted`/`auditionsEnded` 0 → 1, `notesOn` +32 with matching note-offs, `auditionsRefused: 0`. Auditioning a second step and starting Live mid-audition left `notesOn` = `notesOff` and `forcedNoteOffs: 0`. Not checked: hearing B. |
| — R6 | Panic: note-offs, then CC 123 per used channel; silent until restart | 16 | **Can't run** (2026-10-26): the plug-in editor has no panic control. The bridge accepts `{type: "panic"}` (`BridgePlayer.panic`), but no component calls it. Added to the #451 lane: put a Panic button where the unsupported Stop is. |
| L4 R7 | CC numbers arriving on B vs `ccNumbersSent`; other message types arriving | 16 | awaiting user pass |
| — R8 | Recording with the editor closed: lands on reopen; saved before reopening, the take is lost (known limit) | 16 | awaiting user pass |
| — R9 | Dragging a step out of the editor onto a clip slot (#450, PR #452) | 16 | **Pass** (2026-10-27, local test build of #449 + #452 + #453 + #456 at 9488ae5). The step drops as a MIDI clip and works. Finding: it came in with one track per voice; the user wants all voices on one track by default, so the export layout's default becomes combined in #452. |
| — A1 | Audition heard on A's own output through the built-in sound, soon after the click; B silent (#466) | 19 | awaiting user pass |
| — A2 | A voice's instrument picked in the editor is heard, and survives save and reopen | 19 | awaiting user pass |
| — A3 | Another audition, All notes off, transport start, editor close and bypass cut the sound with no click | 19 | awaiting user pass |
| — A4 | Send auditions as MIDI: on, A and B both play; the setting survives save and reopen | 19 | awaiting user pass |
| — A5 | While the built-in sound loads, an audition is MIDI on B | 19 | awaiting user pass |
| — R10 | The piano roll's playhead crosses the step as the host plays it (#458, PR #460) | 16 | **Pass** (2026-10-27, build 15735f7, vst3/release-candidate). The playhead moves across each step while Live plays. The earlier "no playhead" was the 08:10 build (43901917), made before #460; the install of 15735f7 hadn't run while Live was open. |
| — P1 | Configure list: the ten parameters with their names and ranges, nothing else | 17 | **Pass** (2026-10-26). Live's device panel shows exactly Hold, Sync, Flip, Transpose, Mute 1-4, Solo and Accent (default "20 vel"), matching plugin/README.md. Ranges not opened one by one. |
| — P2 | Automation lanes record from editor gestures; undo removes a move | 17 | awaiting user pass |
| — P3 | Automation plays back (editor follows, no echo); a mute gap inside a beat | 17 | awaiting user pass |
| — P4 | Automation and values survive save/reopen | 17 | awaiting user pass |
| — P5 | Automation plays with the editor closed | 17 | awaiting user pass |
| L8 P6 | Offline export/freeze follows the automation as real time does | 17 | **Dropped** (2026-11-12): Live's offline export and freeze aren't claimed or tested (HOST-MATRIX.md, "Cut from the old matrix"). |

## Host report

Paste `%LOCALAPPDATA%\Puncher\dev\host-report.txt` from step 8 here.

First reading, 2026-10-26: silent-out experiment build, playing, loop off,
no clip on the Puncher track, editor opened once. Read the report in a
PowerShell window you open yourself: a shell started from the Claude
desktop app sees a private copy of `AppData\Local`, not Live's files.

```
Puncher (dev) host report, instance 1 (#422; plugin/qualification/)
build: 7b8877608fe1 EXPERIMENT-silent-stereo-out
audioOutputs: 2
host: Ableton Live 11.3.43
sampleRate: 48000
blockSize: 128
maxBlockSize: 128
processCalls: 3338304
callsPlaying: 1022640
callsStopped: 2315664
callsNoContext: 0
callsZeroFrames: 0
flagsLatest: kPlaying kProjectTimeMusicValid kBarPositionValid kCycleValid kTempoValid kTimeSigValid
flagsSeen: kPlaying kProjectTimeMusicValid kBarPositionValid kCycleValid kTempoValid kTimeSigValid
tempo: 120.000
timeSig: 4/4
ppq: 5429.760
bar: 5428.000
cycle: 8.000..24.000
projectTimeSamples: 130314240
notesOn: 45939
notesOff: 45937
ccs: 0
pitchBends: 0
aftertouches: 0
midiIn: 0
skippedSteps: 0
editorOpens: 1
stateSaves: 2
stateRestores: 0
stateRestoreFailures: 0
stateError:
webviewUserData: C:\Users\sedwa\AppData\Local\Puncher\dev\WebView2
report: C:\Users\sedwa\AppData\Local\Puncher\dev\host-report-silent-out.txt
offline: 0
engineStarts: 2
restartsUnseeded: 0
transportStops: 1
seeks: 0
loopWraps: 0
loopJumps: 0
prerollBlocks: 0
tempoMissingBlocks: 0
derivedPositionBlocks: 0
overloadBlocks: 0
lateEvents: 0
forcedNoteOffs: 0
engineErrors: 0
ccNumbersSent:
allNotesOffSent: 0
dedupedNoteOns: 0
retriggers: 0
orphanNoteOffs: 0
filteredEvents: 0
inputNotes: 0
inputCCs: 0
inputIgnored: 0
inputOverflow: 0
inputDiscarded: 0
inputUndelivered: 0
auditionsStarted: 0
auditionsRefused: 0
auditionsEnded: 0
paramChanges: 0
paramSplits: 0
paramLate: 0
hostGestures: 0
```

## Bypass and unload (#431)

From the 2026-10-26 pass. B4 is now check 17 in [HOST-MATRIX.md](../HOST-MATRIX.md).

| # | Check | Result |
| --- | --- | --- |
| E8 | Dragging and resizing the editor while playing: B keeps time | **Pass, partly** (2026-10-26). Dragging the editor window around and resizing it while playing: `lateEvents`, `overloadBlocks` and `seeks` stayed 0. Not checked by ear. |
| B1 | Device off mid-note and back on: nothing stuck on B, resumes in time, forcedNoteOffs 0 | **Pass, partly** (2026-10-26). Device off while playing: Live stops calling the plug-in (`processCalls` frozen), and 2 notes were left without note-offs from the plug-in (Live's job, as documented). Back on: processing resumed, one restart, `forcedNoteOffs: 0`, on/off counts back in balance. Not checked by ear whether B's held note stopped. |
| B2 | Device deleted while playing, then undo: no crash, nothing stuck, same pattern | **Pass, partly** (2026-10-26). Deleted the Puncher device on track 2 while playing, then Ctrl+Z: no crash; the restored copy started afresh (its report restarted from 0) with `stateRestores: 1`, failures 0, and played on (`notesOn` 387, `forcedNoteOffs: 0`). Not checked by ear whether B had a stuck note. |
| B3 | Set closed and reopened 3 times: state back, no crash, memory not climbing | **Pass** (2026-10-26). The 3-copy set (one with damaged state) saved and reopened 3 times: no crash; after each reopen the copies restored (`stateRestores: 1`, failures 0 for the good ones). Live's private memory: 947 MB before, then 949 and 956 MB. Editors weren't opened in between. |
| B4 | Eight instances for 5 minutes: no dropout or stuck note; CPU meter | awaiting user pass |

## Choosing a voice from another track (MIDI From)

| # | Check | Result |
| --- | --- | --- |
| Port test | Five event output ports ("Puncher All", "Puncher Voice 1" to "4", branch `vst3/port-test`, build 693884406fc8) appear in the second MIDI From menu | **Fail** (2026-11-05, Live 11.3.43). The menu lists only "Puncher (dev)". The report shows Live was offered the ports and used one: `eventOutputBuses: 5`; `eventBus0` active, 82346 events; `eventBus1` to `eventBus4` never activated, 0 events. The ports weren't merged into the stream; they were left unused. Not merged. |
| Channel filter | A track set to Ch. 4 gets only voice 4 | **Fail** (2026-11-05). All voices still arrived. With a track chosen in MIDI From, the second menu names the device and offers no channel; the channel menu belongs to All Ins, which is external ports. Puncher can't change this. |
| Virtual ports | One Puncher opens OS virtual MIDI ports ("Puncher All", "Puncher Voice 1" to "4") through teVirtualMIDI (evaluation only, branch `vst3/virtual-ports-test`, `8e741d80`), and each appears by name in MIDI From and carries its voices | **Fail** (2026-11-06, Live 11.3.43, Windows build 26300). Dropped, not merged. **Names (the failure):** WinMM lists "Puncher Voice 1", but Live shows every port on that driver as "MIDI-out (Port N)", and N follows the order ports appeared, so it can change on a reload. Live stores Track and Remote by that name. This isn't specific to Puncher: Windows has `MIDI-out`, `MSI`, `loopMIDI Out` and `loopMIDI In` as ports of one teVirtualMIDI device, and Live's log shows "MIDI-out (Port 2)" from 2026-08-06 and last shows `MSI` on 2026-02-17. **Delivery (not settled):** with Live open, no sound on Port 5 under Puncher's play or Live's play, and a reader got 0 events on all five ports during Puncher's play. That doesn't show the route can't carry MIDI, because delivery failed the same way without Puncher's code: web Puncher to `loopMIDI In` reached neither Live nor another web app while loopMIDI's counter climbed. Restarting `midisrv` brought it back for the web app with Live closed, and it stopped again once Live and UBridge were open. A separate WinMM process could still reach Live on that port. Web Puncher then started reaching Live with nothing restarted, and kept going after that process closed. Cause not found, and Puncher's ports haven't been retried since. **Exit:** a process using WinMM can stick unkillably on exit when ports change (3 of 13 runs in the closest setup), so a host might hang on quit; not seen in Live itself. Timing wasn't the problem: about 1.5 ms latency and 1.3 ms worst variation in the two paced runs, outside Live. |

To get one voice on a track in Live 11, use voice ports (README, "Voice ports", #516).

## Decisions

| Decision | Answer |
| --- | --- |
| Silent stereo output (L1) | Decided: every build has one, always silent (#449). The zero-bus build failed L1 in Live 11.3.43; see L1 and L1b. |
| Dev install location | awaiting user pass |
| Dev build identity (own class ID, chosen pending approval) | awaiting user decision |
