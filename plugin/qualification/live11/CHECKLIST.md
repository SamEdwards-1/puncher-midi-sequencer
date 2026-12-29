# Ableton Live 11 Suite qualification pass (#422)

For the user to run. It answers L1–L10 from PLAN.md ("Live 11 risks") in one
session of about 45 minutes. Write what you see into [RESULTS.md](RESULTS.md)
(or paste notes in the PR and an agent will transcribe them). Background on
the plug-in, the install options and the MIDI pattern is in
[../README.md](../README.md).

Host under test: **Ableton Live 11 Suite**, installed at
`E:\ProgramData\Ableton\Live 11 Suite\Program`, Windows 11 x64.

## 0. Before you start

1. Build: `pnpm vst3:build`.
2. Close Live. Install (`../README.md`, option A per-user or B system).
3. Open Live. **Help › About Live**: write the exact build (11.3.x) into
   RESULTS.md. Also note Preferences › Audio: driver type, sample rate and
   buffer size.
4. Sections 3–10 measure the built-in test generator's pattern. Since #427
   it is a dev switch: start Live from PowerShell with
   `$env:PUNCHER_TEST_GENERATOR = "1"` set for them. Opening the editor
   hands over from the figure to the engine (the editor's first patch), so
   for sections 4–8 and 10 use a plug-in whose editor was never opened (re-
   add it after section 9). Section 15 runs without the switch.

## 1. Scan (L1, L2)

1. **Options › Preferences › Plug-Ins**.
   - Option A (per-user): turn on **Use VST3 Plug-in Custom Folder**, click
     **Browse** and choose `%LOCALAPPDATA%\Programs\Common\VST3`
     (`C:\Users\<you>\AppData\Local\Programs\Common\VST3`).
   - Option B (system): make sure **Use VST3 Plug-in System Folders** is on.
2. Click **Rescan** (Alt+click Rescan forces a full rescan).
3. In the browser: **Plug-Ins › VST3**. Look for **Puncher › Puncher (dev)**.
   Record: listed yes/no; any scan error in Live's status bar.

## 2. Two-track set (L2, L3)

1. New Live Set. Rename MIDI track 1 to **Puncher** (track A) and MIDI
   track 2 to **Keys** (track B).
2. Drag **Puncher (dev)** onto track A. Record: Live accepts it on a MIDI
   track, and shows it as an instrument device (no "wrong track type" or
   effect-slot behaviour).
3. On track B: **MIDI From** = `1-Puncher`; in the chooser below it, pick
   **Puncher (dev)** (record what the choices are); **Monitor** = **In**.
4. Load an instrument on track B that makes an obvious sound and responds to
   pitch bend and mod wheel (e.g. **Operator** or **Wavetable**).
5. Clip MIDI into the plug-in (L2): put a short MIDI clip with a few notes on
   track A and play it, or arm track A and play your keyboard. In the
   plug-in's editor (wrench/spanner icon on the device title bar),
   **MIDI received** should count up.

## 3. Does Live process it? (L1)

1. Start the transport. Open the plug-in's editor: **process() calls ›
   Total** must keep rising, **Audio outputs** must read
   `2 (one silent stereo output)`.
2. Track A's audio meter stays empty (the output is always silent).
3. If the plug-in was not listed, would not load, or **Total** stays 0, L1
   failed: copy the plug-in's lines from Live's Log.txt into RESULTS.md. (The
   earlier build with no audio outputs failed here in Live 11.3.43 with
   "VST3: No valid output bus could be found for input bus 0", then "VST3: Failed: Puncher (dev)".)

## 4. Notes reach track B (L3)

1. With the transport playing, track B's instrument should play a repeating
   four-note figure (C4 E4 G4 C5), one note per eighth.
2. Arm track B, record 4 bars into a new clip, stop.
3. Open the clip: notes 60 64 67 72 repeating, each half an eighth long.
   Record: yes/no, and any missing or stuck notes.

## 5. Which CC and channel messages survive (L4)

In the clip from step 4: Clip View › **Envelopes**, device chooser
**MIDI Ctrl**. Select each controller below and record whether the envelope
has recorded data (a stepped ramp 0 … 112 repeating every 8 notes) or is
empty:

| Message | Live's name |
| --- | --- |
| CC 1 | 1 Modulation |
| CC 11 | 11 Expression |
| CC 74 | 74 |
| CC 20 (undefined) | 20 |
| Pitch bend | Pitch Bend |
| Channel aftertouch | Channel Pressure |

Also note whether you can hear the pitch-bend wobble on track B live.

## 6. One channel per instrument (L5)

1. On track B, look for a channel choice for the incoming MIDI (a third
   chooser, or channel entries in the lower **MIDI From** chooser). Record
   exactly what Live offers.
2. If channels are offered: make tracks B1–B4, each **MIDI From** track A
   with channel 1, 2, 3, 4, each with its own instrument, Monitor In. Record
   whether each plays only its own note (B1 60, B2 64, B3 67, B4 72).

## 7. Stopped transport (L6)

1. Stop the transport (and press Stop again to return to the start).
2. With track B on Monitor In, does it keep playing the figure **an octave
   lower** (C3 E3 G3 C4)? Watch track B's MIDI meter too.
3. In the editor: **Transport stopped** keeps rising? **Notes on / off**
   keep rising?

## 8. ProcessContext fields (L7)

Read these in the editor (or the host report) and paste them into RESULTS.md:

1. Playing, loop off: **Flags now**, **Flags ever seen**, tempo, time sig,
   PPQ, bar start.
2. Turn on the loop brace over bars 1–2 and play through two loops:
   **Flags now** should gain `kCycleActive`; record **Cycle (loop)**.
3. Change the tempo to 97 BPM and the time signature to 7/8: do the fields
   follow?
4. Paste the whole host report:
   `Get-Content $env:LOCALAPPDATA\Puncher\dev\host-report.txt`

## 9. Editor open, closed, never opened (#422)

1. **Never opened**: delete the plug-in from track A, drag it on again, do
   not open its editor. Play: does track B get notes? (The host report keeps
   updating without the editor. Live may keep the deleted device alive for
   Undo, so the new one can write `host-report-2.txt`; read the newest:
   `Get-ChildItem $env:LOCALAPPDATA\Puncher\dev\host-report*.txt | Sort-Object LastWriteTime | Select-Object -Last 1 | Get-Content`)
2. **Open**: open the editor, play: notes on B?
3. **Closed**: close the editor, play: notes on B?

## 10. Freeze and export (L8)

1. Right-click track A › **Freeze Track**. Play: does track B still get
   notes? Arm track B and record 2 bars: anything recorded? Unfreeze.
2. **File › Export Audio/Video**, Rendered Track = **Keys** (or Master),
   length 4 bars, real-time off. Listen to the file: does it contain the
   figure, at the right tempo? Record the result.

## 11. Editor inside Live (L9)

Since #426 the editor is the React editor; the status page these steps
read (typing box, state counters) is a diagnostic view. Start the host
from PowerShell with `$env:PUNCHER_STATUS_PAGE = "1"` set to see it, and
without it for section 14.

1. Click the **Typing test** box and type letters, numbers and Space. Record
   which keys show up in the box and which Live takes instead (computer MIDI
   keyboard, transport).
2. With Windows display scaling at 150 % (Settings › Display), reopen the
   editor with and without Live's **Auto-Scale Plug-In Window** (right-click
   the device title bar). Record: blurry, clipped, wrong size?

