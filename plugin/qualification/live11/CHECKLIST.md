# Ableton Live 11 Suite qualification pass (#422)

For the user to run. It answers L1–L10 from PLAN.md ("Live 11 risks") in one
session of about 45 minutes. Write what you see into [RESULTS.md](RESULTS.md)
(or paste notes in the PR and an agent will transcribe them). Background on
the plug-in, the install options and the MIDI pattern is in
[../README.md](../README.md).

Host under test: **Ableton Live 11 Suite**, installed at
`E:\ProgramData\Ableton\Live 11 Suite\Program`, Windows 11 x64.

## 0. Before you start

1. Build: `pnpm vst3:build` (and, for step 3b only,
   `pnpm vst3:build --experiment-silent-stereo-out`).
2. Close Live. Install (`../README.md`, option A per-user or B system).
3. Open Live. **Help › About Live**: write the exact build (11.3.x) into
   RESULTS.md. Also note Preferences › Audio: driver type, sample rate and
   buffer size.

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
   Total** must keep rising, **Audio outputs** must read `0 (no audio buses)`.
2. Track A's audio meter stays empty (the plug-in has no audio output).
3. If the plug-in was not listed, would not load, or **Total** stays 0, L1
   failed: run 3b and record both.

**3b. L1 comparison (only if step 3 failed, or to confirm a difference).**
Install the experiment bundle (`../README.md`), rescan, put
**Puncher (dev) EXPERIMENT silent out** on a new MIDI track C and route a
track D from it like track B. Record whether C is processed and D receives
notes while A/B do not. Do not keep the experiment installed afterwards.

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
anything. Until #427 drives track B from the engine, the notes on B are the
test figure, so "plays the same" in S1 can only be judged once #427 is in
the build you test; record which build you used.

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

## 15. Decisions this pass informs

- **L1**: if zero buses fail in Live and the experiment works, decide
  whether a silent stereo output bus is acceptable (PLAN.md, Open decisions).
- **Dev install location**: per-user custom folder (option A) or system
  folder (option B) for the daily loop.
- **L4**: which CC numbers and message types the product may rely on.
