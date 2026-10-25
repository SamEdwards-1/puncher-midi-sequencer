# Host qualification matrix (one sitting)

One ordered pass over every host row that is not yet passed: Ableton Live 11
Suite, REAPER, and the clean-machine package. It only reorders and condenses
the steps in [live11/CHECKLIST.md](live11/CHECKLIST.md),
[reaper/CHECKLIST.md](reaper/CHECKLIST.md) and `packaging/CHECKLIST.md` on
`vst3/432-ci-packaging` (#432, not merged yet). Agents never launch or drive
a DAW: every result comes from the user's pass. This matrix makes no host
claims, and every row's status is **awaiting user pass**. Results still go in
[live11/RESULTS.md](live11/RESULTS.md), [reaper/RESULTS.md](reaper/RESULTS.md)
and `packaging/RESULTS.md` once #432 lands; row IDs below are the ones those
files use, so notes copy straight back. Agent-measured parity and budgets,
for context only: [budgets.md](budgets.md).

**CC input is not supported in this build (user decision pending).**
`VST3_NUM_CC_CHANS=0`, so a DAW sends the plug-in no CC, pitch-bend or
aftertouch. Only notes come in (all 16 channels). It is not a row. CC
*output* from the plug-in to track B (L4, R7) is tested.

## Before you start

Build (no admin), then install one way. Close Live and REAPER first; both
lock a loaded plug-in DLL.

```powershell
pnpm vst3:build
powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1            # A. per-user, no admin
powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Target System   # B. system, admin shell
```

REAPER only, option C: no copy; add the build output folder to REAPER's VST
paths (REAPER gate L1). The L1 experiment bundle is only for Live L1b (below).

**Launch modes.** The env var must be set in the PowerShell window you start
the host from. Remove it between modes: `Remove-Item Env:PUNCHER_TEST_GENERATOR`.

| Mode | Set before starting the host | Used for |
| --- | --- | --- |
| G | `$env:PUNCHER_TEST_GENERATOR = "1"` | gates, L5-L8, editor-state, L8 (built-in test figure) |
| N | neither | S, E, T, R, P rows, L9, L10, save/reopen (real sequencer, React editor) |
| P | `$env:PUNCHER_STATUS_PAGE = "1"` | only if E1 fails (the React editor doesn't show): L9 on the diagnostic status page instead |

In mode G the editor's first open hands over from the figure to the engine.
Where a step needs the editor to read a counter, re-add the plug-in (delete,
drag again, do not open it) before the next row that wants it unopened.
Where the report file has the field, read that instead (it updates with no
editor): `Get-ChildItem $env:LOCALAPPDATA\Puncher\dev\host-report*.txt | Sort-Object LastWriteTime | Select-Object -Last 1 | Get-Content`

**Record first** (also goes in the Versions table of each RESULTS.md):

| Item | Value |
| --- | --- |
| Live version and edition (Help › About Live) | |
| REAPER version (Help › About REAPER) | |
| Windows version (`winver`) | |
| Plug-in build commit (editor › Build, or the host report header) | |
| Audio device / driver | |
| Sample rate / buffer size (Live Preferences › Audio; REAPER Preferences › Audio › Device) | |
| Install used (A per-user / B system / C REAPER build folder) | |

Keep evidence small: host report text, short notes, a few compressed
screenshots.

---

## Part 1. Gates, Live first

L1-L3 are stop gates: if one fails, stop the pass, record what you saw, and
report. L4 is measured here, before anything relies on CCs, but never stops
the pass (PLAN.md: L4 measures which CCs survive; the fallback is an open
decision, not a fix).

### Live setup (not a row)
- Source: live11 §0, §1, §2. Start Live in mode G. **Options › Preferences › Plug-Ins**: A, turn on **Use VST3 Plug-in Custom Folder**, **Browse** to `%LOCALAPPDATA%\Programs\Common\VST3`; B, turn on **Use VST3 Plug-in System Folders**. **Rescan** (Alt+click forces a full rescan).
- New Set. Rename MIDI track 1 **Puncher** (track A) and track 2 **Keys** (track B). Drag **Puncher (dev)** onto A. On B: **MIDI From** = `1-Puncher`, pick **Puncher (dev)** in the chooser below, **Monitor** = **In**; load Operator or Wavetable on B.

### L1 (Live) - zero audio buses: lists, loads, `process` runs. Source: live11 §1, §3, §3b. Status: awaiting user pass
- Steps: browser **Plug-Ins › VST3**: look for **Puncher › Puncher (dev)** (note any scan error in the status bar). Start the transport. Open the editor (spanner icon on the device title bar).
- Expect: listed; **process() calls › Total** keeps rising; **Audio outputs** reads `0 (no audio buses)`; track A's audio meter stays empty.
- Record: listed yes/no, scan error, Total rising yes/no, Audio outputs text.
- L1b (only if L1 failed, or to confirm a difference): `pnpm vst3:build --experiment-silent-stereo-out`, then `powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Variant experiment-silent-stereo-out`, rescan. Put **Puncher (dev) EXPERIMENT silent out** on new MIDI track C, route a track D from it like B. Record whether C is processed and D gets notes while A/B do not. Delete `PuncherDevSilentOut.vst3` afterwards. Status: awaiting user pass (only if run).
- **STOP: if L1 fails (not listed, will not load, or Total stays 0), stop the pass, run L1b, record both, and report. Every later row depends on it.**

### L2 (Live) - instrument on a MIDI track; clip MIDI reaches it. Source: live11 §1, §2. Status: awaiting user pass
- Steps: confirm A accepted the drag. Put a short MIDI clip with a few notes on A and play it (or arm A and play a keyboard). Open the editor.
- Expect: Live accepts it on a MIDI track and shows it as an instrument device (no "wrong track type", no effect-slot behaviour); **MIDI received** counts up.
- Record: accepted yes/no, device type shown, MIDI received rising yes/no, what B's chooser offered.
- **STOP: if Live will not take it as an instrument or no clip MIDI arrives, stop, record, report.**

### L3 (Live) - notes reach track B. Source: live11 §4. Status: awaiting user pass
- Steps: use a plug-in whose editor was never opened. Play: B should repeat C4 E4 G4 C5, one note per eighth. Arm B, record 4 bars into a new clip, stop, open the clip.
- Expect: notes 60 64 67 72 repeating, each half an eighth long.
- Record: yes/no, missing or stuck notes.
- **STOP: if B gets no notes or the clip is wrong, stop, record, report.**

### L4 (Live) - CC numbers and message types reach track B. Source: live11 §5. Six rows, each: awaiting user pass
- Rows: L4 CC 1 (1 Modulation) · L4 CC 11 (11 Expression) · L4 CC 74 (74) · L4 CC 20 undefined (20) · L4 Pitch bend (Pitch Bend) · L4 Channel aftertouch (Channel Pressure).
- Steps: in the clip from L3: Clip View › **Envelopes**, device chooser **MIDI Ctrl**; select each controller above.
- Expect: each envelope holds recorded data (CCs: a stepped ramp 0 ... 112 repeating every 8 notes). An empty envelope means that message type did not arrive.
- Record: present/absent for each of the six; whether the pitch-bend wobble is audible on B live.
- **No stop.** Carry on whatever is absent. If a CC row (1, 11, 74, 20) is absent, R7 and the envelope rows later fail the same way: record them, and the CC fallback is decided afterwards (PLAN.md, Open decisions). The plug-in itself never sends pitch bend or aftertouch; those two rows only inform that decision.

## Part 1. Gates, REAPER

### REAPER setup (not a row)
- Source: reaper §0-§2. Start REAPER in mode G (confirm the version in **Help › About REAPER**). **Options › Preferences › Plug-ins › VST**: add one folder to **VST plug-in paths** (`;` separates entries): `%LOCALAPPDATA%\Programs\Common\VST3`, or `<repo>\plugin\build\default\out` (prefer the main checkout; a lane worktree path disappears on cleanup). **Re-scan** (**Clear cache/re-scan** after a rebuild).
- Track 1 "Puncher": Insert › Virtual instrument on new track › **VST3i: Puncher (dev) (Puncher)**; choose **No** when asked to build MIDI routing. Track 2 "Synth": new track, FX **VSTi: ReaSynth (Cockos)**. Track 1 **Route** › **Add new send...** › Track 2: Audio **None**, MIDI **All → All**.

### L1 (REAPER) - lists, loads, `process` runs. Source: reaper §1, §3. Status: awaiting user pass
- Steps: **View › FX browser**, look under **VST3i** / **Instruments** for **Puncher (dev) (Puncher)**. Start playback, open the plug-in's FX window.
- Expect: listed; **process() calls › Total** rises; **Audio outputs** `0 (no audio buses)`; track 1 meter empty.
- Record: listed, in which folders (instrument or effect), Total rising, Audio outputs text.
- **STOP: if it is not listed, will not load, or Total stays 0, stop, record, report.**

### L2 (REAPER) - listed as an instrument; keyboard/item MIDI reaches it. Source: reaper §1, §2. Status: awaiting user pass
- Steps: arm track 1 with input set to your MIDI keyboard (or put a MIDI item on track 1) and play; watch the editor.
- Expect: **MIDI received** rises.
- Record: instrument (VST3i) or effect listing; MIDI received rising yes/no.
- **STOP: if it is not an instrument or no MIDI arrives, stop, record, report.**

### L3 (REAPER) - notes reach track 2; capture shows them. Source: reaper §4. Status: awaiting user pass
- Steps: use a plug-in whose editor was never opened. Playback: ReaSynth plays the four-note figure. Right-click track 1's record-arm button › **Record: output › Record: output (MIDI)**, arm track 1, record 4 bars, stop. Open the item in the MIDI editor, **View › Color notes by › Channel**.
- Expect: notes 60 64 67 72 on channels 1-4.
- Record: yes/no, missing or stuck notes.
- **STOP: if track 2 gets no notes or the capture is wrong, stop, record, report.**

### L4 (REAPER) - CC numbers and message types in the capture. Source: reaper §5. Six rows, each: awaiting user pass
- Rows: L4 CC 1 · CC 11 · CC 74 · CC 20 (undefined) · Pitch bend · Channel aftertouch.
- Steps: in the captured item add CC lanes (click a lane's name) for **CC1**, **CC11**, **CC74**, **CC20**, **Pitch**, **Channel Pressure**.
- Expect: each holds data (CCs: a stepped ramp 0 ... 112 every 8 notes; pitch alternates up and down). An empty lane means that message type did not arrive.
- Record: present/absent for each of the six.
- **No stop**, as in Live L4: record what is absent and carry on.

---

## Part 2. Live, remaining rows

### Mode G (Live, `PUNCHER_TEST_GENERATOR=1`)

#### L5 - one channel per instrument. Source: live11 §6. Status: awaiting user pass
- Steps: on B look for a channel choice for the incoming MIDI (a third chooser, or channel entries in the lower **MIDI From** chooser). If offered, make tracks B1-B4, each **MIDI From** track A with channel 1, 2, 3, 4, own instrument, Monitor In.
- Expect: nothing assumed; if offered, B1 plays 60, B2 64, B3 67, B4 72 only.
- Record: exactly what Live offers; if not offered, say so.

#### L6 - `process` while stopped. Source: live11 §7. Status: awaiting user pass
- Steps: stop the transport (Stop again to return to start). B stays on Monitor In. Watch B's MIDI meter and the editor.
- Expect: question, not assumption: does B keep playing the figure an octave lower (C3 E3 G3 C4)? Do **Transport stopped** and **Notes on / off** keep rising?
- Record: yes/no for each.

#### L7 - ProcessContext fields (three rows: fields, loop, tempo/time signature). Source: live11 §8. Each: awaiting user pass
- Steps: (1) playing, loop off: read **Flags now**, **Flags ever seen**, tempo, time sig, PPQ, bar start. (2) Loop brace over bars 1-2, play two loops: **Flags now** should gain `kCycleActive`; read **Cycle (loop)**. (3) Set 97 BPM and 7/8. (4) Paste the host report: `Get-Content $env:LOCALAPPDATA\Puncher\dev\host-report.txt`.
- Record: the field values; whether `kCycleActive` appears; whether the fields follow tempo and time signature; the report text.

#### Editor never opened / open / closed (three rows, ID "-"). Source: live11 §9. Each: awaiting user pass
- Steps: delete the plug-in from A, drag it on again, do not open the editor, play. Then open the editor and play. Then close it and play. (Live may keep the deleted device for Undo, so the new one can write `host-report-2.txt`; read the newest.)
- Expect: report updates without the editor; question is whether B gets notes in each state.
- Record: B gets notes yes/no for never opened, open, closed.

#### L8 - freeze and export (two rows). Source: live11 §10. Each: awaiting user pass
- Steps: (1) right-click A › **Freeze Track**; play: does B still get notes? Arm B, record 2 bars: anything? Unfreeze. (2) **File › Export Audio/Video**, Rendered Track **Keys** (or Master), 4 bars, real-time off; listen.
- Record: B receives/records when A is frozen; the file contains the figure at the right tempo, yes/no.

### L9, L10 and set save/reopen (Live): answered in mode N

These three RESULTS.md rows were written for #422's status page; the React
editor rows answer them, so they need no restart into mode P.
- **L9 keys** = E3's result; **L9 DPI** = E5's result (copy them across). Only
  if E1 fails (no React editor), run them on the status page: start Live in
  mode P, click the **Typing test** box and type letters, numbers and Space;
  then at 150 % scaling reopen the editor with and without **Auto-Scale
  Plug-In Window**.
- **Set save/reopen** = S1's restores/failures (copy them across).
- **L10** runs after E7 (below).

### Mode N (Live, neither switch)

Build one pattern in the editor and keep it for T, R, P: voices 1-4 on MIDI channels 1-4, at least two voices playing notes, one step with a CC 1 envelope, one with CC 74, one with CC 20. Put a MIDI monitor (a Max for Live MIDI monitor, or any MIDI monitor VST) on B in front of the instrument. Read the host report after every row.

#### T1 - Start/stop (L6). Source: live11 §15.1. Status: awaiting user pass
- Steps: arm B. Play from bar 1 for 2 bars, stop mid-note; repeat 3 times.
- Expect: B plays the pattern from bar 1, silent at each stop with no hanging note, same notes at the same places each take; nothing sequenced while stopped.
- Record: **callsStopped** rising while stopped; notes per take.

#### T2 - Loop brace (L7). Source: live11 §15.2. Status: awaiting user pass
- Steps: loop bars 1-2, play four passes.
- Expect: every pass the same, no hanging note at the wrap.
- Record: **loopWraps** rising (Live reports the cycle) or **seeks** rising (it does not; notes at the wrap may then be up to one buffer late).

#### T3 - Tempo automation (L7). Source: live11 §15.3. Status: awaiting user pass
- Steps: draw a Song Tempo ramp 90 → 140 BPM over 4 bars (master track envelope), play.
- Expect: notes follow the tempo, none doubled or missing. Record: **seeks** (must not rise during the ramp).

#### T4 - Time-signature change (L7). Source: live11 §15.4. Status: awaiting user pass
- Steps: add a 7/8 marker at bar 3, play through it.
- Expect: pattern carries on, no restart or gap (sequencing counts quarter notes). Record: gap/restart yes/no.

#### T5 - Playhead jumps (L7). Source: live11 §15.5. Status: awaiting user pass
- Steps: while playing, click elsewhere in the arrangement, jump to a locator, scrub.
- Expect: no hanging note; the pattern restarts where the playhead lands. Record: **seeks** counts the jumps.

#### T6 - Export (L8). Source: live11 §15.6. Status: awaiting user pass
- Steps: **File › Export Audio/Video**, bars 1-5, real-time off, rendered track B; compare with a real-time recording of the same bars.
- Expect: the same notes. Record: **offline** was 1 during the export?

#### T7 - Freeze (L8). Source: live11 §15.7. Status: awaiting user pass
- Steps: freeze A and play; then arm B and record from the frozen A.
- Record: does B still get notes; do they match T1?

#### R1 - Two-track routing (L3). Source: live11 §16.1. Status: awaiting user pass
- Steps: play 4 bars; read the monitor. Arm B and record.
- Expect: monitor shows the notes on channels 1-4, B's instrument plays them, the clip holds them. Record: **notesOn** rising.

#### R2 - One channel per track (L5). Source: live11 §16.2. Status: awaiting user pass
- Steps: add tracks C and D, each **MIDI From** track A › Puncher. Can a track's lower chooser pick one channel (e.g. "Ch. 2")? If yes set C to channel 1, D to channel 2.
- Expect: if channels are offered, each gets only its voice. If not, record what Live offers and fall back to one multitimbral instrument or a channel filter on B.

#### R3 - Recording A's clip into a pattern (notes only). Source: live11 §16.3. Status: awaiting user pass
- Steps: put a MIDI clip with a few notes on A. In the editor press Record, play the clip with the transport running. Undo. Repeat with the transport stopped and a keyboard (computer or MIDI) into A.
- Expect: notes land in the record target steps; undo removes the take in one go.
- Record: **inputNotes** rising. CC input (the sweep, **inputCCs**) is not supported in this build (user decision pending) and is not tested here.

#### R4 - Recording the plug-in's output onto B. Source: live11 §16.4. Status: awaiting user pass
- Steps: arm B, record 4 bars while playing. Expect: same notes, channels and CC lanes as R1; no hanging notes at the clip end.

#### R5 - Audition while stopped (L6). Source: live11 §16.5. Status: awaiting user pass
- Steps: transport stopped, click a step's audition in the editor; click another step quickly; start the transport mid-audition.
- Expect: B plays the step once and stops at its end; the second click cuts the first; starting the transport stops it at once. If nothing sounds, Live does not call `process` while stopped (L6): record that.
- Record: **auditionsStarted** / **auditionsEnded**.

#### R6 - Panic. Source: live11 §16.6. Status: awaiting user pass
- Steps: while playing with a long note sounding, press the editor's panic.
- Expect: every note on B stops; the monitor shows note-offs, then All Notes Off (CC 123) on each channel the pattern used; silent until you start, seek or loop. Record: **allNotesOffSent**.

#### R7 - CC numbers and message types arriving on B (L4). Source: live11 §16.7. Status: awaiting user pass
- Steps: play the step with the CC 1, 74 and 20 envelopes; read the monitor.
- Expect: list which CC numbers B shows and compare with **ccNumbersSent**; list other message types besides notes and CCs (none are sent: no program, pitch bend or aftertouch). Do CCs arrive with values and channels unchanged?
- Record: both lists. Any CC fallback is a decision (PLAN.md, Open decisions), not a plug-in fix.

#### R8 - Recording with the editor closed (notes only). Source: live11 §16.8. Status: awaiting user pass
- Steps: press Record in the editor, close the plug-in window, play A's clip with the transport running, reopen the window. Then repeat, but save the set before reopening and reload it.
- Expect: first run, still recording and the notes land as in R3 (up to 2048 messages held while closed; more count as **inputOverflow**). Second run, the take is expected to be missing (README "Host MIDI"). Record both.

#### P1 - Configure list. Source: live11 §17.1. Status: awaiting user pass
- Steps: click the device's *Configure* button; touch each control in the editor (Hold, Sync, Flip, Transpose, four mutes, solo, accent in Settings).
- Expect: Hold, Sync, Flip, Transpose, Mute 1-4 (Off/On), Solo (Off, Voice 1-4), Accent (1-64 vel, default 20); nothing else, no "Bypass". Record: exactly what Live lists.

#### P2 - Recording automation from the editor. Source: live11 §17.2. Status: awaiting user pass
- Steps: Automation Arm, play, toggle Mute 2 and drag Accent in the editor; Ctrl+Z.
- Expect: lanes for both with the moves where made; **hostGestures** rises once per change; undo removes a move.

#### P3 - Playback. Source: live11 §17.3. Status: awaiting user pass
- Steps: play the recorded lanes with the editor open; draw a lane turning Mute 1 on and off within one beat.
- Expect: editor follows; voice 2 falls silent and returns per the lane; no new automation while not armed (**hostGestures** does not rise); notes inside the Mute 1 gap are muted.

#### P4 - Save and reopen. Source: live11 §17.4. Status: awaiting user pass
- Steps: save with parameters off defaults and lanes in place; close; reopen. Expect: values and lanes back; playback matches P3.

#### P5 - Editor closed. Source: live11 §17.5. Status: awaiting user pass
- Steps: close the plug-in window and play the lanes; reopen. Expect: B follows the lanes (mutes, accent); the window shows current values.

#### P6 - Offline export (L8). Source: live11 §17.6. Status: awaiting user pass
- Steps: Export Audio/Video (or freeze A) with lanes active. Expect: notes match a real-time recording of B over the same bars, muted gaps included; **offline** = 1. Record also **paramChanges**, **paramSplits**, **hostGestures** after P1-P6.

#### S1 - Reopen with the editor never opened. Source: live11 §13.3. Status: awaiting user pass
- Steps: in the editor change the tempo, three steps and a voice's rhythm (Presets), turn on Flip, close the editor; play and note what B plays. Save, close Live, reopen the set; do not open the editor. Read the host report. Play. Then open the editor.
- Expect: restores ≥ 1, failures 0, `stateError` empty; B plays what it did before saving (a restored set starts from its saved seed); the edits are in the editor. Record: which build you used.

#### S2 - Live device preset. Source: live11 §13.4. Status: awaiting user pass
- Steps: save a preset (save icon in the device title bar). Insert it on a new MIDI track (browser, User Library); open its editor. Load another Puncher preset onto that device while playing.
- Expect: same patch; no stuck notes on its track B.

#### S3 - Duplicated track. Source: live11 §13.5. Status: awaiting user pass
- Steps: Ctrl+D on the Puncher track. Expect: both play the same; an edit in one editor stays out of the other.

#### S4 - Corrupt chunk. Source: live11 §13.6. Status: awaiting user pass
- Steps: save a copy as `corrupt.als` (a gzip of XML: rename to `.gz`, unzip with 7-Zip), find the Puncher `<ProcessorState>` hex string, change two hex digits in the middle, zip back as `corrupt.als`, open it. Skip and say so if the hex is not found.
- Expect: no crash; the Puncher loads with a fresh state (default patch); the report shows a failure with a `stateError` (e.g. "checksum mismatch").

#### E1 - Offline load. Source: live11 §14.1. Status: awaiting user pass
- Steps: turn the network off first; open the editor. Expect: the React editor (step grid, voice lanes), not an error screen. Record: load time. Turn the network back on after.

#### E2 - Focus. Source: live11 §14.2. Status: awaiting user pass
- Steps: click a step, press Tab a few times; click Live's arrangement, then back into the editor.
- Expect: a focus ring moves through the controls and stays inside the editor. Record: does the editor get the keys again?

#### E3 - Keys Live takes. Source: live11 §14.3. Status: awaiting user pass
- Steps: with Live's computer MIDI keyboard on, then off, try in the editor: letters and digits in the patch name field, Space, Backspace/Delete, arrows, Enter/Escape in a dialog, Ctrl+Z / Ctrl+Shift+Z.
- Record: which reach the editor and which Live takes (each one Live takes needs an on-screen alternative).

#### E4 - Resize. Source: live11 §14.4. Status: awaiting user pass
- Steps: drag the window edge or corner smaller and larger. Expect: layout reflows (phone layout below ~640 px wide); nothing cut off or blank. Record: does Live allow resizing at all?

#### E5 - 150 % DPI. Source: live11 §14.5. Status: awaiting user pass
- Steps: at 150 % scaling open the editor with and without **Auto-Scale Plug-In Window**. Expect: text crisp, window the right size, clicks land at the pointer.

#### E6 - Close and reopen. Source: live11 §14.6. Status: awaiting user pass
- Steps: change tempo and a step, close and reopen the editor. Repeat while playing; open and close it 10 times quickly.
- Expect: edits still there; B's notes never stop or stutter.

#### E7 - Two instances. Source: live11 §14.7. Status: awaiting user pass
- Steps: add a second Puncher on another MIDI track, open both editors. Expect: an edit in one does not appear in the other.

#### L10 - WebView2 data folder. Source: live11 §12. Status: awaiting user pass
- Steps (the editor has been opened by now):
```powershell
Test-Path $env:LOCALAPPDATA\Puncher\dev\WebView2
Get-ChildItem "E:\ProgramData\Ableton\Live 11 Suite\Program" -Filter *WebView2*
```
- Expect: `True`, and nothing listed beside Live's exe. Record: both outputs.

#### E8 - Editor never in the timing path (RESULTS.md: "Bypass and unload" section). Source: live11 §14.8. Status: awaiting user pass
- Steps: while playing, drag the editor window around and resize it for 10 seconds. Expect: B's notes keep time.

#### B1-B4 - Bypass, unload and many instances (new in #431; RESULTS.md section "Bypass and unload"). Each: awaiting user pass
HostSmokeTest checks the plug-in's side of each (budgets.md, validator/default.txt). These rows ask what Live does.
- **B1 Device off while notes sound.** Steps: play a clip with long notes; click Puncher's device on/off button (Deactivate) mid-note; wait 2 bars; turn it on. Expect: no note keeps sounding on B after it is off or after it comes back; playback resumes in time. Record: whether B's held note stopped when you turned it off (Live's doing, not the plug-in's), and **forcedNoteOffs** in the host report (expect 0).
- **B2 Remove while playing.** Steps: play; delete the Puncher device (or its track); then undo. Expect: no crash; no note stuck on B; after undo it plays the same pattern again. Record: what B did, and the report's state lines after undo.
- **B3 Unload and reload.** Steps: save the set; close it (File › New Live Set); reopen the set; play. Repeat 3 times. Expect: the pattern and controls come back each time; no crash; Live's memory (Task Manager) does not climb per cycle. Record: memory before and after the 3 cycles.
- **B4 Eight instances.** Steps: eight MIDI tracks, each with Puncher playing a different pattern (the demo, or edits of it) into its own instrument track, at your normal buffer size, 5 minutes. Expect: no dropouts or stuck notes; Live's CPU meter barely moves for Puncher. Record: buffer size, sample rate, Live's CPU meter, any dropout.

---

## Part 3. REAPER, remaining rows

Same host report fields as Part 2. REAPER pass is diagnostic; release support is decided by Live.

### Mode G (REAPER, `PUNCHER_TEST_GENERATOR=1`)

#### L5 - one channel per instrument. Source: reaper §6. Status: awaiting user pass
- Steps: change the send's MIDI from **All → All** to **1 → All**; add sends to tracks 3 and 4 (each ReaSynth) with **2 → All** and **3 → All**.
- Record: does each track play only its own note (60, 64, 67)?

#### L6 - `process` while stopped. Source: reaper §7. Status: awaiting user pass
- Steps: stop playback. Does track 2 keep playing the figure an octave lower? If nothing sounds, enable record-arm monitoring on track 2 and retry, and note it. Watch **Transport stopped** and **Notes on / off** in the editor.

#### L7 - ProcessContext fields (three rows: fields, loop, tempo/time signature). Source: reaper §8. Each: awaiting user pass
- Steps: copy **Flags now / ever seen**, tempo, time sig, PPQ, bar start. Turn on **Repeat** with a 2-bar time selection, play two loops: record **Cycle (loop)** and whether `kCycleActive` appears. Change tempo to 97 and time signature to 7/8. Paste `Get-Content $env:LOCALAPPDATA\Puncher\dev\host-report.txt`.

#### Notes with editor never opened / open / closed (ID "-", one row). Source: reaper §9. Status: awaiting user pass
- Steps: remove and re-add the plug-in without opening its window, play (notes on track 2?); open the FX window, play; close it, play.

#### L8 - Offline render. Source: reaper §10. Status: awaiting user pass
- Steps: **File › Render**, source **Master mix**, bounds **Time selection** (4 bars), **Full-speed offline**. Listen. If the figure is missing or at the wrong tempo, repeat with **1x offline** and record both.

### L9, L10 and project save/reopen (REAPER): answered in mode N

As in Live: **L9** = E3 and E5's results (only if E1 fails, run it on the
status page in mode P: type in the **Typing test** box, try the FX window's
**+** menu › **Send all keyboard input to plug-in**, and check 150 %
scaling); **project save/reopen** = S1's restores/failures; **L10** runs
after E1-E7 (below).

### Mode N (REAPER, neither switch)

Build the same pattern as the Live Mode N block (voices on channels 1-4, notes on two voices, CC 1 / 74 / 20 envelopes). Track 2 gets track 1's MIDI through the send; put **ReaControlMIDI** on track 2 with **Show log** open as the MIDI monitor.

#### T1 Start/stop (L6) · T2 Loop (L7) · T3 Tempo automation (L7) · T4 Time signature (L7) · T5 Playhead jumps (L7). Source: reaper §15.1-5. Each: awaiting user pass
- T1: play from the start, stop mid-note, 3 times. Expect same notes each take, no hanging note, nothing while stopped.
- T2: 2-bar time selection, **Repeat** on, four passes. Expect every pass the same, no hanging note at the wrap. Record **loopWraps** (cycle reported) or **seeks** (not).
- T3: tempo envelope ramp 90 → 140 over 4 bars. Expect notes follow, none doubled or missing; **seeks** does not rise.
- T4: 7/8 marker at bar 3. Expect no restart or gap.
- T5: click in the ruler while playing, jump to markers. Expect no hanging note, restarts where it lands, **seeks** counts the jumps.

#### T6 Render (L8) · T7 Freeze (L8). Source: reaper §15.6-7. Each: awaiting user pass
- T6: **File › Render** bars 1-5, **Full-speed offline**, with track 2's instrument. Expect the same notes as a real-time recording; **offline** = 1.
- T7: freeze track 1 (**Track › Freeze tracks**), play: does track 2 still get notes? Also try **Apply track FX to items as new take (MIDI output)** on track 1; compare its MIDI with T1.

#### R1 Two-track routing (L3) · R2 Per-channel sends (L5). Source: reaper §16.1-2. Each: awaiting user pass
- R1: play 4 bars. Expect the log shows notes on channels 1-4 and ReaSynth plays them.
- R2: add tracks 3 and 4, each with a send from track 1 whose MIDI is set to one source channel (1 and 2). Expect each gets only its voice.

#### R3 Recording track 1's item (notes only) · R4 Plug-in output. Source: reaper §16.3-4. Each: awaiting user pass
- R3: a MIDI item with notes on track 1; press Record in the editor and play it with the transport running, then again stopped with a keyboard into track 1. Expect notes land in the record target; undo removes the take. Record **inputNotes**. CC input (the sweep, **inputCCs**) is not supported in this build (user decision pending); not tested.
- R4: track 1's **Record: output (MIDI)** for 4 bars. Expect the take matches R1, no hanging notes.

#### R5 Audition while stopped (L6) · R6 Panic. Source: reaper §16.5-6. Each: awaiting user pass
- R5: audition a step while stopped. Expect it plays once; another step cuts it; play cuts it. Nothing while stopped means REAPER is not processing the track while stopped: record it. Record **auditionsStarted** / **auditionsEnded**.
- R6: panic while playing. Expect note-offs, then CC 123 on each used channel in the log; silent until play, seek or loop. Record **allNotesOffSent**.

#### R7 CC numbers and message types (L4) · R8 Recording with the editor closed. Source: reaper §16.7-8. Each: awaiting user pass
- R7: which CC numbers the log shows vs **ccNumbersSent**; any other message types (none expected besides notes and CCs).
- R8: press Record, close the FX window, play R3's item (notes), reopen. Expect still recording and the take landed. Repeat, saving the project before reopening and reloading it: the take is expected to be missing (README "Host MIDI").

#### P1-P6 Parameters and envelopes. Source: reaper §17. Six rows, each: awaiting user pass
- P1: FX window **Param** menu (or the track's envelope button). Expect Hold, Sync, Flip, Transpose, Mute 1-4 (Off/On), Solo (Off, Voice 1-4), Accent (1-64 vel, default 20), nothing else. Record exactly what REAPER lists.
- P2: automation mode Write (then Touch and Latch), play, toggle Mute 2 and change the accent in the editor. Expect envelopes record the moves; **hostGestures** rises once per change; undo removes a move.
- P3: mode Read. Expect the editor follows, voice 2 silent where the envelope says, no new points written. A Mute 1 envelope on and off within one beat mutes the notes in the gap.
- P4: save and reopen. Expect values and envelopes back; playback matches P3.
- P5: close the FX window and play. Expect envelopes still apply; reopening shows current values.
- P6: render (or freeze) with envelopes. Expect notes match a real-time take, gaps included; **offline** = 1. Record **paramChanges**, **paramSplits**, **hostGestures**.

#### S1-S4 State. Source: reaper §13. Four rows, each: awaiting user pass
- S1: edit the tempo, three steps and a voice's rhythm, turn on Flip, close the editor, note what track 2 plays. Save, close REAPER, reopen without opening the FX window. Expect restores ≥ 1, failures 0, `stateError` empty; track 2 plays as before; edits there when opened. Record the build.
- S2: FX window Presets › Save preset; add a second Puncher on a new track, load it: same patch. Load another preset while playing: no stuck notes.
- S3: duplicate the track; edits stay apart.
- S4: save a copy as `corrupt.rpp`, find the Puncher `<VST3 ...>` block, change one character in the middle of its base64 state lines (keep the line length). Open: no crash, fresh state, a failure with `stateError` in the report.

#### E1-E7 React editor. Source: reaper §14. Seven rows, each: awaiting user pass
- E1: network off; the editor appears. E2: Tab moves a visible focus ring through the controls. E3: which keys reach the editor with and without **Send all keyboard input to plug-in** (FX window **+** menu). E4: drag the FX window; layout reflows. E5: 150 % DPI: crisp text, right size, clicks under the pointer. E6: edits survive close/reopen; 10 quick open/close cycles while playing never interrupt track 2's notes. E7: an edit in one editor stays out of the other.
- REAPER has no E8 row in its checklist.

#### L10 - WebView2 data folder. Source: reaper §12. Status: awaiting user pass
- Steps:
```powershell
Test-Path $env:LOCALAPPDATA\Puncher\dev\WebView2
Get-ChildItem "E:\Program Files\REAPER (x64)" -Filter *WebView2*
```
- Expect: `True`, nothing beside reaper.exe.

#### B1-B4 - Bypass, unload and many instances (new in #431; RESULTS.md section "Bypass and unload"). Each: awaiting user pass
- **B1 Bypass while notes sound.** Steps: play; click the FX window's bypass checkbox (or the track's FX bypass) mid-note; wait 2 bars; un-bypass. Expect: no note keeps sounding on track 2; playback resumes in time. Record: what track 2 did, and **forcedNoteOffs** (expect 0).
- **B2 Remove while playing.** Steps: play; remove Puncher from the FX chain; Edit › Undo. Expect: no crash, nothing stuck, the same pattern after undo.
- **B3 Unload and reload.** Steps: save; File › Close project; reopen; play. 3 times. Expect: state back each time, no crash, REAPER's memory (Task Manager) not climbing per cycle. Record: memory before and after. Also try with Options › Preferences › Plug-ins › "Allow complete unload of VST plug-ins" on, and say which setting you used.
- **B4 Eight instances.** Steps: eight tracks with Puncher, each routed to its own instrument track, 5 minutes at your normal buffer. Expect: no dropouts or stuck notes; REAPER's Performance Meter shows little for Puncher. Record: buffer, sample rate, the meter.

---

## Part 4. Packaging (clean machine)

Source: `packaging/CHECKLIST.md` on `vst3/432-ci-packaging` (#432, commit b77b9ef). IDs PKG1-PKG7 are this matrix's labels for the source's steps 1-7; use the names `packaging/RESULTS.md` gives them when it lands. A separate machine: Windows 10 1909 (build 18363) or later, x64, a fresh VM or Windows Sandbox, with no Node, Rust, Visual Studio or SDK, no repo, no developer PATH, no SoundFont, no Vite server; Live 11 installed; no internet after copying the package. Package: `Puncher-<version>-<commit>-win64.zip` from the `vst3-package` CI artifact (or `node scripts/vst3/package.mjs`). Check its SHA-256 against `SHA256SUMS.txt` (`Get-FileHash .\Puncher-*-win64.zip`), unzip, open PowerShell in the folder. Each: awaiting user pass.

- **PKG1 Install, per-machine.** Close Live. Elevated: `powershell -ExecutionPolicy Bypass -File .\Install-Puncher.ps1`. Expect `C:\Program Files\Common Files\VST3\PuncherDev.vst3` and the WebView2 line. Live: Preferences > Plug-Ins > Rescan; Puncher (dev) under Plug-Ins > VST3; load on a MIDI track; the React editor shows (not blank or status page). Save as `pkg-test.als` with an edited pattern.
- **PKG2 Upgrade.** Close Live; run the installer from a newer (or the same) package. Expect "Upgraded ..." and `PuncherDev.vst3.previous` beside it; `pkg-test.als` loads with your pattern.
- **PKG3 Roll back.** Close Live; `.\Install-Puncher.ps1 -Rollback`. Expect the set still loads, pattern intact.
- **PKG4 Uninstall.** Close Live; `.\Install-Puncher.ps1 -Uninstall`; rescan. Expect Puncher gone; `pkg-test.als` opens with the plug-in missing (no crash); `%LOCALAPPDATA%\Puncher` and the `.als` still there. Reinstall, reopen: the pattern is back.
- **PKG5 Per-user install.** Non-elevated: `.\Install-Puncher.ps1 -Scope User`. In Live turn on *Use VST3 Plug-In Custom Folder*, choose `%LOCALAPPDATA%\Programs\Common\VST3`, rescan: Puncher appears. Uninstall with `-Uninstall -Scope User`.
- **PKG6 WebView2 missing.** On a machine or Sandbox without the Runtime (check `Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'` fails): the installer warns and still installs; in Live the plug-in loads and plays, the editor window is empty, Live does not crash. Install the Evergreen Standalone (offline) runtime, reopen the editor: it shows.
- **PKG7 Minimum Windows.** If you have a Windows 10 1909 machine or VM, repeat PKG1 there. Otherwise record the oldest build you tested.

---

## Row count summary

| Group | Rows |
| --- | --- |
| Gates, Live (L1, L1b, L2, L3, L4 x6) | 10 (4 gates; L1b only if run) |
| Gates, REAPER (L1, L2, L3, L4 x6) | 9 (4 gates) |
| Live remaining: mode G (L5, L6, L7 x3, editor state x3, L8 x2) | 10 |
| Live remaining: L9 x2, L10, save/reopen (in mode N; three copied from E3, E5, S1) | 4 |
| Live remaining: mode N (T x7, R x8, P x6, S x4, E x7, E8, B x4) | 36 + E8 |
| REAPER remaining: mode G (L5, L6, L7 x3, editor state, L8) | 7 |
| REAPER remaining: L9, L10, save/reopen (in mode N; two copied from E3/E5, S1) | 3 |
| REAPER remaining: mode N (T x7, R x8, P x6, S x4, E x7, B x4) | 36 |
| Packaging (PKG1-PKG7) | 7 |
| **Total** | **123** (Live 61, REAPER 55, packaging 7) |

Live 61 = 56 rows from live11/RESULTS.md, E8 (in the checklist; its RESULTS.md line is in "Bypass and unload") and B1-B4 (new in #431, in RESULTS.md's "Bypass and unload" section; REAPER the same). Stop gates: 6 (L1-L3 per host). L4 (six sub-rows per host) is measured with the gates but never stops the pass.

## If a row can't be done

Record **not run**, and why (missing hardware, host feature absent, a gate failed
above it, ran out of time). Never write "pass" for a row you did not watch. If
a step's control does not exist in your host version, record what the host
offers instead. If a stop gate (L1-L3) failed, mark every row below it **not run (gate Lx
failed)** and stop. Do not skip ahead to rows that depend on it.