## 12. WebView2 data folder (L10)

After the editor has been open once, in PowerShell:

```powershell
Test-Path $env:LOCALAPPDATA\Puncher\dev\WebView2
Get-ChildItem "E:\ProgramData\Ableton\Live 11 Suite\Program" -Filter *WebView2*
```

Expected: `True`, and nothing listed beside Live's exe.

## 13. Save and reopen (state chunk)

Since #426 the editor is the React editor; the status page these steps
read (typing box, state counters) is a diagnostic view. Start the host
from PowerShell with `$env:PUNCHER_STATUS_PAGE = "1"` set to see it, and
without it for section 14.

1. Save the set, close Live, reopen the set.
2. The plug-in loads without an error; in the editor **State saves /
   restores / failures** shows restores ≥ 1 and failures 0.

Since #429 the chunk carries the patch, the controls and the engine's
stopped runtime, and restores with no editor (format: `plugin/StateChunk.h`).
The host report (`%LOCALAPPDATA%\Puncher\dev\host-report*.txt`) shows
`stateRestores`, `stateRestoreFailures` and `stateError` without opening
anything. Track B's notes come from the engine (#427), and a restored set
starts from its saved seed, so in S1 it plays what it played before saving
from the same position; record which build you used.

3. **S1 Reopen with the editor never opened**: open the editor, change the
   tempo, three steps and a voice's rhythm (Presets), turn on Flip, close
   the editor. Play and note what track B plays. Save, close Live, reopen
   the set and **don't open the editor**. Check the host report: restores
   ≥ 1, failures 0, `stateError` empty. Play: track B plays what it did
   before saving. Then open the editor: the edits are there.
