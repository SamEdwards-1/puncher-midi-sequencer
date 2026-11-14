# Host qualification matrix (one sitting)

This is the hands-on test of the Puncher plug-in inside real music software.
You work through it once, top to bottom, at the computer with Ableton Live 11
Suite and REAPER installed. Each numbered check is a **row**: do the steps,
compare what you see with **Expect**, and write down what **Record** asks
for. Every row's status today is **awaiting user pass**: nobody has run it.
Agents never start or drive Live or REAPER, so every result here comes from
you.

This file only puts the steps from three checklists into one order:
[live11/CHECKLIST.md](live11/CHECKLIST.md),
[reaper/CHECKLIST.md](reaper/CHECKLIST.md) and
[packaging/CHECKLIST.md](packaging/CHECKLIST.md) (#432). Write the results in
the matching results files, [live11/RESULTS.md](live11/RESULTS.md),
[reaper/RESULTS.md](reaper/RESULTS.md) and
[packaging/RESULTS.md](packaging/RESULTS.md). The row IDs below (L1, T3, PKG2,
...) are the IDs those files use, so you can copy notes straight across.
"Source: live11 §4" means section 4 of the Live checklist, if you want the
longer version of a step. Numbers the agents measured without a DAW are in
[budgets.md](budgets.md), for context only.

## Words used in this file

| Word | Meaning |
| --- | --- |
| Host | The program that loads the plug-in: Live or REAPER. |
| Track A | The MIDI track the Puncher plug-in sits on. It makes MIDI but no sound. |
| Track B | A second MIDI track with a synth (Operator, Wavetable or ReaSynth). It takes track A's MIDI and makes the sound. REAPER calls these track 1 and track 2. |
| Editor | The plug-in's window: the Puncher step sequencer (the "React editor"). In Live, open it with the wrench icon on the device's title bar; in REAPER, from the track's FX window. |
| Status page | A plain diagnostic page that replaces the editor only when you start the host with `PUNCHER_STATUS_PAGE` set (see step 2). |
| Test loop | A built-in four-note loop (C4 E4 G4 C5, one note per eighth) that plays when the host was started with `PUNCHER_TEST_GENERATOR` set (see step 2), until the editor is first opened. It lets the first checks run without building a pattern. |
| Host report | A text file the plug-in rewrites while the host runs, holding every counter named in **bold code** below (such as `processCalls`). It works with the editor closed. See "Reading the host report". |
| Gate | Rows L1, L2 and L3. If one fails, everything after it would fail for the same reason, so you stop there. |

**CC input isn't supported in this build (your decision is pending in
PLAN.md).** The plug-in is built with `VST3_NUM_CC_CHANS=0`, so a host can
send it notes on all 16 channels but no CC, pitch bend or aftertouch. No row
tests CC input. CC *output* from the plug-in to track B is tested (L4, R7).

## Before you start

### 1. Build and install

Run these from the root of the repository checkout that is on the
`vst3/release-candidate` branch (or any branch that has the plug-in), for
example `C:\Users\sedwa\ai\midi-sequencer`. Close Live and REAPER first: both
lock the plug-in file while it's loaded, and the install script refuses to
run while either is open.

```powershell
cd C:\Users\sedwa\ai\midi-sequencer
pnpm install
pnpm vst3:build
```

The build puts the plug-in at `plugin\build\default\out\PuncherDev.vst3`.
Then copy it where the hosts look for it. Pick **one** way:

