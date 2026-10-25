# Host qualification (#422)

Agents build the bundle, run the headless checks and write these checklists;
**every DAW result comes from a pass the user runs** (PLAN.md, Roles).
Agents never install into a DAW folder, launch a DAW or drive one.

| File | What |
| --- | --- |
| [HOST-MATRIX.md](HOST-MATRIX.md) | **Start here for a pass:** every open Live, REAPER and packaging row in one ordered sitting, gates (L1–L4) first (#431) |
| [feature-inventory.md](feature-inventory.md) | Every musical feature, how the plug-in covers it, and the test that proves parity (#431) |
| [budgets.md](budgets.md) | Native-vs-TypeScript parity through the plug-in path, callback time and memory (#431, agent-measured) |
| [live11/CHECKLIST.md](live11/CHECKLIST.md) | Ableton Live 11 Suite pass, L1–L10, exact steps |
| [live11/RESULTS.md](live11/RESULTS.md) | Live results table (fill in from the pass) |
| [reaper/CHECKLIST.md](reaper/CHECKLIST.md) | REAPER pass, the same items where they apply |
| [reaper/RESULTS.md](reaper/RESULTS.md) | REAPER results table |
| [validator/](validator/) | SDK validator + HostSmokeTest output per build variant (`release.txt`: the release config, host checks only) |
| [packaging/CHECKLIST.md](packaging/CHECKLIST.md) | Clean-machine install, upgrade, rollback, uninstall, WebView2-missing pass (#432) |
| [packaging/RESULTS.md](packaging/RESULTS.md) | Package results table |

Keep evidence small: paste the host report text, short notes and at most a
few compressed screenshots (`pnpm check` fails on files over 1 MB under
`performance/`; keep the same discipline here).

## Install the build (PowerShell, user-run)

Build first (no admin): `pnpm vst3:build`. Then pick one destination.
Close Live and REAPER before copying; both lock a loaded plug-in DLL.

**A. Per-user VST3 folder, no admin (recommended for the dev loop)**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1
```

This copies `PuncherDev.vst3` to `%LOCALAPPDATA%\Programs\Common\VST3`.
Live 11.1+ scans it once it is the VST3 custom folder (Live checklist,
step 1); REAPER once it is in its VST path list (REAPER checklist, step 1).

**B. System VST3 folder (Live's default scan location; needs admin)**

Open PowerShell with *Run as administrator*, `cd` to the repo, then:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Target System
```

**C. REAPER only: no copy at all.** Add the worktree's build output folder
to REAPER's VST paths (REAPER checklist, step 1). Rebuilding then needs only
a REAPER restart and rescan.

**L1 experiment bundle** (only for the L1 comparison; a separate plug-in,
"Puncher (dev) EXPERIMENT silent out", so both load in one set):

```powershell
pnpm vst3:build --experiment-silent-stereo-out
powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Variant experiment-silent-stereo-out
```

Remove it afterwards (delete `PuncherDevSilentOut.vst3` from the folder you
installed it to) so it is never mistaken for the shipping layout.

## What the plug-in tells you

- **Status page** (open the plug-in's editor): process calls playing and
  stopped, `ProcessContext` flags, MIDI sent and received, state saves and
  restores, the WebView2 data folder and the report file path.
- **Host report**: `%LOCALAPPDATA%\Puncher\dev\host-report.txt`, rewritten
  every second while the plug-in is loaded, editor open or not. Paste it into
  the results when a row asks for it:
  `Get-Content $env:LOCALAPPDATA\Puncher\dev\host-report.txt`. Each live
  instance gets the lowest free number (`host-report-2.txt` for a second
  one; the editor's **Host report file** row names it).
- **The MIDI pattern**: channels 1–4 in turn, one eighth note each at the
  host tempo; before each note CC 1, CC 11, CC 74, CC 20 (undefined), pitch
  bend and channel aftertouch on that channel. Notes C4 E4 G4 C5 (60 64 67 72)
  while playing, an octave lower (48 52 55 60) while stopped.
