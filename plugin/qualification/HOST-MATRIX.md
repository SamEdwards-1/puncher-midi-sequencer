# Live 11 pass

What is left that only you can check: 19 checks in Ableton Live 11, in one
sitting, with Live started the normal way. Agents can't hear a synth or
judge Live's windows, so these results come from you. Everything else is
covered by automated tests or was answered in the 2026-10-26 pass (below).

Tell the orchestrator session what you saw for each number; it records the
results in [live11/RESULTS.md](live11/RESULTS.md). A check you didn't do is
"not run", never "pass".

This file replaced a 123-row matrix on 2026-11-12. What was cut, and why, is
at the end.

## Already answered (don't redo)

From [live11/RESULTS.md](live11/RESULTS.md), Live 11.3.43:

| Question | Answer |
| --- | --- |
| Does Live open the plug-in? | Yes, with the one silent stereo output every build now has |
| Is it an instrument on a MIDI track, and does clip MIDI reach it? | Yes |
| Do notes, CCs (1, 11, 74, 20), pitch bend and aftertouch reach a second track? | Yes, all of them |
| Can a second track take one channel or one voice from MIDI From? | No. Voice ports do this instead (check 16) |
| Does Live call the plug-in while stopped, and report loops and jumps? | Yes |
| Save and reopen with the editor never opened, a duplicated track, damaged saved data | All restore or fail safely |
| Resizing, two instances keeping their own edits, dragging a step out as a clip, the piano roll's playhead | Pass |
| The first ten host parameters Live lists | As documented (#570 added three, check 9) |
| Device off, device deleted and undone, set reopened three times | No crash, nothing stuck, memory steady |

## Set up

1. Close Live. Build and install the current plug-in work: that is the
   `feature/vst3-plugin` branch. Ask the orchestrator
   session to build and install it, or run this in an administrator
   PowerShell window in that folder:

   ```powershell
   pnpm install
   ```

   ```powershell
   pnpm vst3:build
   ```

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Target System
   ```

2. Start Live from the Start menu. In a new set, put **Puncher (dev)** on
   MIDI track A. On MIDI track B set **MIDI From** to track A, the lower
   chooser to **Puncher (dev)**, **Monitor** to **In**, and add any
   instrument.
3. In the editor, make a pattern with notes on at least two voices and one
   step with a CC 1 envelope. Save the set.

## The checks

### Playing

1. **Play and stop.** Press Live's Play, stop mid-note, three times. Track B
   plays the pattern in time from the start each time; nothing keeps
   sounding after Stop.
2. **Loop.** Loop two bars and play four passes. Every pass sounds the same;
   no note is stuck or missing at the loop point.
3. **Tempo.** Draw a Song Tempo ramp from 90 to 140 over four bars and play.
   The notes speed up with it, none doubled or missing, and the editor shows
   Live's tempo.
4. **Time signature.** Add a 7/8 marker at bar 3 and play through it. No gap
   or restart; the editor's clock shows Live's position as
   bars.beats.sixteenths.
5. **The editor's own Play.** With Live stopped, press Play in the editor:
   the pattern plays at Live's tempo, and the editor's Stop stops it. Press
   it again, then press Live's Play: Live takes over with nothing stuck.
   While Live plays, the editor's Play is off.

### Hearing a step, and recording

6. **Audition.** With Live stopped, click a step. You hear it on track A
   (the built-in sound) soon after the click, and track B plays it too.
   Change that voice's instrument in the editor and click again: the new
   instrument sounds. A second click cuts the first with no click noise;
   Live's Play cuts it too.
7. **Record.** Settings → MIDI says the input is the host's track. Put a
   short clip on track A, press **Record** in the editor and play Live: the
   notes land in the step, and a ring shows the step filling. Do it again
   with Live stopped, playing a keyboard into track A. Ctrl+Z in the editor
   removes a whole take.
8. **CCs.** Arm track B and record four bars. The clip has the pattern's
   notes and a CC 1 envelope (Clip View › Envelopes › MIDI Ctrl).

### Automation

9. **Recording it.** Turn on Automation Arm, play, toggle Mute 2 and drag
   Accent in the editor for a couple of seconds. Live draws a lane for each,
   Accent's smooth; one Ctrl+Z in Live removes the whole drag. Do the same
   with Pace, Notes per step and Sync voices (#570). Accent never steps back
   while you drag it. Live's parameter list for the device shows no "MIDI CC"
   entries.
10. **Playing it back.** Turn Automation Arm off and play. The editor's
    controls follow the lanes and voice 2 goes silent where its lane says.
    Close the plug-in window and play again: track B still follows. Pace
    changes a little after its lane point; say if that is audible.

### Saving

11. **Save and reopen.** Save, quit Live, start it, reopen the set and play
    without opening the editor: track B plays what it played before. Then
    open the editor: your edits, each voice's instrument and the automated
    values are there, and the window is the size you left it (#454).
12. **Device preset.** Save a device preset, load it onto a new MIDI track:
    the same pattern. Load another preset while playing: nothing sticks.

### The editor's window

13. **Keys.** With Live's computer MIDI keyboard on, then off, try in the
    editor: typing in the patch name, Space, Backspace and Delete, the arrow
    keys, Enter and Escape in a dialog, Ctrl+Z and Ctrl+Shift+Z. Say which
    keys Live keeps for itself.
14. **150 % display scaling** (Windows Settings › System › Display). Open
    the editor with **Auto-Scale Plug-In Window** on, then off: sharp text,
    the right size, clicks land under the pointer.
15. **What the editor shows.** At its default size the scale tags sit on one
    line, clear of the steps. The File menu has **Export MIDI…** and no
    audio export. The transport bar has no voice outputs menu. With the
    network off, the editor still opens.

### A track per voice

16. **Voice ports.** Follow "Voice ports" in [../README.md](../README.md):
    one loopMIDI port per voice, chosen in Settings → MIDI, and one Live
    track per port. Each track plays only its voice, and the choice is back
    after save and reopen. If a port is silent, read the end of that section
    before calling it a fail: this PC's Windows MIDI service has gone silent
    with no Puncher code involved.

### Several Punchers

17. **Eight at once.** Eight tracks, each with a Puncher playing a different
    pattern into its own instrument, for five minutes at your usual buffer
    size. No dropouts or stuck notes. Note Live's CPU meter.
18. **A theme each** (#569). Give two Punchers different themes with both
    editors open, save, quit and reopen: each still has its own. A duplicated
    track starts with its original's theme.

### A knob

19. **Binding a control** (#570). With a controller keyboard into track A,
    right-click Mute 2 in the editor, choose **Bind to CC** and turn a knob.
    Settings → MIDI lists the binding; turning past half mutes voice 2 and
    back unmutes it; with Automation Arm on, Live records the lane. Bind
    Pace and turn slowly: the field never steps back. The binding is there
    after save and reopen, and **Remove** ends it.

## If a check fails

Say what you did and what you saw or heard. Then paste the plug-in's host
report, which it rewrites every second while loaded (run this in a
PowerShell window you opened yourself, not one inside the Claude app):

```powershell
Get-ChildItem "$env:LOCALAPPDATA\Puncher\dev\host-report*.txt" | Sort-Object LastWriteTime | Select-Object -Last 1 | Get-Content
```

## Cut from the old matrix

| Cut | Why |
| --- | --- |
| The gate rows and everything run with the test loop or the status page | Answered on 2026-10-26. The two debug switches stay documented in [../README.md](../README.md) for diagnosis; a pass doesn't need them |
| Live's Freeze and Export Audio/Video (old L8, T6, T7, P6) | The plug-in has no audio export and makes no claim about Live's offline render or freeze. To keep a part as audio or clips, record track B in real time |
| The REAPER pass | Live 11 decides what works. [reaper/CHECKLIST.md](reaper/CHECKLIST.md) stays for telling a plug-in fault from a Live one, when a check here fails |
| Packaging on a clean machine | Belongs to the release (#433), not to this pass: [packaging/CHECKLIST.md](packaging/CHECKLIST.md) |
| Recording with the editor closed, then saving (old R8) | A documented limit (README, "Host MIDI"), not a check |
| Reading counters after every row | Only when a check fails |
