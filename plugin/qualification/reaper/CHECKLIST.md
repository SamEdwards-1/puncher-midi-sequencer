# REAPER qualification pass (#422)

For the user to run. REAPER is the reference host (PLAN.md): quick to
rescan and good for telling a plug-in fault from a Live quirk. A REAPER pass
is a diagnostic result; release support is decided by the Live 11 pass.
Record results in [RESULTS.md](RESULTS.md). Plug-in, install and pattern
details: [../README.md](../README.md).

Host under test: **REAPER (x64)** at `E:\Program Files\REAPER (x64)`
(file version 7.83 when this was written; confirm in **Help › About REAPER**).

## 0. Before you start

1. Build: `pnpm vst3:build`.
2. Close REAPER before copying or rebuilding: it locks a loaded plug-in DLL.

## 1. Scan without admin (L1, L2)

1. **Options › Preferences › Plug-ins › VST**.
2. In **VST plug-in paths**, add one folder (separate entries with `;`):
   - the per-user VST3 folder after `install-dev.ps1` (option A):
     `%LOCALAPPDATA%\Programs\Common\VST3`, or
   - **no copy**: the build output itself,
     `<repo>\plugin\build\default\out` (e.g.
     `C:\Users\sedwa\ai\midi-sequencer\plugin\build\default\out` in the main
     checkout, after building there). A lane worktree's path disappears when
     the worktree is cleaned up, so prefer the main checkout.
3. Click **Re-scan** (or **Clear cache/re-scan** after a rebuild).
4. Open the FX browser (**View › FX browser**): look under **VST3i** /
   **Instruments** for **Puncher (dev) (Puncher)**. Record: listed, and in
   which folders (instrument or effect).

## 2. Two tracks (L2, L3)

1. **Track 1 "Puncher"**: Insert › Virtual instrument on new track ›
   **VST3i: Puncher (dev) (Puncher)**. When REAPER asks to build MIDI
   routing, choose **No**.
2. **Track 2 "Synth"**: new track, FX: **VSTi: ReaSynth (Cockos)**.
3. Track 1's **Route** button › **Add new send…** › Track 2. In the send:
   Audio **None**, MIDI **All → All**.
4. Clip MIDI into the plug-in (L2): arm track 1 with input set to your MIDI
   keyboard (or put a MIDI item on track 1) and play: the editor's
   **MIDI received** should rise.

## 3. Processing (L1)

Start playback. Open the plug-in's FX window: **process() calls › Total**
rises; **Audio outputs** reads `0 (no audio buses)`; track 1's meter stays
empty.

## 4. Notes on track 2 and a capture (L3)

1. With playback running, ReaSynth on track 2 plays the four-note figure.
2. Capture the plug-in's MIDI output: right-click track 1's record-arm
   button › **Record: output › Record: output (MIDI)**, arm track 1, record
   4 bars, stop.
3. Open the new item in the MIDI editor. Notes 60 64 67 72, channels 1–4
   (**View › Color notes by › Channel**). Record: yes/no, missing or stuck
   notes.

## 5. CC and channel messages (L4)

