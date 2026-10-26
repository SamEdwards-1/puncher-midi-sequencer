# Ableton Live 11 Suite results (#422)

Steps are in [CHECKLIST.md](CHECKLIST.md). A row passes only on evidence
from the user's pass; replace "awaiting user pass" with the result and a
short note. Rerunning the pass means re-recording the versions.

## Versions

| Item | Value |
| --- | --- |
| Live edition | Suite (`E:\ProgramData\Ableton\Live 11 Suite\Program`) |
| Live build (Help › About Live) | 11.3.43 (from Live's Log.txt path; confirm in Help › About Live) |
| Windows | Windows 11 x64, build 26300 |
| Audio driver / sample rate / buffer | awaiting user pass |
| Plug-in build (editor › Build) | awaiting user pass |
| Install location used (per-user or system folder) | system folder, `C:\Program Files\Common Files\VST3` |

## Results

| # | Question | Step | Result |
| --- | --- | --- | --- |
| L1 | Live lists, loads and calls `process` on the zero-audio-bus build | 1, 3 | **Fail** (2026-10-25). Listed under Plug-Ins › VST3 › Puncher, but the device shows "This VST3 plug-in could not be opened". Live's Log.txt: `VST3: plugin processor successfully loaded`, then `error: VST3: No valid output bus could be found for input bus 0` and `VST3: Failed: Puncher (dev)`. Live 11 won't open an instrument with no audio output. |
| L1b | Experiment build (silent stereo out) behaves differently | 3b | **Pass** (2026-10-26). Live opens it and plays it when Play is pressed. Built from `vst3/release-candidate` with `pnpm vst3:build --experiment-silent-stereo-out`. Decision: one silent stereo output becomes the standard build. |
| L2 | Lands on a MIDI track as an instrument; clip MIDI reaches it ("MIDI received" rises) | 1, 2 | Partly checked (2026-10-26, silent-out build): Live shows it as an instrument on a MIDI track, not an effect. `midiIn` rising with a clip on track A: awaiting user pass. |
| L3 | Notes reach track B; recorded clip shows 60 64 67 72 | 4 | Notes reach track B (2026-10-26, silent-out build), with track B's MIDI From set to the Puncher track and the plug-in's name in the lower chooser. Live gives an instrument track no MIDI To; the receiving track pulls the MIDI. Recorded clip contents (60 64 67 72): awaiting user pass. |
| L4 | CC 1 reaches track B | 5 | awaiting user pass |
| L4 | CC 11 reaches track B | 5 | awaiting user pass |
| L4 | CC 74 reaches track B | 5 | awaiting user pass |
| L4 | CC 20 (undefined) reaches track B | 5 | awaiting user pass |
| L4 | Pitch bend reaches track B | 5 | awaiting user pass |
| L4 | Channel aftertouch reaches track B | 5 | awaiting user pass |
| L5 | Track B can take one channel; B1–B4 split by channel | 6 | awaiting user pass |
| L6 | `process` called while stopped; B plays the octave-lower figure | 7 | awaiting user pass |
| L7 | ProcessContext flags and fields (paste host report) | 8 | awaiting user pass |
| L7 | Loop: `kCycleActive` / cycle range reported | 8 | awaiting user pass |
| L7 | Tempo and time-signature changes followed | 8 | awaiting user pass |
| — | Notes on B with the editor never opened | 9 | awaiting user pass |
| — | Notes on B with the editor open | 9 | awaiting user pass |
| — | Notes on B with the editor closed | 9 | awaiting user pass |
| L8 | Track A frozen: B still receives / records | 10 | awaiting user pass |
| L8 | Export Audio/Video contains the figure at the right tempo | 10 | awaiting user pass |
| L9 | Keys reaching the typing box vs taken by Live | 11 | awaiting user pass |
| L9 | 150 % DPI with and without Auto-Scale Plug-In Window | 11 | awaiting user pass |
| L10 | WebView2 data in `%LOCALAPPDATA%\Puncher\dev\WebView2`, nothing beside Live's exe | 12 | awaiting user pass |
| — | Set save/reopen: restores ≥ 1, failures 0 | 13 | awaiting user pass |
| S1 | Reopened with the editor never opened: report shows the restore; B plays as before saving; edits there when the editor opens | 13 | awaiting user pass |
| S2 | Live device preset: inserted on a new track it brings the patch; loaded while playing, no stuck notes | 13 | awaiting user pass |
| S3 | Duplicated track: same patch, edits stay apart | 13 | awaiting user pass |
| S4 | Corrupt chunk: no crash, fresh state, failure and `stateError` in the report | 13 | awaiting user pass |
| L9 E1 | React editor loads from the bundle with the network off | 14 | awaiting user pass |
| L9 E2 | Focus: Tab moves a visible focus ring; focus returns after clicking the host | 14 | awaiting user pass |
| L9 E3 | Keys the host takes from the editor (name field, Space, Delete, arrows, undo) | 14 | awaiting user pass |
| L9 E4 | Resize: window resizes and the layout reflows | 14 | awaiting user pass |
| L9 E5 | 150 % DPI: crisp, right size, clicks on target | 14 | awaiting user pass |
| L9 E6 | Close/reopen keeps edits; 10 quick cycles while playing don't interrupt notes | 14 | awaiting user pass |
| L9 E7 | Two instances: edits stay in their own editor | 14 | awaiting user pass |
| L6 T1 | Start/stop: plays from the host's start, silent and no hanging note on stop, same notes each take; nothing sequenced while stopped | 15 | awaiting user pass |
| L7 T2 | Loop brace: every pass the same, no hanging note at the wrap; `loopWraps` or `seeks` (does Live report the cycle?) | 15 | awaiting user pass |
| L7 T3 | Tempo automation: notes follow a 90 → 140 ramp, none doubled or missing, no seeks | 15 | awaiting user pass |
| L7 T4 | Time-signature change (7/8 at bar 3): pattern carries on, no restart or gap | 15 | awaiting user pass |
| L7 T5 | Playhead jumps (click, locator, scrub): no hanging note, restarts where it lands | 15 | awaiting user pass |
| L8 T6 | Export (offline): same notes as a real-time recording; `offline` = 1 | 15 | awaiting user pass |
| L8 T7 | Freeze: B gets the same notes from the frozen track | 15 | awaiting user pass |
| L3 R1 | Two-track routing with the real sequencer: B gets the pattern on channels 1–4 | 16 | awaiting user pass |
| L5 R2 | Per-channel split: can track C/D take one channel of A's output? | 16 | awaiting user pass |
| — R3 | Recording track A's clip (notes only; CC input is not supported in this build) into the pattern; stopped and playing; undo | 16 | awaiting user pass |
| — R4 | Recording the plug-in's output onto B: matches R1, no hanging notes | 16 | awaiting user pass |
| L6 R5 | Audition while stopped: plays the step, cut by another step and by start | 16 | awaiting user pass |
| — R6 | Panic: note-offs, then CC 123 per used channel; silent until restart | 16 | awaiting user pass |
| L4 R7 | CC numbers arriving on B vs `ccNumbersSent`; other message types arriving | 16 | awaiting user pass |
| — R8 | Recording with the editor closed: lands on reopen; saved before reopening, the take is lost (known limit) | 16 | awaiting user pass |
| — P1 | Configure list: the ten parameters with their names and ranges, nothing else | 17 | awaiting user pass |
| — P2 | Automation lanes record from editor gestures; undo removes a move | 17 | awaiting user pass |
| — P3 | Automation plays back (editor follows, no echo); a mute gap inside a beat | 17 | awaiting user pass |
| — P4 | Automation and values survive save/reopen | 17 | awaiting user pass |
| — P5 | Automation plays with the editor closed | 17 | awaiting user pass |
| L8 P6 | Offline export/freeze follows the automation as real time does | 17 | awaiting user pass |

## Host report

Paste `%LOCALAPPDATA%\Puncher\dev\host-report.txt` from step 8 here.

```
awaiting user pass
```

## Bypass and unload (#431)

Steps: [HOST-MATRIX.md](../HOST-MATRIX.md), B1-B4 (Live). E8 (checklist §14.8) also belongs here until the table above has a line for it.

| # | Check | Result |
| --- | --- | --- |
| E8 | Dragging and resizing the editor while playing: B keeps time | awaiting user pass |
| B1 | Device off mid-note and back on: nothing stuck on B, resumes in time, forcedNoteOffs 0 | awaiting user pass |
| B2 | Device deleted while playing, then undo: no crash, nothing stuck, same pattern | awaiting user pass |
| B3 | Set closed and reopened 3 times: state back, no crash, memory not climbing | awaiting user pass |
| B4 | Eight instances for 5 minutes: no dropout or stuck note; CPU meter | awaiting user pass |

## Decisions

| Decision | Answer |
| --- | --- |
| Silent stereo output (L1) | Decided: every build has one, always silent (#449). The zero-bus build failed L1 in Live 11.3.43; see L1 and L1b. |
| Dev install location | awaiting user pass |
| Dev build identity (own class ID, chosen pending approval) | awaiting user decision |