| Folder | Command | Copies the plug-in to | Admin window? | Live finds it by |
| --- | --- | --- | --- | --- |
| **System folder (use this for Live)** | `powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Target System` | `C:\Program Files\Common Files\VST3\` | Yes: right-click PowerShell, **Run as administrator**, then `cd` to the repository | default; turn on **Use VST3 Plug-in System Folders** |
| Per-user folder | `powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1` | `%LOCALAPPDATA%\Programs\Common\VST3\` | No | only after you point Live's **VST3 Custom Folder** at that folder |
| Build folder, REAPER only | none | nothing is copied | No | Live can't use it |

`-Target` only chooses the folder the script copies to. Rerun the same
command after every rebuild; it replaces the old copy.

### 2. Start the host the right way

Two switches change how the plug-in behaves. They're environment variables,
and the host only sees them if you **start the host from the same PowerShell
window** where you set them. Starting Live from the Start menu or a desktop
icon ignores them.

| How to start | What it's for | Commands, in a new PowerShell window |
| --- | --- | --- |
| **With the test loop on** | Gates L1-L4, then L5-L8 and the editor-state rows | `$env:PUNCHER_TEST_GENERATOR = "1"` then `& "E:\ProgramData\Ableton\Live 11 Suite\Program\Ableton Live 11 Suite.exe"` |
| **Normally** | All T, R, P, S, E and B rows, L9, L10, save/reopen | open a **new** PowerShell window (no variables set) and start Live from the Start menu as usual |
| **With the status page on** | Only if row E1 fails (the editor doesn't appear): runs L9 on the status page instead | `$env:PUNCHER_STATUS_PAGE = "1"` then start Live with the same command as the test-loop row |

For REAPER, start it the same way with `& "E:\Program Files\REAPER (x64)\reaper.exe"`.

To switch between these, quit the host and use a new PowerShell window. Closing the
window clears its variables.

**The test loop stops for good the first time that plug-in's editor is
opened**: the editor sends its own pattern, which replaces the test loop. So in
a host started with the test loop on, read the counters from the host report rather than the editor. When a
row needs a plug-in that has never been opened, delete the device from track
A and drag a fresh one on (don't open it).

### 3. Reading the host report

Paste this once into the PowerShell window you'll use for reading. It defines
a `report` command that prints the newest report file:

```powershell
function report { Get-ChildItem "$env:LOCALAPPDATA\Puncher\dev\host-report*.txt" | Sort-Object LastWriteTime | Select-Object -Last 1 | Get-Content }
```

Type `report` whenever a row says "read **`name`**", and find that name in
the output. Run it twice a few seconds apart when a row asks whether a
counter is **rising**. The plug-in writes `host-report.txt` for the first
instance, then `host-report-2.txt` and so on for further instances (Live
keeps a deleted device alive for Undo, so a re-added plug-in may write
`-2`). `report` always shows the newest one.

### 4. Write these down first

They also go in the Versions table of each RESULTS.md.

| Item | Where to find it | Value |
| --- | --- | --- |
| Live version and edition | Live: **Help › About Live** | |
| REAPER version | REAPER: **Help › About REAPER** | |
| Windows version | run `winver` | |
| Plug-in build commit | the `build` field in `report` | |
| Audio device and driver | Live: **Options › Preferences › Audio** | |
| Sample rate and buffer size | Live: **Preferences › Audio**; REAPER: **Options › Preferences › Audio › Device** | |
| Install used | system folder, per-user folder, or (REAPER) the build folder | |

Keep evidence small: `report` output, short notes and a few compressed
screenshots.

---

## Part 1. Gates, Live first

L1, L2 and L3 are **stop gates**. If one fails, stop the whole pass, write
down exactly what you saw, and report it. L4 is measured next, before
anything depends on CCs, but it never stops the pass. It only records which
CCs Live passes on; what to do if some don't is an open decision in PLAN.md,
not a fix.

### Live setup (no result to record)

Source: live11 §0-§2.

1. Start Live with the test loop on (see "Start the host the right way").
2. **Options › Preferences › Plug-Ins**. If you installed to the system folder, turn on **Use VST3
   Plug-in System Folders**. If you installed to the per-user folder, turn on **Use VST3 Plug-in Custom
   Folder** and **Browse** to `%LOCALAPPDATA%\Programs\Common\VST3`. Click
   **Rescan**; Alt+click it to force a full rescan.
3. **File › New Live Set**. Rename MIDI track 1 to **Puncher** (track A) and
   MIDI track 2 to **Keys** (track B).
4. From the browser, drag **Puncher (dev)** onto track A. Don't open its
   editor. Live 11 opens the plug-in window by itself when you load it, and
   that ends the test loop for that copy. To get a copy that plays the test
   loop, save a set with Puncher in it, then corrupt that copy's saved state
   (S4) and reopen the set with the test loop on; the failed restore leaves
   it with no pattern (how the 2026-10-26 pass ran L3 and L4).
5. On track B, in the **MIDI From** section: set the upper chooser to
   **1-Puncher** and the lower one to **Puncher (dev)**. Set **Monitor** to
   **In**. Drag Operator or Wavetable onto track B.

### L1 (Live): Live lists and loads the plug-in, and calls it. Source: live11 §1, §3. Status: awaiting user pass
- **Why:** Puncher makes no sound. The earlier build with no audio outputs
  at all failed this row in Live 11.3.43: Live's Log.txt said
  "VST3: No valid output bus could be found for input bus 0", then "VST3: Failed: Puncher (dev)". Every build now has one stereo output that is
  always silent, and with it Live opened and played the plug-in.
- **Steps:**
  1. In Live's browser, open **Plug-Ins › VST3** and look for **Puncher ›
     Puncher (dev)**. Note any scan error shown in Live's status bar at the
     bottom.
  2. Press Play.
  3. Run `report` twice, a few seconds apart.
- **Expect:** the plug-in is listed; **`processCalls`** is larger the second
  time; **`audioOutputs`** is `2`; track A's level meter shows nothing.
- **Record:** listed yes/no; any scan error text (and Live's Log.txt lines
  for the plug-in); `processCalls` rising yes/no; the `audioOutputs` value.
- **STOP if L1 fails** (not listed, won't load, or `processCalls` stays 0):
  record it and report. Every later row depends on L1.

### L2 (Live): Live treats it as an instrument, and MIDI reaches it. Source: live11 §1, §2. Status: awaiting user pass
- **Steps:**
  1. Confirm that track A accepted the drag in the setup.
  2. Draw a short MIDI clip with a few notes on track A and play it (or arm
     track A and play a MIDI keyboard).
  3. Run `report` twice.
- **Expect:** Live accepts it on a MIDI track and shows it as an instrument
  device (no "wrong track type" message, and it doesn't sit in an effect
  slot); **`midiIn`** rises while the clip plays.
- **Record:** accepted yes/no; how Live shows the device; `midiIn` rising
  yes/no; what track B's lower **MIDI From** chooser offered.
- **STOP if L2 fails** (Live won't take it as an instrument, or `midiIn`
  stays 0).

### L3 (Live): the plug-in's notes reach track B. Source: live11 §4. Status: awaiting user pass
- **Steps:**
  1. Use a plug-in whose editor has never been opened (the one from the
     setup is fine if you haven't opened it).
  2. Press Play. Track B should play the test loop: C4 E4 G4 C5 repeating,
     one note per eighth.
  3. Arm track B, record 4 bars into a new clip, stop, and double-click the
     clip to open it.
- **Expect:** the clip holds MIDI notes 60, 64, 67, 72 repeating, each half an
  eighth long.
- **Record:** notes arrived yes/no; any missing notes, or notes that keep
  sounding (stuck).
- **STOP if L3 fails** (track B gets no notes, or the clip is wrong).

### L4 (Live): which CCs and message types reach track B. Source: live11 §5. Six rows, each: awaiting user pass
- **Rows:** L4 CC 1 (Modulation), L4 CC 11 (Expression), L4 CC 74, L4 CC 20
  (undefined), L4 Pitch bend, L4 Channel aftertouch (Live calls it Channel
  Pressure).
- **Steps:** in the clip recorded in L3, open **Clip View › Envelopes**, set
  the device chooser to **MIDI Ctrl**, and select each of the six controllers
  in turn.
- **Expect:** each one holds recorded data. For the four CCs that's a
  stepped ramp from 0 up to 112 that repeats every 8 notes. An empty envelope
  means Live didn't pass that message type on.
- **Record:** present or absent, for each of the six; whether you can hear
  pitch bend wobbling the sound on track B.
- **Don't stop** whatever is absent. If a CC (1, 11, 74 or 20) is absent, R7
  and the automation rows will fail the same way later: record them anyway.
  With a normal start the plug-in itself never sends pitch bend or aftertouch, so those
  two rows only inform the CC decision.

## Part 1. Gates, REAPER

### REAPER setup (no result to record)

Source: reaper §0-§2.

1. Quit Live. Start REAPER with the test loop on. Note the version from **Help ›
   About REAPER**.
2. **Options › Preferences › Plug-ins › VST**. Add one folder to **VST
   plug-in paths** (entries are separated by `;`): the install folder you used
   (`C:\Program Files\Common Files\VST3` for B, or
   `%LOCALAPPDATA%\Programs\Common\VST3` for the per-user folder), or the build
   folder `<repository>\plugin\build\default\out`. Use the main checkout's
   path, not one under `.claude\worktrees`, since those are deleted on cleanup.
   Click **Re-scan** (after a rebuild, **Clear cache/re-scan**).
3. **Insert › Virtual instrument on new track ›** **VST3i: Puncher (dev)
   (Puncher)**. When REAPER asks whether to build MIDI routing, choose
   **No**. Name it "Puncher" (track 1).
4. Insert a new track, name it "Synth" (track 2), and add the FX **VSTi:
   ReaSynth (Cockos)**.
5. On track 1 click **Route › Add new send... ›** track 2. In the send, set
   Audio to **None** and MIDI to **All → All**.

### L1 (REAPER): REAPER lists and loads the plug-in, and calls it. Source: reaper §1, §3. Status: awaiting user pass
- **Steps:** open **View › FX browser** and look under **VST3i** or
  **Instruments** for **Puncher (dev) (Puncher)**. Start playback. Run
  `report` twice.
- **Expect:** listed; **`processCalls`** rising; **`audioOutputs`** is `2`;
  track 1's meter shows nothing.
- **Record:** listed yes/no; which browser folders it's in (instruments or
  effects); `processCalls` rising yes/no; the `audioOutputs` value.
- **STOP if L1 fails** (not listed, won't load, or `processCalls` stays 0).

### L2 (REAPER): listed as an instrument, and MIDI reaches it. Source: reaper §1, §2. Status: awaiting user pass
- **Steps:** arm track 1 with its input set to your MIDI keyboard and play
  (or draw a MIDI item on track 1 and play it). Run `report` twice.
- **Expect:** **`midiIn`** rises.
- **Record:** listed as an instrument (VST3i) or as an effect; `midiIn`
  rising yes/no.
- **STOP if L2 fails** (not an instrument, or no MIDI arrives).

### L3 (REAPER): notes reach track 2, and a recording shows them. Source: reaper §4. Status: awaiting user pass
- **Steps:**
  1. Use a plug-in whose window has never been opened. Play: ReaSynth on
     track 2 should play the test loop.
  2. Right-click track 1's record-arm button and choose **Record: output ›
     Record: output (MIDI)**. Arm track 1, record 4 bars, stop.
  3. Double-click the new item to open it in the MIDI editor and choose
     **View › Color notes by › Channel**.
- **Expect:** notes 60, 64, 67, 72 on channels 1-4.
- **Record:** notes arrived yes/no; any missing or stuck notes.
- **STOP if L3 fails** (track 2 gets no notes, or the recording is wrong).

### L4 (REAPER): which CCs and message types appear in the recording. Source: reaper §5. Six rows, each: awaiting user pass
- **Rows:** L4 CC 1, CC 11, CC 74, CC 20 (undefined), Pitch bend, Channel
  aftertouch.
- **Steps:** in the item recorded in L3, add CC lanes (click a lane's name to
  choose it) for **CC1**, **CC11**, **CC74**, **CC20**, **Pitch** and
  **Channel Pressure**.
- **Expect:** each lane holds data. The CCs show a stepped ramp from 0 up to
  112 every 8 notes; pitch alternates up and down. An empty lane means that
  message type didn't arrive.
- **Record:** present or absent, for each of the six.
- **Don't stop**, as in Live's L4.

---

## Part 2. Live, remaining rows

### Still with the test loop on (Live)

Restart Live with the test loop on if you quit it for REAPER, and reopen the set from the
Live setup.

#### L5: one MIDI channel per instrument track. Source: live11 §6. Status: awaiting user pass
- **Why:** the plug-in sends voice 1 on channel 1, voice 2 on channel 2, and
  so on. This checks whether Live lets a track listen to one channel.
- **Steps:** on track B, look for a way to pick a channel for the incoming
  MIDI (a third chooser, or channel entries in the lower **MIDI From**
  chooser). If Live offers one, make tracks B1-B4, each with **MIDI From**
  track A on channel 1, 2, 3 and 4 respectively, its own synth, and Monitor
  **In**.
- **Expect:** no assumption either way. If channels are offered: B1 plays
  only 60, B2 only 64, B3 only 67, B4 only 72.
- **Record:** exactly what Live offers; if it offers no channel choice, say
  so.

#### L6: does Live keep calling the plug-in while stopped? Source: live11 §7. Status: awaiting user pass
- **Why:** previewing a step with the transport stopped (R5) only works if
  Live keeps calling the plug-in while stopped.
- **Steps:** stop the transport (press Stop twice to return to the start).
  Leave track B on Monitor **In**. Watch track B's MIDI meter and run `report`
  twice.
- **Expect:** this is a question, not a requirement. With the test loop on, while
  stopped, the test loop plays an octave lower (C3 E3 G3 C4).
- **Record:** does track B keep playing the lower test loop (yes/no)? Are
  **`callsStopped`** and **`notesOn`** / **`notesOff`** rising (yes/no each)?

#### L7: the timing information Live sends (three rows: fields, loop, tempo and time signature). Source: live11 §8. Each: awaiting user pass
- **Steps:**
  1. **Fields:** play with the loop off. Run `report` and copy
     **`flagsLatest`**, **`flagsSeen`**, **`tempo`**, **`timeSig`**,
     **`ppq`** and **`bar`**.
  2. **Loop:** set the loop brace over bars 1-2, turn the loop on, and play
     through two loops. Run `report`: **`flagsLatest`** should now include
     `kCycleActive`, and **`cycle`** should read the loop's start and end.
  3. **Tempo and time signature:** set the tempo to 97 BPM and the time
     signature to 7/8, play, and run `report`.
- **Record:** the values from step 1; whether `kCycleActive` appears and what
  `cycle` reads; whether `tempo` and `timeSig` follow your change; paste the
  full `report` output from step 3.

#### Editor never opened, open, closed (three rows; RESULTS.md gives them no ID, shown as "-"). Source: live11 §9. Each: awaiting user pass
- **Steps:**
  1. Delete the plug-in from track A, drag a fresh one on, don't open its
     editor, and play.
  2. Open the editor and play.
  3. Close the editor and play.
- **Expect:** `report` keeps updating in all three states, editor open or
  not. In state 2 the editor's own pattern replaces the test loop: that's
  expected.
- **Record:** track B gets notes yes/no, for each of the three states.

#### L8: freeze and export (two rows). Source: live11 §10. Each: awaiting user pass
- Delete the plug-in and drag a fresh one onto track A first: the test loop
  stopped when you opened the editor above.
- **Freeze:** right-click track A › **Freeze Track**. Play: does track B
  still get notes? Arm track B and record 2 bars: does the clip hold
  anything? Then unfreeze track A.
- **Export:** **File › Export Audio/Video**, Rendered Track **Keys** (or
  Master), length 4 bars, **real-time** off. Listen to the file.
- **Record:** freeze: track B plays and records yes/no. Export: the file
  contains the test loop at the right tempo yes/no.

### L9, L10 and set save/reopen (Live): answered by later rows

These three RESULTS.md rows were written for the old status page. The editor
rows later on answer them, so you don't need the status page:
- **L9 keys** = E3's result and **L9 DPI** = E5's result: copy them across.
  Only if E1 fails (the editor doesn't appear), run them on the status page
  instead: start Live with the status page on, open the plug-in window, click the **Typing
  test** box and type letters, numbers and Space; then set Windows display
  scaling to 150 % and reopen the window with **Auto-Scale Plug-In Window**
  on and off (right-click the device title bar).
- **Set save/reopen** = S1's restores and failures: copy them across.
- **L10** runs after E7 (below).

### Normal start (Live)

Quit Live and start it normally (see "Start the host the right way").

**Set up once, for all the rows from here on:** load Puncher on track A and route track
B as in the Live setup. In the editor, build one pattern and keep it:
voices 1-4 on MIDI channels 1-4; at least two voices playing notes; one step
with a CC 1 envelope, one with a CC 74 envelope and one with a CC 20
envelope. On track B, put a MIDI monitor in front of the synth (a Max for
Live MIDI monitor, or any MIDI monitor VST) so you can see each message that
arrives. Save the set. Run `report` after every row.

#### T1: start and stop (L6). Source: live11 §15.1. Status: awaiting user pass
- **Steps:** arm track B. Play from bar 1 for 2 bars and stop in the middle
  of a note. Do it 3 times.
- **Expect:** each take, track B plays the pattern from bar 1, goes silent at
  stop with no note left sounding, and plays the same notes at the same places.
  Nothing plays while stopped.
- **Record:** **`callsStopped`** rising while stopped; the notes in each take.

#### T2: loop (L7). Source: live11 §15.2. Status: awaiting user pass
- **Steps:** loop bars 1-2 and play four passes.
- **Expect:** every pass is the same, with no note left sounding at the loop
  point.
- **Record:** **`loopWraps`** rising (Live reports the loop) or **`seeks`**
  rising (it doesn't; then notes at the loop point may be up to one audio
  buffer late).

#### T3: tempo automation (L7). Source: live11 §15.3. Status: awaiting user pass
- **Steps:** on the Master track, draw a Song Tempo automation ramp from 90 to
  140 BPM over 4 bars, then play.
- **Expect:** the notes speed up with the tempo; none doubled or missing.
- **Record:** **`seeks`** before and after; it must not rise during the ramp.

#### T4: time-signature change (L7). Source: live11 §15.4. Status: awaiting user pass
- **Steps:** add a 7/8 time-signature marker at bar 3 and play through it.
- **Expect:** the pattern carries on with no restart or gap (Puncher counts
  in quarter notes, not bars).
- **Record:** gap or restart, yes/no.

#### T5: jumping the playhead (L7). Source: live11 §15.5. Status: awaiting user pass
- **Steps:** while playing, click somewhere else in the arrangement, jump to
  a locator, and drag the playhead.
- **Expect:** no note left sounding; the pattern picks up from where the
  playhead lands.
- **Record:** **`seeks`** rises by one per jump.

#### T6: export (L8). Source: live11 §15.6. Status: awaiting user pass
- **Steps:** **File › Export Audio/Video**, bars 1-5, real-time off, Rendered
  Track = track B. Also record bars 1-5 of track B in real time, and compare
  the two.
- **Expect:** the same notes in both.
- **Record:** same yes/no; was **`offline`** 1 during the export?

#### T7: freeze (L8). Source: live11 §15.7. Status: awaiting user pass
- **Steps:** freeze track A and play; then arm track B and record from the
  frozen track A.
- **Record:** does track B still get notes, and do they match T1?

#### R1: two-track routing (L3). Source: live11 §16.1. Status: awaiting user pass
- **Steps:** play 4 bars and read the MIDI monitor. Then arm track B and
  record.
- **Expect:** the monitor shows notes on channels 1-4, the synth plays them,
  and the recorded clip holds them.
- **Record:** **`notesOn`** rising; what the monitor showed.

#### R2: one channel per track (L5). Source: live11 §16.2. Status: awaiting user pass
- **Steps:** add tracks C and D, each with **MIDI From** track A › Puncher.
  Check whether the lower chooser can pick a single channel (for example
  "Ch. 2"). If it can, set C to channel 1 and D to channel 2.
- **Expect:** if channels are offered, each track plays only its voice.
- **Record:** what Live offers. If it offers no channel choice, say so; the
  fallback is one multitimbral synth, or a channel filter on track B.

#### R3: recording track A's clip into a pattern (notes only). Source: live11 §16.3. Status: awaiting user pass
- **Steps:**
  1. Put a MIDI clip with a few notes on track A.
  2. In the editor press **Record**, start the transport and let the clip
     play. Then press Ctrl+Z in the editor.
  3. Repeat with the transport stopped, playing the notes from a keyboard
     (Live's computer MIDI keyboard or a MIDI keyboard) into track A.
- **Expect:** the notes land in the steps the editor is recording into; one
  undo removes the whole take.
- **Record:** **`inputNotes`** rising. CC input (**`inputCCs`**) isn't
  supported in this build, so it isn't tested.

#### R4: recording the plug-in's output onto track B. Source: live11 §16.4. Status: awaiting user pass
- **Steps:** arm track B and record 4 bars while playing.
- **Expect:** the same notes, channels and CC lanes as R1; no note left
  sounding at the end of the clip.

#### R5: previewing a step while stopped (L6). Source: live11 §16.5. Status: awaiting user pass
- **Steps:** with the transport stopped, click a step's preview (audition)
  control in the editor; quickly click another step's; then start the
  transport while a preview is sounding.
- **Expect:** track B plays the step once and stops at its end; the second
  click cuts off the first; starting the transport stops the preview at once.
  If nothing sounds, Live doesn't call the plug-in while stopped (see L6):
  record that.
- **Record:** **`auditionsStarted`** and **`auditionsEnded`**.

#### R6: panic. Source: live11 §16.6. Status: awaiting user pass
- **Steps:** while playing, with a long note sounding, press the editor's
  panic button.
- **Expect:** every note on track B stops. The monitor shows note-offs, then
  All Notes Off (CC 123) on each channel the pattern used. It stays silent
  until you press Play, jump the playhead, or the loop wraps.
- **Record:** **`allNotesOffSent`**.

#### R7: which CCs and message types reach track B (L4). Source: live11 §16.7. Status: awaiting user pass
- **Steps:** play the steps that have the CC 1, 74 and 20 envelopes and read
  the MIDI monitor.
- **Expect:** compare the CC numbers the monitor shows with
  **`ccNumbersSent`**. The plug-in sends only notes and CCs (no program
  change, pitch bend or aftertouch). The CC values and channels should arrive
  unchanged.
- **Record:** the CC numbers seen; any other message types seen. If some CCs
  are missing, the fallback is a decision in PLAN.md's Open decisions, not a
  plug-in fix.

#### R8: recording with the editor closed (notes only). Source: live11 §16.8. Status: awaiting user pass
- **Steps:**
  1. Press **Record** in the editor, close the plug-in window, play track A's
     clip with the transport running, then reopen the window.
  2. Repeat, but this time save the set before reopening the window, then
     reload the set.
- **Expect:** run 1: it was still recording and the notes landed as in R3.
  Up to 2048 messages are held while the window is closed; beyond that, the
  extra ones are counted in **`inputOverflow`**. Run 2: the take is expected
  to be lost (see the plug-in README, "Host MIDI").
- **Record:** what happened in each run.

#### R9: dragging a step onto a clip slot. Source: new with this row. Status: awaiting user pass
- **Steps:**
  1. In the editor, give step 1 a few notes, rest the pointer on it for a
     moment, then drag it out of the plug-in window and drop it on an empty
     clip slot of track B.
  2. Press Escape halfway through a second drag.
- **Expect:** run 1: a MIDI clip appears in the slot, named after the step
  (for example "Bassline step 1"), holding that step's notes; it plays
  through track B's synth. The cursor shows a copy (plus) sign over the
  slot. Run 2: nothing is dropped and the editor still works. If the first
  try drags nothing, try once more: the file is made when the pointer
  reaches the step.
- **Record:** what happened in each run, and the clip's name and notes.

#### P1: the parameters Live offers. Source: live11 §17.1. Status: awaiting user pass
- **Steps:** click **Configure** on the device's title bar, then touch each
  control in the editor: Hold, Sync, Flip, Transpose, the four mutes, Solo,
  and Accent (in Settings). Click **Configure** again to finish.
- **Expect:** the device lists exactly Hold, Sync, Flip, Transpose, Mute 1-4
  (Off/On), Solo (Off, Voice 1-4) and Accent (1-64 velocity, default 20),
  and since #570 Pace (32nd T … 16 Bars, default 8th), Notes per step (1-4,
  default 4) and Sync voices (Off/On). Nothing else: no "Bypass" and none of
  the 2,080 hidden MIDI CC parameters ("MIDI CC" unit).
- **Record:** exactly what Live lists.

#### P2: recording automation from the editor. Source: live11 §17.2. Status: awaiting user pass
- **Steps:** turn on **Automation Arm**, play, toggle Mute 2 and drag Accent
  in the editor. Then press Ctrl+Z.
- **Expect:** Live draws automation lanes for both, with the changes where
  you made them; **`hostGestures`** rises once per change; undo removes a
  change.

#### P3: automation playback. Source: live11 §17.3. Status: awaiting user pass
- **Steps:** turn off Automation Arm. Play the lanes from P2 with the editor
  open. Then draw a Mute 1 lane that turns on and off again within one beat.
- **Expect:** the editor's controls follow the lanes; voice 2 goes silent and
  comes back as its lane says; no new automation is written (**`hostGestures`**
  doesn't rise); notes inside the short Mute 1 gap are muted.

#### P4: save and reopen. Source: live11 §17.4. Status: awaiting user pass
- **Steps:** with parameters changed from their defaults and the lanes in
  place, save the set, close it, and reopen it.
- **Expect:** the values and lanes are back, and playback matches P3.

#### P5: automation with the editor closed. Source: live11 §17.5. Status: awaiting user pass
- **Steps:** close the plug-in window and play the lanes; then reopen it.
- **Expect:** track B follows the lanes (mutes, accent) with the window
  closed; when reopened, the window shows the current values.

#### P6: offline export with automation (L8). Source: live11 §17.6. Status: awaiting user pass
- **Steps:** export with **File › Export Audio/Video** (or freeze track A)
  with the lanes active.
- **Expect:** the notes match a real-time recording of track B over the same
  bars, muted gaps included; **`offline`** is 1.
- **Record:** also **`paramChanges`**, **`paramSplits`** and
  **`hostGestures`** after P1-P6.

#### P7: a drag is one lane and one undo (#570). Source: new with this row. Status: not run
- **Steps:** turn on **Automation Arm** and play. In Settings, drag Accent's
  field up and down for a couple of seconds without letting go, then let go.
  Press Ctrl+Z once.
- **Expect:** one smooth Accent lane over the drag (not a staircase of
  separate edits); **`hostGestures`** rises by 1 for the whole drag; the one
  Ctrl+Z removes the whole drag.
- **Record:** the lane's shape, the `hostGestures` change, what Ctrl+Z undid.

#### P8: Pace, Notes per step and Sync voices as parameters (#570). Source: new with this row. Status: not run
- **Steps:** with **Automation Arm** on and playing, change Pace, Notes per
  step and Sync voices in the editor. Turn off Automation Arm and play the
  lanes with the editor open, then closed, then reopen it. Open a set saved
  by a build before #570.
- **Expect:** a lane for each; on playback the editor's fields follow the
  lanes, open or closed (reopened, it shows the current values), and track B
  plays the new pace a little after each lane point (an idle tick, tens of
  ms; not at the point's sample). Undo in the editor still has the edits
  made before playback. The older set opens unchanged, these three at its
  patch's values.
- **Record:** whether each lane moves its field; how late the pace change
  sounds; the older set's values.

#### P9: binding a control to a knob (#570). Source: new with this row. Status: not run
- **Steps:** set track A's MIDI From to a controller keyboard with knobs.
  Right-click Mute 2 in the editor, choose **Bind to CC**, turn a knob.
  Turn it again; open **Settings › MIDI**. With **Automation Arm** on and
  playing, turn the knob. Arm Record in the editor and turn it once more.
  Save the set as a device preset too, and reopen both.
- **Expect:** after the first turn Settings › MIDI lists Mute 2 with the
  knob's CC and channel; turning it past half mutes voice 2 and back
  unmutes it; a Mute 2 lane is recorded from the knob (one gesture per
  turn); the recorder still records the knob's CC as before; the binding
  comes back with the set and with the preset; Remove there ends it.
- **Record:** what Settings › MIDI shows, whether the lane records, whether
  the recording still has the CC.

#### P10: a bound CC from a clip (#570). Source: new with this row. Status: not run
- **Steps:** bind Accent to CC 20 as in P9. In a track A clip, draw a CC 20
  envelope (the clip's MIDI Ctrl envelopes) and play it.
- **Expect:** the Accent field follows the envelope, the accent heard on
  track B changes with it, and no MIDI CC entry appears among the device's
  automation choices.
- **Record:** whether Accent follows, and what the automation chooser lists.
- **Then (review of #573-#576):** bind Pace to a knob and turn it slowly
  with **Automation Arm** on; then drag Accent in Settings quickly.
- **Expect:** each field moves one way with the knob or the drag and never
  steps back for a moment. Native tells Live each value, and Live hands it
  back through the parameter queue; a value handed back later than the next
  move would be adopted as host automation and pull the field back until
  the newer one arrives (nothing headless can show Live's timing).
- **Record:** whether a field ever steps back while it is being moved.

#### S1: reopening a saved set without opening the editor. Source: live11 §13.3. Status: awaiting user pass
- **Steps:**
  1. In the editor, change the tempo, three steps and one voice's rhythm
     (Presets), and turn on Flip. Close the editor.
  2. Play, and note what track B plays.
  3. Save the set, quit Live, start Live again normally and reopen the set.
     Don't open the editor.
  4. Run `report`, then play. Then open the editor.
- **Expect:** **`stateRestores`** is 1 or more, **`stateRestoreFailures`** is
  0 and **`stateError`** is empty; track B plays what it played before saving
  (a reopened set starts from its saved random seed); the editor shows your
  changes.
- **Record:** the three values; whether playback matched; the `build` value.

#### S2: Live device preset. Source: live11 §13.4. Status: awaiting user pass
- **Steps:** save a device preset (the save icon on the device title bar).
  Load it from the browser (**User Library**) onto a new MIDI track and open
  its editor. Then, while playing, load a different Puncher preset onto that
  device.
- **Expect:** the preset brings the same pattern; switching presets while
  playing leaves no note stuck on its track B.

#### S3: duplicated track. Source: live11 §13.5. Status: awaiting user pass
- **Steps:** select the Puncher track and press Ctrl+D.
- **Expect:** both tracks play the same; an edit in one copy's editor doesn't
  appear in the other.

#### S4: damaged saved data. Source: live11 §13.6. Status: awaiting user pass
- **Steps:**
  1. **File › Save Live Set As** `corrupt.als`.
  2. A `.als` file is gzip-compressed XML. Rename it to `corrupt.gz` and
     extract it with 7-Zip.
  3. In the extracted XML, find the Puncher device's `<ProcessorState>` hex
     string. Change two hex digits in the middle.
  4. Compress it back with 7-Zip (gzip format), name it `corrupt.als`, and
     open it in Live.
  If you can't find the hex string, skip the row and say so.
- **Expect:** no crash; Puncher loads with a fresh default pattern; `report`
  shows **`stateRestoreFailures`** of 1 or more and a **`stateError`** such as
  "checksum mismatch".

#### E1: the editor loads with no network. Source: live11 §14.1. Status: awaiting user pass
- **Steps:** turn the network off (Wi-Fi off or cable out), then open the
  editor.
- **Expect:** the Puncher editor (step grid, voice lanes), not an error or
  blank screen.
- **Record:** roughly how long it took to appear. Turn the network back on.

#### E2: keyboard focus. Source: live11 §14.2. Status: awaiting user pass
- **Steps:** click a step, press Tab a few times; click Live's arrangement
  view, then click back into the editor and press Tab again.
- **Expect:** a visible focus ring moves through the editor's controls and
  stays inside the editor.
- **Record:** does the editor get the keys again after you click back in?

#### E3: which keys Live keeps for itself. Source: live11 §14.3. Status: awaiting user pass
- **Steps:** with Live's computer MIDI keyboard on (the keyboard button at the
  top right, or press M), then off, try in the editor: letters and digits in
  the patch name field, Space, Backspace and Delete, the arrow keys, Enter and
  Escape in a dialog, Ctrl+Z and Ctrl+Shift+Z.
- **Record:** which keys reach the editor and which Live takes instead. Each
  key Live takes needs an on-screen alternative in the editor.

#### E4: resizing. Source: live11 §14.4. Status: awaiting user pass
- **Steps:** drag the plug-in window's edge or corner smaller, then larger.
- **Expect:** the layout rearranges to fit (a phone-style layout below about
  640 px wide); nothing is cut off or blank.
- **Record:** does Live let you resize the window at all?
- **Then (#454):** leave it at a size you'll recognise, close the editor and
  reopen it; then save the set, quit Live and reopen the set.
- **Expect:** the editor reopens at the size you left it each time, not
  1024×720. A second Puncher keeps its own size.

#### E5: 150 % display scaling. Source: live11 §14.5. Status: awaiting user pass
- **Steps:** set Windows display scaling to 150 % (**Settings › System ›
  Display › Scale**). Open the editor with **Auto-Scale Plug-In Window** on,
  then off (right-click the device title bar).
- **Expect:** text is sharp, the window is the right size, and clicks land
  where the pointer is.

#### E6: closing and reopening the editor. Source: live11 §14.6. Status: awaiting user pass
- **Steps:** change the tempo and a step, close the editor and reopen it. Do
  it again while playing. Then open and close it 10 times quickly while
  playing.
- **Expect:** your changes are still there; track B's notes never stop or
  stutter.

#### E7: two copies of the plug-in. Source: live11 §14.7. Status: awaiting user pass
- **Steps:** add a second Puncher on another MIDI track and open both
  editors.
- **Expect:** an edit in one doesn't appear in the other.
- **Then (#569):** in each editor pick a different theme (**Settings ›
  Theme**), with both editors open. Save the set, quit Live and
  reopen it; duplicate one Puncher's track; add a third Puncher.
- **Expect:** each Puncher keeps its own theme while the other's changes, and
  after reopening; the duplicate starts with its original's theme and can be
  changed on its own; the new one starts with the theme last picked.

#### L10: where the editor stores its browser data. Source: live11 §12. Status: awaiting user pass
- **Steps:** run, in PowerShell:
```powershell
Test-Path $env:LOCALAPPDATA\Puncher\dev\WebView2
Get-ChildItem "E:\ProgramData\Ableton\Live 11 Suite\Program" -Filter *WebView2*
```
- **Expect:** the first prints `True`; the second lists nothing (the plug-in
  mustn't create files next to Live's program).
- **Record:** both outputs.

#### E8: the editor never affects timing (in RESULTS.md's "Bypass and unload" section). Source: live11 §14.8. Status: awaiting user pass
- **Steps:** while playing, drag the editor window around and resize it for
  10 seconds.
- **Expect:** track B's notes stay in time.

#### B1-B4: device off, removal, reload and many copies (#431; RESULTS.md section "Bypass and unload"). Each: awaiting user pass
The automated host test already checks the plug-in's side of these
(budgets.md, validator/default.txt). These rows check what Live does.
- **B1, device off while notes sound.** Play a clip with long notes. Mid-note,
  click Puncher's device on/off button. Wait 2 bars, then turn it back on.
  - Expect: no note keeps sounding on track B while it's off or after it comes
    back; playback resumes in time.
  - Record: whether track B's held note stopped when you turned the device off
    (Live does that, not the plug-in), and **`forcedNoteOffs`** (expect 0).
- **B2, removing it while playing.** Play, delete the Puncher device (or its
  track), then press Ctrl+Z.
  - Expect: no crash; no note stuck on track B; after undo it plays the same
    pattern again.
  - Record: what track B did, and `report` after the undo.
- **B3, closing and reopening the set.** Save the set, **File › New Live
  Set**, reopen the saved set, play. Do it 3 times.
  - Expect: the pattern and controls come back each time; no crash; Live's
    memory in Task Manager doesn't grow with each cycle.
  - Record: Live's memory before and after the 3 cycles.
- **B4, eight copies.** Eight MIDI tracks, each with Puncher playing a
  different pattern (the demo, or edits of it) into its own synth track, at
  your normal buffer size, for 5 minutes.
  - Expect: no audio dropouts or stuck notes; Live's CPU meter barely moves
    because of Puncher.
  - Record: buffer size, sample rate, Live's CPU meter reading, any dropout.

---

## Part 3. REAPER, remaining rows

The steps match Part 2, and so do the `report` fields. The REAPER pass is for
diagnosis only: whether a release supports a host is decided by Live.

### Still with the test loop on (REAPER)

Start REAPER with the test loop on and use the project from the REAPER setup, with a
plug-in whose window hasn't been opened.

#### L5: one MIDI channel per instrument track. Source: reaper §6. Status: awaiting user pass
- **Steps:** change the track 1 → track 2 send's MIDI from **All → All** to
  **1 → All**. Add tracks 3 and 4, each with ReaSynth, and sends from track 1
  with MIDI **2 → All** and **3 → All**.
- **Record:** does each track play only its own note (60, 64, 67)?

#### L6: does REAPER keep calling the plug-in while stopped? Source: reaper §7. Status: awaiting user pass
- **Steps:** stop playback. Does track 2 keep playing the test loop an octave
  lower? If nothing sounds, turn on record-arm monitoring on track 2, try
  again, and note that you did. Run `report` twice.
- **Record:** plays while stopped yes/no; **`callsStopped`** and
  **`notesOn`** / **`notesOff`** rising yes/no.

#### L7: the timing information REAPER sends (three rows). Source: reaper §8. Each: awaiting user pass
- **Steps:** as Live's L7: copy **`flagsLatest`**, **`flagsSeen`**,
  **`tempo`**, **`timeSig`**, **`ppq`** and **`bar`** while playing. Make a
  2-bar time selection, turn on **Repeat**, play two loops, and record
  **`cycle`** and whether `kCycleActive` appears. Set the tempo to 97 and the
  time signature to 7/8, and paste the full `report` output.

#### Notes with the editor never opened, open, closed (one row; RESULTS.md gives it no ID, shown as "-"). Source: reaper §9. Status: awaiting user pass
- **Steps:** remove the plug-in and add it again without opening its window,
  and play (does track 2 get notes?). Open the FX window, play. Close it,
  play.
- **Record:** track 2 gets notes yes/no in each state.

#### L8: offline render. Source: reaper §10. Status: awaiting user pass
- **Steps:** re-add a fresh plug-in first (opening the window above stopped
  the test loop). **File › Render**: source **Master mix**, bounds **Time
  selection** (4 bars), **Full-speed offline**. Listen to the file. If the
  figure is missing or at the wrong tempo, render again with **1x offline**.
- **Record:** the result of each render you did.

### L9, L10 and project save/reopen (REAPER): answered by later rows

As in Live: **L9** = E3's and E5's results. Only if E1 fails, run L9 on the
status page (start REAPER with the status page on): type in the **Typing test** box, try the FX window's
**+** menu › **Send all keyboard input to plug-in**, and check 150 % scaling.
**Project save/reopen** = S1's restores and failures. **L10** runs after
E1-E7 (below).

### Normal start (REAPER)

Quit REAPER and start it normally. Build the same pattern as Live's normal-start
setup (voices 1-4 on channels 1-4, notes on two voices, CC 1, 74 and 20
envelopes). Track 2 gets track 1's MIDI through the send. Add
**ReaControlMIDI** to track 2 before ReaSynth and click **Show log**: that's
the MIDI monitor for these rows.

#### T1-T5: start/stop (L6), loop (L7), tempo automation (L7), time signature (L7), jumping the playhead (L7). Source: reaper §15.1-5. Each: awaiting user pass
- **T1:** play from the start and stop mid-note, 3 times. Expect the same
  notes each take, no note left sounding, nothing while stopped.
- **T2:** make a 2-bar time selection, turn on **Repeat**, play four passes.
  Expect every pass the same, no note left sounding at the loop point. Record
  **`loopWraps`** (REAPER reports the loop) or **`seeks`** (it doesn't).
- **T3:** draw a tempo envelope ramp from 90 to 140 over 4 bars. Expect the
  notes to follow, none doubled or missing; **`seeks`** doesn't rise.
- **T4:** add a 7/8 marker at bar 3. Expect no restart or gap.
- **T5:** click in the ruler while playing and jump to markers. Expect no
  note left sounding, the pattern picks up where the playhead lands, and
  **`seeks`** rises by one per jump.

#### T6, T7: render (L8) and freeze (L8). Source: reaper §15.6-7. Each: awaiting user pass
- **T6:** **File › Render** bars 1-5, **Full-speed offline**, including track
  2's synth. Expect the same notes as a real-time recording; **`offline`** is
  1.
- **T7:** freeze track 1 (**Track › Freeze tracks**) and play: does track 2
  still get notes? Also try **Apply track FX to items as new take (MIDI
  output)** on track 1, and compare its MIDI with T1.

#### R1, R2: two-track routing (L3) and per-channel sends (L5). Source: reaper §16.1-2. Each: awaiting user pass
- **R1:** play 4 bars. Expect the log to show notes on channels 1-4, and
  ReaSynth to play them.
- **R2:** add tracks 3 and 4, each with a send from track 1 whose MIDI is set
  to one source channel (1 and 2). Expect each to play only its voice.

#### R3, R4: recording track 1's item into a pattern (notes only), and recording the plug-in's output. Source: reaper §16.3-4. Each: awaiting user pass
- **R3:** put a MIDI item with notes on track 1. Press **Record** in the
  editor and play the item with the transport running; then again with the
  transport stopped, playing a keyboard into track 1. Expect the notes to land
  in the steps being recorded, and one undo to remove the take. Record
  **`inputNotes`**. CC input (**`inputCCs`**) isn't supported in this build,
  so it isn't tested.
- **R4:** record track 1's **Record: output (MIDI)** for 4 bars. Expect the
  recording to match R1, with no note left sounding.

#### R5, R6: previewing a step while stopped (L6), and panic. Source: reaper §16.5-6. Each: awaiting user pass
- **R5:** with playback stopped, preview a step in the editor. Expect it to
  play once; previewing another step cuts it off; pressing Play cuts it off.
  If nothing sounds, REAPER isn't calling the plug-in while stopped: record
  that. Record **`auditionsStarted`** and **`auditionsEnded`**.
- **R6:** press panic while playing. Expect note-offs, then CC 123 on each
  channel used, in the log; silence until Play, a jump or a loop. Record
  **`allNotesOffSent`**.

#### R7, R8: which CCs and message types arrive (L4), and recording with the editor closed. Source: reaper §16.7-8. Each: awaiting user pass
- **R7:** compare the CC numbers in the log with **`ccNumbersSent`**, and list
  any other message types (none expected besides notes and CCs).
- **R8:** press **Record**, close the FX window, play R3's item, reopen the
  window. Expect it was still recording and the take landed. Repeat, but save
  the project before reopening the window and then reload the project: the
  take is expected to be lost (plug-in README, "Host MIDI").

#### R9: dragging a step onto the arrange view. Source: new with this row. Status: awaiting user pass
- **R9:** drag a step with notes out of the FX window and drop it on track
  2 in the arrange view. Expect a MIDI item named after the step, holding
  its notes. Press Escape halfway through a second drag: nothing is dropped.

#### P1-P6: parameters and automation envelopes. Source: reaper §17. Six rows, each: awaiting user pass
- **P1:** open the FX window's **Param** menu (or the track's envelope
  button). Expect exactly Hold, Sync, Flip, Transpose, Mute 1-4 (Off/On), Solo
  (Off, Voice 1-4) and Accent (1-64 velocity, default 20), nothing else.
  Record exactly what REAPER lists.
- **P2:** set the track's automation mode to **Write** (then try **Touch** and
  **Latch**), play, and toggle Mute 2 and change Accent in the editor. Expect
  envelopes to record the changes, **`hostGestures`** to rise once per change,
  and undo to remove a change.
- **P3:** set the mode to **Read**. Expect the editor to follow, voice 2 to go
  silent where its envelope says, and no new points to be written. A Mute 1
  envelope that turns on and off within one beat mutes the notes in that gap.
- **P4:** save the project and reopen it. Expect the values and envelopes to
  be back, and playback to match P3.
- **P5:** close the FX window and play. Expect the envelopes still apply;
  reopening the window shows the current values.
- **P6:** render (or freeze) with the envelopes. Expect the notes to match a
  real-time recording, gaps included; **`offline`** is 1. Record
  **`paramChanges`**, **`paramSplits`** and **`hostGestures`**.

#### S1-S4: saved state. Source: reaper §13. Four rows, each: awaiting user pass
- **S1:** change the tempo, three steps and one voice's rhythm, turn on Flip,
  close the editor, and note what track 2 plays. Save, quit REAPER, start it
  again normally, and reopen the project without opening the FX window.
  Expect **`stateRestores`** 1 or more, **`stateRestoreFailures`** 0,
  **`stateError`** empty; track 2 plays as before; your changes are there
  when you open the editor. Record the `build` value.
- **S2:** in the FX window, **Presets › Save preset**. Add a second Puncher on
  a new track and load that preset: it has the same pattern. Load another
  preset while playing: no stuck notes.
- **S3:** duplicate the track. Edits in one copy don't appear in the other.
- **S4:** **File › Save project as** `corrupt.rpp`. Open it in a text editor,
  find the Puncher `<VST3 ...>` block, and change one character in the middle
  of its base64 lines without changing the line's length. Open the project in
  REAPER. Expect no crash, a fresh default pattern, and a
  **`stateRestoreFailures`** of 1 or more with a **`stateError`** in
  `report`.

#### E1-E7: the editor. Source: reaper §14. Seven rows, each: awaiting user pass
- **E1:** with the network off, the editor appears.
- **E2:** Tab moves a visible focus ring through the controls.
- **E3:** record which keys reach the editor, with and without **Send all
  keyboard input to plug-in** (FX window **+** menu).
- **E4:** resize the FX window; the layout rearranges to fit.
- **E5:** at 150 % display scaling: sharp text, right size, clicks land under
  the pointer.
- **E6:** changes survive closing and reopening; 10 quick open/close cycles
  while playing never interrupt track 2's notes.
- **E7:** an edit in one copy's editor doesn't appear in the other.
- REAPER's checklist has no E8 row.

#### L10: where the editor stores its browser data. Source: reaper §12. Status: awaiting user pass
- **Steps:**
```powershell
Test-Path $env:LOCALAPPDATA\Puncher\dev\WebView2
Get-ChildItem "E:\Program Files\REAPER (x64)" -Filter *WebView2*
```
- **Expect:** the first prints `True`; the second lists nothing next to
  reaper.exe.

#### B1-B4: bypass, removal, reload and many copies (#431; RESULTS.md section "Bypass and unload"). Each: awaiting user pass
- **B1, bypass while notes sound.** Play; mid-note, tick the FX window's
  bypass checkbox (or the track's FX bypass); wait 2 bars; un-bypass. Expect no
  note keeps sounding on track 2, and playback resumes in time. Record what
  track 2 did, and **`forcedNoteOffs`** (expect 0).
- **B2, removing it while playing.** Play, remove Puncher from the FX chain,
  then **Edit › Undo**. Expect no crash, nothing stuck, and the same pattern
  after undo.
- **B3, closing and reopening the project.** Save, **File › Close project**,
  reopen, play; 3 times. Expect the state back each time, no crash, and
  REAPER's memory in Task Manager not growing with each cycle. Record memory
  before and after. Also try with **Options › Preferences › Plug-ins ›
  "Allow complete unload of VST plug-ins"** on, and say which setting you
  used.
- **B4, eight copies.** Eight tracks with Puncher, each sending to its own
  synth track, 5 minutes at your normal buffer size. Expect no dropouts or
  stuck notes, and REAPER's Performance Meter (**View › Performance Meter**)
  to show little for Puncher. Record buffer size, sample rate and the meter.

---

## Part 4. Packaging (a clean machine)

Source: [packaging/CHECKLIST.md](packaging/CHECKLIST.md) (#432). This tests
the installable zip as a user would get it, on a computer that has none of
the development tools. PKG1-PKG7 are this file's labels for that checklist's
steps 1-7; [packaging/RESULTS.md](packaging/RESULTS.md) gives them names.
Each: awaiting user pass.

**The machine:** Windows 10 version 1909 (build 18363) or later, 64-bit. A
fresh virtual machine or Windows Sandbox is ideal. It must have no Node,
Rust, Visual Studio or VST SDK, no copy of the repository, no developer PATH
entries, no SoundFont and no dev server. Install Live 11 on it. Disconnect it
from the internet once the package is copied over.

**The package:** `Puncher-<version>-<commit>-win64.zip`, from the
`vst3-package` artifact of the CI run (or built locally with
`node scripts/vst3/package.mjs`). On the clean machine, check its fingerprint
matches the one in `SHA256SUMS.txt`:
`Get-FileHash .\Puncher-*-win64.zip`. Unzip it and open PowerShell in the
unzipped folder.

- **PKG1, install for all users.** Quit Live. In an administrator PowerShell
  window: `powershell -ExecutionPolicy Bypass -File .\Install-Puncher.ps1`.
  Expect `C:\Program Files\Common Files\VST3\PuncherDev.vst3` to exist and the
  output to include a WebView2 line. In Live, **Preferences › Plug-Ins ›
  Rescan**; **Puncher (dev)** appears under **Plug-Ins › VST3**. Load it on a
  MIDI track; the editor shows (not blank, not the status page). Edit the
  pattern and save the set as `pkg-test.als`.
- **PKG2, upgrade.** Quit Live; run the installer from a newer package (or the
  same one again). Expect "Upgraded ..." and a `PuncherDev.vst3.previous`
  folder beside the plug-in; `pkg-test.als` opens with your pattern.
- **PKG3, roll back.** Quit Live; run `.\Install-Puncher.ps1 -Rollback`.
  Expect the set still opens with the pattern intact.
- **PKG4, uninstall.** Quit Live; run `.\Install-Puncher.ps1 -Uninstall` and
  rescan in Live. Expect Puncher gone; `pkg-test.als` opens with the plug-in
  marked missing, without a crash; `%LOCALAPPDATA%\Puncher` and the `.als`
  are still there. Reinstall and reopen the set: the pattern is back.
- **PKG5, install for one user.** In a normal (not administrator) window:
  `.\Install-Puncher.ps1 -Scope User`. In Live turn on **Use VST3 Plug-In
  Custom Folder**, choose `%LOCALAPPDATA%\Programs\Common\VST3`, and rescan:
  Puncher appears. Uninstall with `.\Install-Puncher.ps1 -Uninstall -Scope User`.
- **PKG6, WebView2 missing.** On a machine or Sandbox without the WebView2
  Runtime (this command fails there:
  `Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'`):
  the installer warns but still installs; in Live the plug-in loads and plays,
  the editor window is empty, and Live doesn't crash. Install the WebView2
  "Evergreen Standalone Installer" (offline) and reopen the editor: it shows.
