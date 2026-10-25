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
| L1 | REAPER lists, loads and calls `process` on the zero-audio-bus build | 1, 3 | awaiting user pass |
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

## Host report

```
awaiting user pass
```
