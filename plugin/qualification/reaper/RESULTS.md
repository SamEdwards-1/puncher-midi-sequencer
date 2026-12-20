# REAPER results (#422)

Steps are in [CHECKLIST.md](CHECKLIST.md). Replace "awaiting user pass" with
the result and a short note. A REAPER pass is diagnostic; release support is
decided by the Live 11 results.

## Versions

| Item | Value |
| --- | --- |
| REAPER (Help › About REAPER) | awaiting user pass (file version 7.83, x64, `E:\Program Files\REAPER (x64)`) |
| Windows | Windows 11 x64, build 26300 |
| Audio device / sample rate / block size | awaiting user pass |
| Plug-in build (editor › Build) | awaiting user pass |
| VST path used (per-user folder / build output) | awaiting user pass |

## Results

| # | Question | Step | Result |
| --- | --- | --- | --- |
| L1 | REAPER lists, loads and calls `process` on the build with one silent stereo output | 1, 3 | awaiting user pass |
| L2 | Listed as an instrument (VST3i); clip/keyboard MIDI reaches it | 1, 2 | awaiting user pass |
| L3 | Notes reach track 2; capture shows 60 64 67 72 on channels 1–4 | 4 | awaiting user pass |
| L4 | CC 1 in the capture | 5 | awaiting user pass |
| L4 | CC 11 in the capture | 5 | awaiting user pass |
| L4 | CC 74 in the capture | 5 | awaiting user pass |
| L4 | CC 20 (undefined) in the capture | 5 | awaiting user pass |
| L4 | Pitch bend in the capture | 5 | awaiting user pass |
| L4 | Channel aftertouch in the capture | 5 | awaiting user pass |
| L5 | Per-channel sends split the voices | 6 | awaiting user pass |
| L6 | `process` called while stopped; track 2 plays the octave-lower figure | 7 | awaiting user pass |
| L7 | ProcessContext flags and fields (paste host report) | 8 | awaiting user pass |
| L7 | Loop (Repeat) reported as `kCycleActive` / cycle range | 8 | awaiting user pass |
| L7 | Tempo and time-signature changes followed | 8 | awaiting user pass |
| — | Notes with the editor never opened / open / closed | 9 | awaiting user pass |
| L8 | Full-speed offline render contains the figure at the right tempo | 10 | awaiting user pass |
| L9 | Keys reaching the typing box; DPI | 11 | awaiting user pass |
| L10 | WebView2 data in `%LOCALAPPDATA%\Puncher\dev\WebView2`, nothing beside reaper.exe | 12 | awaiting user pass |
| — | Project save/reopen: restores ≥ 1, failures 0 | 13 | awaiting user pass |
| S1 | Reopened with the FX window never opened: report shows the restore; track 2 plays as before; edits there when opened | 13 | awaiting user pass |
| S2 | FX preset on a new track brings the patch; loaded while playing, no stuck notes | 13 | awaiting user pass |
| S3 | Duplicated track: same patch, edits stay apart | 13 | awaiting user pass |
| S4 | Corrupt chunk: no crash, fresh state, failure and `stateError` in the report | 13 | awaiting user pass |
| L9 E1 | React editor loads from the bundle with the network off | 14 | awaiting user pass |
| L9 E2 | Focus: Tab moves a visible focus ring; focus returns after clicking the host | 14 | awaiting user pass |
| L9 E3 | Keys the host takes from the editor (name field, Space, Delete, arrows, undo) | 14 | awaiting user pass |
| L9 E4 | Resize: window resizes and the layout reflows | 14 | awaiting user pass |
| L9 E5 | 150 % DPI: crisp, right size, clicks on target | 14 | awaiting user pass |
| L9 E6 | Close/reopen keeps edits; 10 quick cycles while playing don't interrupt notes | 14 | awaiting user pass |
| L9 E7 | Two instances: edits stay in their own editor | 14 | awaiting user pass |
| L6 T1 | Start/stop: same notes each take, no hanging note, nothing while stopped | 15 | awaiting user pass |
| L7 T2 | Repeat loop: every pass the same, no hanging note; `loopWraps` or `seeks` | 15 | awaiting user pass |
| L7 T3 | Tempo envelope ramp: notes follow, none doubled or missing, no seeks | 15 | awaiting user pass |
| L7 T4 | Time-signature change: no restart or gap | 15 | awaiting user pass |
| L7 T5 | Playhead jumps: no hanging note, restarts where it lands | 15 | awaiting user pass |
| L8 T6 | Full-speed offline render: same notes as real time; `offline` = 1 | 15 | awaiting user pass |
| L8 T7 | Freeze / apply FX as MIDI take: notes match T1 | 15 | awaiting user pass |
| L3 R1 | Two-track routing with the real sequencer: track 2 gets the pattern on channels 1–4 | 16 | awaiting user pass |
| L5 R2 | Per-channel sends: tracks 3/4 get only their voice | 16 | awaiting user pass |
| — R3 | Recording track 1's item (notes only; CC input is not supported in this build) into the pattern; stopped and playing; undo | 16 | awaiting user pass |
| — R4 | Recording the plug-in's output (Record: output MIDI): matches R1 | 16 | awaiting user pass |
| L6 R5 | Audition while stopped: plays the step, cut by another step and by play | 16 | awaiting user pass |
| — R6 | Panic: note-offs, then CC 123 per used channel; silent until restart | 16 | awaiting user pass |
| L4 R7 | CC numbers in the log vs `ccNumbersSent`; other message types | 16 | awaiting user pass |
| — R8 | Recording with the editor closed: lands on reopen; saved before reopening, the take is lost (known limit) | 16 | awaiting user pass |
| — P1 | Parameter list (envelope chooser): the ten parameters with their names and ranges, nothing else | 17 | awaiting user pass |
| — P2 | Envelopes record from editor gestures (Write/Touch/Latch); undo removes a move | 17 | awaiting user pass |
| — P3 | Envelopes play back (editor follows, no echo); a mute gap inside a beat | 17 | awaiting user pass |
| — P4 | Envelopes and values survive save/reopen | 17 | awaiting user pass |
| — P5 | Envelopes play with the editor closed | 17 | awaiting user pass |
| L8 P6 | Offline render follows the envelopes as real time does | 17 | awaiting user pass |

## Bypass and unload (#431)

Steps: [CHECKLIST.md](CHECKLIST.md). REAPER is no longer part of a pass (HOST-MATRIX.md, "Cut from the old matrix"); these rows stay for diagnosis.

| # | Check | Result |
| --- | --- | --- |
| B1 | FX bypassed mid-note and back: nothing stuck on track 2, resumes in time, forcedNoteOffs 0 | awaiting user pass |
| B2 | FX removed while playing, then undo: no crash, nothing stuck, same pattern | awaiting user pass |
| B3 | Project closed and reopened 3 times (say which unload setting): state back, no crash, memory not climbing | awaiting user pass |
| B4 | Eight instances for 5 minutes: no dropout or stuck note; Performance Meter | awaiting user pass |

## Host report

```
awaiting user pass
```