- **PKG7, oldest supported Windows.** If you have a Windows 10 1909 machine or
  VM, repeat PKG1 on it. Otherwise record the oldest Windows build you
  tested on.

---

## Row count summary

| Group | Rows |
| --- | --- |
| Gates, Live (L1, L2, L3, L4 x6) | 9 (4 gates) |
| Gates, REAPER (L1, L2, L3, L4 x6) | 9 (4 gates) |
| Live remaining, test loop on (L5, L6, L7 x3, editor state x3, L8 x2) | 10 |
| Live remaining: L9 x2, L10, save/reopen (normal start; three copied from E3, E5, S1) | 4 |
| Live remaining, normal start (T x7, R x8, P x10, S x4, E x7, E8, B x4) | 40 + E8 |
| REAPER remaining, test loop on (L5, L6, L7 x3, editor state, L8) | 7 |
| REAPER remaining: L9, L10, save/reopen (normal start; two copied from E3/E5, S1) | 3 |
| REAPER remaining, normal start (T x7, R x8, P x6, S x4, E x7, B x4) | 36 |
| Packaging (PKG1-PKG7) | 7 |
| **Total** | **127** (Live 65, REAPER 55, packaging 7) |

Live's 65 = the 56 rows in live11/RESULTS.md, plus P7-P10 (#570, here only),
E8 (in the checklist; its
RESULTS.md line is in "Bypass and unload") and B1-B4 (#431, in RESULTS.md's
"Bypass and unload" section; REAPER's B rows likewise). Stop gates: 6 (L1-L3
for each host). L4 (six rows per host) is measured with the gates but never
stops the pass.

## If a row can't be done

Write **not run** and why: missing hardware, the host lacks the feature, a
gate above it failed, or you ran out of time. Never write "pass" for a row you
didn't watch. If a step names a control your host version doesn't have,
record what the host offers instead. If a stop gate (L1, L2 or L3) failed,
mark every row below it **not run (gate Lx failed)** and stop: don't skip
ahead to rows that depend on it.