4. **S2 Live device preset**: on the Puncher device, save a preset (the
   save icon in the device title bar). Insert it on a new MIDI track (from
   the browser, User Library). Open its editor: the same patch. Load another
   Puncher preset onto that device **while playing**: no stuck notes on its
   track B.
5. **S3 Duplicated track**: duplicate the Puncher track (Ctrl+D). Both
   play the same; an edit in one editor stays out of the other.
6. **S4 Corrupt chunk**: save a copy of the set as `corrupt.als`. It is a
   gzip of XML: unzip it (7-Zip, rename to `.gz`), find the Puncher
   device's `<ProcessorState>` hex string, change two hex digits in the
   middle, zip it back as `corrupt.als`. Open it: Live does not crash, the
   Puncher loads with a fresh state (the editor's default patch), and the
   host report shows a failure with a `stateError` (e.g. "checksum
   mismatch"). Skip this row if the hex is not found, and say so.

## 14. The React editor in Live (#426, L9/L10)

Run without `PUNCHER_STATUS_PAGE`. Turn the network off first (E1).

1. **E1 Offline load**: open the editor with the network off. The Puncher
   editor appears (step grid, voice lanes), not an error screen. Note how
   long it takes.
2. **E2 Focus**: click a step, then press Tab a few times. A focus ring moves
   through the controls and stays inside the editor. Click Live's arrangement
   and back into the editor: does the editor get the keys again?
3. **E3 Keys Live takes**: with Live's computer MIDI keyboard **on**, then
   **off**, try in the editor: letters and digits in the patch name field,
   Space, Backspace/Delete, arrow keys, Enter/Escape in a dialog, Ctrl+Z /
   Ctrl+Shift+Z. Record which reach the editor and which Live takes; each
   one Live takes needs an on-screen alternative.
4. **E4 Resize**: drag the plug-in window's edge or corner smaller and
   larger. The layout reflows (the phone layout below ~640 px wide); nothing
   is cut off or left blank. Does Live allow resizing at all?
5. **E5 150 % DPI**: at 150 % Windows scaling, open the editor with and
   without **Auto-Scale Plug-In Window**. Text crisp, not blurry; window the
   right size; clicks land where the pointer is.
6. **E6 Close and reopen**: change the tempo and a step, close the editor,
   reopen it: the edits are still there. Repeat while playing, and open and
   close it 10 times quickly: notes on track B never stop or stutter.
7. **E7 Two instances**: add a second Puncher on another MIDI track and open
   both editors. An edit in one does not appear in the other.
8. **E8 Editor never in the timing path**: while playing, drag the editor
   window around and resize it for 10 seconds: track B's notes keep time.

## 15. Host transport (#427, L6–L8)

Run without `PUNCHER_TEST_GENERATOR`. Use the two-track set from section 2;
in the editor make a pattern with notes on at least two voices. Read the
host report after each step (the newest `host-report*.txt`, section 9).
Arm track B and record each step, so the notes can be compared.

1. **T1 Start/stop**: play from bar 1 for 2 bars, stop mid-note; repeat
   three times. B plays the pattern from bar 1, falls silent at each stop
   with no hanging note, and the takes are the same notes at the same
   places. Report: **callsStopped** rising while stopped (L6), nothing
   sequenced while stopped.
2. **T2 Loop brace**: loop bars 1–2, play four passes. Every pass the same,
   no hanging note at the wrap. Report: **loopWraps** rising (Live reports
   the cycle) or **seeks** rising (it doesn't; then notes at the wrap may be
   up to one buffer late) — L7.
3. **T3 Tempo automation**: draw a Song Tempo ramp 90 → 140 BPM over 4 bars
   (master track envelope). The notes follow the tempo, none doubled or
   missing; **seeks** does not rise during the ramp.
4. **T4 Time-signature change**: add a 7/8 marker at bar 3 and play through
   it. The pattern carries on with no restart or gap (sequencing counts
   quarter notes; the meter doesn't change it).
5. **T5 Playhead jumps**: while playing, click elsewhere in the arrangement,
   jump to a locator, and scrub. Each jump: no hanging note, the pattern
   restarts where the playhead lands; **seeks** counts the jumps.
6. **T6 Export**: **File › Export Audio/Video**, bars 1–5, real-time off,
   rendered track B. Compare with a real-time recording of the same bars:
   the same notes. Report: **offline** was 1 during the export? (L8)
7. **T7 Freeze**: freeze track A and play; then arm B and record from the
   frozen A. Record whether B still gets notes, and whether they match T1.

## 16. Host MIDI with the real sequencer (#428, L3–L6)

Run without `PUNCHER_TEST_GENERATOR`: these steps use the sequencer, not
the test generator. Set up the two-track set from section 2. In the editor,
make a pattern where each voice has its own MIDI channel (voices 1–4 on
channels 1–4) and at least two voices play notes; give one step a CC
envelope on CC 1, one on CC 74 and one on CC 20. Put a MIDI monitor on
track B in front of the instrument (a Max for Live MIDI monitor, or any
MIDI monitor VST) so you can read what arrives. Read the host report after
each step (section 9).

1. **R1 Two-track routing**: play 4 bars. Track B's monitor shows the
   sequencer's notes on channels 1–4, and B's instrument plays them; the
   report's **notesOn** rises. Arm B and record: the clip holds the
   pattern's notes.
2. **R2 One channel per track (L5)**: add tracks C and D, each with
   *MIDI From* track A › Puncher. Can a track's lower chooser pick one
   channel (e.g. "Ch. 2")? If yes, set C to channel 1 and D to channel 2 and
   check each gets only its voice. If not, record what Live offers and fall
   back to one multitimbral instrument or a channel filter on B.
3. **R3 Recording A's clip into a pattern**: put a MIDI clip with a few
   notes and a CC 74 sweep on track A. In the editor press Record, then play
   the clip with the transport running. The notes land in the record target
   steps and the CC sweep in the step it played over, as in the browser app;
   undo removes the take in one go. Repeat with the transport stopped and
   the computer keyboard (or a MIDI keyboard) into track A: the notes fill
   the record target. Report: **inputNotes**/**inputCCs** rise. Note: this
   build maps no CC input (`VST3_NUM_CC_CHANS=0`, README "Host MIDI"), so
   expect the CC sweep not to arrive and **inputCCs** to stay 0; record what
   happens, as it is.
4. **R4 Recording the plug-in's output onto B**: arm B, record 4 bars while
   playing. The recorded clip matches what R1 played: same notes, channels
   and CC lanes; no hanging notes at the clip end.
5. **R5 Audition while stopped (L6)**: with the transport stopped, click a
   step's audition in the editor. B plays the step's notes once and stops
   at the step's end. Click another step quickly: the first is cut. Start
   the transport mid-audition: it stops at once. If nothing sounds while
   stopped, Live doesn't call `process` while stopped (L6): record that.
   Report: **auditionsStarted** / **auditionsEnded**.
6. **R6 Panic**: while playing (and with a long note sounding), press the
   editor's panic. Every note on B stops; the monitor shows note-offs, then
   All Notes Off (CC 123) on each channel the pattern used; the sequence
   stays silent until you start, seek or loop. Report: **allNotesOffSent**.
7. **R7 CC numbers and message types (L4)**: play the step with the CC 1,
   74 and 20 envelopes. List which CC numbers B's monitor shows, and compare
   with the report's **ccNumbersSent**; also list any message types that
   arrive besides notes and CCs (none are sent: no program, pitch bend or
   aftertouch). Do the CCs arrive with their values and channels unchanged?
   The CC fallback, if Live drops some, is a decision (PLAN.md, Open
   decisions), not a fix in the plug-in.
8. **R8 Recording with the editor closed**: press Record in the editor,
   close the plug-in window, play track A's clip from R3 with the
   transport running, then reopen the window. The editor is still
   recording and the clip's notes and CC sweep land as in R3 (the plug-in
   holds up to 2048 messages while closed; more are counted as
   **inputOverflow**). Then repeat, but save the set *before* reopening
   and reload it: the take is expected to be missing (it only reaches the
   saved patch once an editor records it; README "Host MIDI"). Record both.

## 17. Host parameters and automation (#430)

The ten parameters are in `plugin/README.md` ("Host parameters"). Use the
two-track set and the pattern from section 16, without
`PUNCHER_TEST_GENERATOR`. Read the host report's **paramChanges**,
**paramSplits** and **hostGestures** after each step.

1. **P1 Configure list**: click the device's *Configure* button and touch
   each control in the editor (Hold, Sync, Flip, Transpose, the four mutes,
   solo, and the accent in Settings). Each appears in the device with its
   name: Hold, Sync, Flip, Transpose, Mute 1–4 (Off/On), Solo (Off,
   Voice 1–4) and Accent (1–64 vel, default 20). Nothing else appears,
   and the list shows no other parameters (no "Bypass": an instrument has
   none). Record exactly what Live lists.
2. **P2 Recording automation from the editor**: arm automation (Live's
   *Automation Arm*), play, and toggle Mute 2 and drag Accent in the editor.
   Lanes appear for both with the moves where you made them;
   **hostGestures** rises once per change. Undo (Ctrl+Z) removes a move.
3. **P3 Playback**: play the recorded lanes with the editor open. The editor
   shows the mute and accent following the lanes, voice 2 falls silent and
   comes back where the lane says, and nothing echoes (no new automation
   while not armed; **hostGestures** doesn't rise). Draw a lane that turns
   Mute 1 on and off within one beat: the notes inside the gap are muted.
4. **P4 Save and reopen**: save the set with the parameters away from their
   defaults and the lanes in place, close, reopen. The values and lanes come
   back; playback matches P3.
5. **P5 Editor closed**: close the plug-in window and play the lanes. B
   still follows them (mutes and accent); reopen the window: it shows the
   current values.
6. **P6 Offline export**: *Export Audio/Video* (or freeze track A) with the
   lanes active. The rendered notes match a real-time recording of B over
   the same bars, including the muted gaps; report **offline** = 1.

## 18. Voice outputs (#464)

**Not reachable right now (#513)**: the editor has no way to make an
instance a voice output (the transport bar menu was removed), so V1-V7
can't be run from a fresh set; skip them unless a saved set that already
has voice outputs is at hand.

Set up as `plugin/README.md` says ("Voice outputs"): track A Puncher with
the pattern from section 16, tracks B and C Puncher voice outputs of
Puncher 1 for voices 1 and 3, tracks D and E an instrument each with *MIDI
From* B and C. Record what you see in RESULTS.md.

1. **V1 Linking**: B's and C's panels say *Main stopped* while stopped and
   *Linked* while playing; track A's transport bar shows nothing about
   them (the menu is gone, #513).
2. **V2 Each voice alone**: play. D plays only voice 1 and E only voice 3,
   in time with track A's combined output (record A's MIDI on another
   track and B's alongside: the notes line up to the sample). Loop a
   region for a few passes: still in time on every pass.
3. **V3 Mains' controls**: mute voice 1 on A: D falls silent; solo voice 3:
   E keeps playing; hold or flip: D and E follow.
4. **V4 Stop, seek, delete**: stop, jump, loop: nothing hangs on D or E.
   Delete Puncher on track A while playing: D and E stop sounding within a
   second and the panels say *Main stopped* (Live keeps the device for
   undo) or *Main missing*; undo: they come back at the
   next play.
5. **V5 Save and reopen**: save, close, reopen. B and C are still voice
   outputs of Puncher 1 for voices 1 and 3, and V2 plays the same.
6. **V6 Hold on the grid**: automate Hold on A on and off on bar lines,
   over a loop of a few bars, and record A's MIDI and B's as in V2. Note
   whether B ever plays another step than A after a Hold change, and if so
   whether it comes back at the next loop pass (README "Voice outputs":
   one-block window when the output runs first). How often it happens
   decides whether the main should delay those controls by a block.
7. **V7 Joining mid-play**: while playing, add Puncher on a new track and
   make it voice 2's output of Puncher 1: it stays silent until the loop
   comes round, then plays in time with A.

## 19. Audition sound (#466)

Track A's Puncher with the pattern from section 16, its own output audible
(the track's monitor on, its fader up), and track B's instrument as in
section 16. Record what you see in RESULTS.md.

1. **A1 Heard on A**: open the editor; within a few seconds Settings →
   General says the built-in sound plays auditions. With the transport
   stopped, click a step's audition: you hear the step on **track A**,
   through the voices' instruments (violin and pianos in the default
   pattern), soon after the click (target under 100 ms: note whether it
   feels instant). B plays it too, through MIDI (#499).
2. **A2 Instruments**: change voice 1's instrument (the voice's Instrument
   field) and audition again: you hear the new one. Save, close, reopen
   the set: the instrument is still the new one.
3. **A3 Cuts without a click**: audition a long step, then cut it four
   ways: another step's audition, the editor's All notes off, starting
   the transport, closing the editor. Each time the sound stops at once,
   with no click or pop; while the transport plays, auditions are silent
   on A. Bypass the device (its on/off switch) mid-audition: also no click.
4. **A4 Old sets send MIDI**: Settings → General has no "Send auditions as
   MIDI". Open a set saved before #499, with that setting off and one with it
   on, if you have them: both load, and an audition plays on A and, through
   MIDI, on B.
5. **A5 While the sound loads**: reopen the editor and audition at once,
   before the note in Settings → General says the sound is ready: the step plays on
   B as MIDI (the old audition), not on A.

## 20. Host tempo and voice names (#468)

Track A's Puncher with the editor open, any pattern. Record what you see in
RESULTS.md.

1. **T1 Tempo follows Live**: the transport bar's tempo is a read-only
   number (no stepper, no typing). Set Live's tempo to 97, then 140.5,
   then 123.456: it shows 97 BPM, 140.5 BPM, 123.46 BPM within a moment,
   and the bar clock and the audible tempo agree with it. Automate the
   tempo with a ramp: the number follows (it needn't be smooth).
2. **T2 Saved tempo untouched**: save the set, change Live's tempo, reopen
   it: the number is Live's, not an older one. (The patch keeps its own
   tempo for the browser app; nothing in Live shows it.)
3. **V1 Voice names**: the voice lanes read "Voice 1" to "Voice 4", never
   "ch 1". Open voice 2's settings: the title is "Voice 2", not
   "Voice 2 · Voice 2". Change voice 2's Channel to 5: its name stays
   "Voice 2".

## 21. Recording from the track's input (#470)

Track A's Puncher with the editor open, a keyboard routed to track A.
Record what you see in RESULTS.md.

1. **R1 Keyboard on the track**: set track A's **MIDI From** to the
   keyboard and **Monitor** to In (or arm the track). In the editor press
   **Record**: no "Tick a MIDI input in Settings" toast appears. Play a
   note: it lands in the armed step (step 1 at first) and the pad shows it.
   Play three more: they fill the following steps as in the browser.
2. **R2 Settings says where input comes from**: Settings › **MIDI** shows an
   Input section saying recording uses the MIDI coming into this track, with
   the Live hint, and the Input filter below it. No Enable MIDI button, port
   ticks, outputs, voice outputs, modulation or clock. In the filter, turn
   off the channel the keyboard sends on: its notes stop being recorded;
   turn it on again: they record.
3. **R3 Record while Live is stopped, from another track's plug-in**
   (#472): on track C put a MIDI effect or instrument plug-in that sends
   MIDI on its own (an arpeggiator held, or a second Puncher) and route
   track C to track A's MIDI From. With Live stopped, arm Record in track
   A's editor: the notes arriving record into the target step, and its pad
   shows the ring filling and the last note. Then save a host report and
   note `inputNotesStopped`. If nothing records and it stays 0, the source
   sent nothing while stopped: note which plug-in it was.
4. **R4 Record while Live plays: Puncher stays silent** (#472): with a
   pattern in track A and track B recording A's output, arm Record and
   press Live's Play. Track B gets nothing from A, A's grid shows no
   playhead or arc, and notes played on track A's input record into the
   target step (not the step the song is at), filling it and moving on.
   An audition (click a step) still sounds.
5. **R5 Disarm while playing: it joins** (#472): with Live still playing,
   press Record again to disarm. Puncher starts playing at Live's position
   within a beat, as after a seek; track B shows no hanging note across
   the arm and disarm. A voice output linked to A goes quiet while armed
   and plays again by the next loop at the latest.

## 22. Own play (#473)

1. **P1 Play with Live stopped**: with Live stopped, press Play in
   Puncher's transport bar (beside *Host stopped*). Track B plays the
   pattern from the selected step at Live's tempo, the grid shows the
   playhead and arc, and Live's own transport doesn't move.
2. **P2 Stop**: press Stop. Track B shows no hanging note.
3. **P3 Live takes over**: press Play in Puncher, then Live's Play. Play
   and Stop leave Puncher's bar, it shows *Host playing*, and the pattern
   follows Live's position from there with no hanging or doubled note.
   Stop Live: Puncher stays stopped.
4. **P4 Armed**: arm Record in Puncher. Its Play is greyed out.
5. **P5 Voice outputs**: with a voice output linked (section on #464),
   Puncher's Play makes the output's track play its voice, in time with
   the main (at most one block apart).

## 23. Scale tags (#476)

At the default window size (1024 x 720), with a sequence of notes:

1. **T1 64 steps**: set Size to 64. The scale tags ("C major", "G
   mixolydian"...) stay on one line each and inside their pills, under the
   keys. Nothing touches or overlaps a step.
2. **T2 16 steps**: set Size to 16. The tags sit beside the keys, well
   clear of the steps.
3. **T3 Long names**: play or type notes of A# minor pentatonic (A#, C#, D#,
   F, G#). "A# minor pentatonic" fits whole; the grid is unchanged.
4. **T4 Resize**: drag the window narrower with 64 steps. The tags never
   reach a step; below about 880 px they go and only the keys stay (the
   Scale field in the toolbar still sets the scale).

## 24. Voice ports (#516)

Set up as `plugin/README.md` says ("Voice ports"), with **two new loopMIDI
ports** added for this. Not the ones the LK surface uses, and none feeding
Puncher's own track. Track A Puncher with the pattern from section 16, tracks B
and C an instrument each, *MIDI From* the two ports. If nothing arrives, check
the port from another app first: delivery on this PC has stopped with no
plug-in loaded. With Live closed, an elevated `Restart-Service midisrv` has
brought it back.

| Row | Do | Expect | Saw |
| --- | --- | --- | --- |
| P1 Rows | Settings → MIDI | Voice 1 to 4, each None, listing the new ports by their real names | |
| P2 New port | Add a port in loopMIDI, reopen the MIDI tab | It's listed with no reload | |
| P3 Each voice alone | Voice 1 to one port, voice 3 to the other, play | B plays only voice 1, C only voice 3, in time with A's own output, which still has every voice | |
| P4 CCs and auditions | A step with a CC on voice 1; click a step while stopped | The CC and the audition reach B | |
| P5 Nothing hangs | Stop, panic, bypass, device off, delete Puncher, each with notes sounding | B and C fall silent each time | |
| P6 Export | Freeze or export track A | Nothing plays on B or C during it | |
| P7 Save and reopen | Save, close, reopen | Same mapping, by name, and P3 plays the same | |
| P8 Missing port | Close Live, remove a port, reopen | Its menu says *(disconnected)*, nothing else breaks. Add it back: it plays again within seconds | |
| P9 Two Punchers | A second Puncher's voice 2 to B's port | Both are heard on B | |
| P10 Quit | Quit Live with ports chosen, several times | Live exits every time. If it stays in Task Manager, note whether ports were changing | |

## 25. Decisions this pass informs

- **Dev install location**: per-user custom folder (option A) or system
  folder (option B) for the daily loop.
- **L4**: which CC numbers and message types the product may rely on.