In the captured item, add CC lanes (click a lane's name to pick it) for
**CC1**, **CC11**, **CC74**, **CC20**, **Pitch** and **Channel Pressure**.
Each should hold a stepped ramp (0 … 112 every 8 notes; pitch alternates up
and down). Record present / absent for each.

## 6. One channel per instrument (L5)

Change the send's MIDI channel from **All → All** to **1 → All**; add sends
to tracks 3 and 4 (each with ReaSynth) with **2 → All** and **3 → All**.
Record whether each track plays only its own note (60, 64, 67).

## 7. Stopped transport (L6)

Stop playback. Does track 2 keep playing the figure an octave lower? (If
nothing sounds, enable record-arm monitoring on track 2 and retry, and note
it.) In the editor: **Transport stopped** and **Notes on / off** keep
rising?

## 8. ProcessContext fields (L7)

As in the Live checklist step 8: copy **Flags now / ever seen**, tempo, time
sig, PPQ, bar start; turn on **Repeat** with a 2-bar time selection and play
through two loops (record **Cycle (loop)** and whether `kCycleActive`
appears); change tempo to 97 and time signature to 7/8. Paste the host
report: `Get-Content $env:LOCALAPPDATA\Puncher\dev\host-report.txt`

## 9. Editor open, closed, never opened

Remove and re-add the plug-in without opening its window, play (notes on
track 2?); open the FX window, play; close it, play.

## 10. Offline render (L8)

**File › Render**, source **Master mix**, bounds **Time selection** (4
bars), **Full-speed offline**. Does the file contain the figure at the right
tempo? Repeat with **1x offline** if it does not, and record both.

## 11. Editor in REAPER's FX window (L9)

Since #426 the editor is the React editor; the status page these steps
read (typing box, state counters) is a diagnostic view. Start the host
from PowerShell with `$env:PUNCHER_STATUS_PAGE = "1"` set to see it, and
without it for section 14.

Click the **Typing test** box and type; record which keys arrive. If REAPER
takes them, try the FX window's **+** menu › **Send all keyboard input to
plug-in**. At 150 % Windows scaling, record blurriness, clipping or size.

## 12. WebView2 data folder (L10)

```powershell
Test-Path $env:LOCALAPPDATA\Puncher\dev\WebView2
Get-ChildItem "E:\Program Files\REAPER (x64)" -Filter *WebView2*
```

Expected: `True`, and nothing beside reaper.exe.

## 13. Save and reopen

Since #426 the editor is the React editor; the status page these steps
read (typing box, state counters) is a diagnostic view. Start the host
from PowerShell with `$env:PUNCHER_STATUS_PAGE = "1"` set to see it, and
without it for section 14.

Save the project, close REAPER, reopen it: the plug-in loads; the editor
shows state restores ≥ 1 and failures 0.

Since #429 the chunk carries the patch, the controls and the engine's
stopped runtime, and restores with no editor (`plugin/StateChunk.h`). The
host report shows `stateRestores`, `stateRestoreFailures` and `stateError`.
"Plays the same" (S1) needs #427's engine playback in the build; record
which build you used.

1. **S1 Reopen with the editor never opened**: edit the tempo, three steps
   and a voice's rhythm, turn on Flip, close the editor, note what track 2
   plays. Save, close REAPER, reopen **without opening the FX window**.
   Host report: restores ≥ 1, failures 0, `stateError` empty. Track 2 plays
   as before. Then open the editor: the edits are there.
2. **S2 FX preset**: in the FX window, Presets › Save preset; add a second
   Puncher on a new track and load that preset: the same patch. Load another
   preset while playing: no stuck notes.
3. **S3 Duplicated track**: duplicate the track; edits stay apart.
4. **S4 Corrupt chunk**: save a copy as `corrupt.rpp`, open it in a text
   editor, find the Puncher's `<VST3 ...>` block and change one character
   in the middle of its base64 state lines (keep the line length). Open the
   project: REAPER does not crash, the Puncher loads with a fresh state, and
   the host report shows a failure with a `stateError`.

## 14. The React editor in REAPER (#426, L9/L10)

Run without `PUNCHER_STATUS_PAGE`, network off for E1. Same steps as the
Live checklist's section 14, in REAPER's FX window:

1. **E1 Offline load**: the editor appears with the network off.
2. **E2 Focus**: Tab moves a visible focus ring through the controls.
3. **E3 Keys**: which keys reach the editor with and without **Send all
   keyboard input to plug-in** (FX window **+** menu).
4. **E4 Resize**: drag the FX window; the layout reflows.
5. **E5 150 % DPI**: crisp text, right size, clicks land under the pointer.
6. **E6 Close and reopen**: edits survive; 10 quick open/close cycles while
   playing never interrupt track 2's notes.
7. **E7 Two instances**: an edit in one editor stays out of the other.
