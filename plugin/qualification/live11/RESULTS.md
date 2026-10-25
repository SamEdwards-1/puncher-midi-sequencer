# Ableton Live 11 Suite results (#422)

Steps are in [CHECKLIST.md](CHECKLIST.md). A row passes only on evidence
from the user's pass; replace "awaiting user pass" with the result and a
short note. Rerunning the pass means re-recording the versions.

## Versions

| Item | Value |
| --- | --- |
| Live edition | Suite (`E:\ProgramData\Ableton\Live 11 Suite\Program`) |
| Live build (Help › About Live) | awaiting user pass |
| Windows | Windows 11 x64, build 26300 |
| Audio driver / sample rate / buffer | awaiting user pass |
| Plug-in build (editor › Build) | awaiting user pass |
| Install location used (A per-user / B system) | awaiting user pass |

## Results

| # | Question | Step | Result |
| --- | --- | --- | --- |
| L1 | Live lists, loads and calls `process` on the zero-audio-bus build | 1, 3 | awaiting user pass |
| L1b | Experiment build (silent stereo out) behaves differently | 3b | awaiting user pass (only if run) |
| L2 | Lands on a MIDI track as an instrument; clip MIDI reaches it ("MIDI received" rises) | 1, 2 | awaiting user pass |
| L3 | Notes reach track B; recorded clip shows 60 64 67 72 | 4 | awaiting user pass |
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

## Host report

Paste `%LOCALAPPDATA%\Puncher\dev\host-report.txt` from step 8 here.

```
awaiting user pass
```

## Decisions

| Decision | Answer |
| --- | --- |
| Silent stereo output if zero buses fail (L1) | awaiting user pass |
| Dev install location | awaiting user pass |
| Dev build identity (own class ID, chosen pending approval) | awaiting user decision |
