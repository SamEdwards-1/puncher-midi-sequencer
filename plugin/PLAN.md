# VST3 plugin implementation plan

Updated 2026-10-24 against main `a612ac668278a4e51936cd00390c03bcaea1efcf`;
status, outstanding work and decisions updated 2026-11-12.

| | |
| --- | --- |
| Umbrella issue | [VST3 plugin #421](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/421), with sub-issues #422–#433 |
| Integration branch | `feature/vst3-plugin` (cut from main `a612ac6`) |
| Primary host | **Ableton Live 11** on Windows 11 x64 |
| Reference host | REAPER (diagnostics and second qualified host) |
| First release | Windows x64 VST3, MIDI only, no audio |
| Status | **Built and running in Live 11; not merged to main, not released.** #422–#432 are merged into `feature/vst3-plugin`. Ten later pull requests are open in a stack on top of it. What is left is in [Outstanding work](#outstanding-work), just below. #433 (beta, release) has not started. |

**How to read this.** This file is the design and the working agreement for
the plugin. The GitHub issues are the execution spec: each child issue owns
its scope, dependencies and acceptance evidence, and wins over this file
where they disagree. Fix the disagreement in the same PR that finds it.
Repository-wide rules (checks, lanes, landmines) live in the root
`AGENTS.md`; this file only adds what is different for plugin work.

## Outstanding work

As of 2026-11-12. This section is the list; the rest of the file is the
design behind it. When an item is done, delete it here in the same PR.

**1. Merge what is built** (the user's go-ahead, then the orchestrator).

- `vst3/516-voice-ports` holds every open plug-in pull request: #467 → #469
  → #471 → #474 → #475 → #477, then #502, #514 and #515 on #477, then #519
  on their join (`vst3/live-test-base`). Merging that one branch into
  `feature/vst3-plugin` lands all ten; merge it through #519 retargeted to
  `feature/vst3-plugin`, and close the other nine as landed with it. #515's
  commit is in it as a copy, not by its own hash.
- #439 is already inside `feature/vst3-plugin` (through #447's stack) and
  only needs closing.
- Merge main into `feature/vst3-plugin`: it is 41 commits behind and the
  merge conflicts. Then `pnpm test:all`.
- #434 (`feature/vst3-plugin` → main) is the last merge, after the Live 11
  pass. The plug-in issues (#422–#432, #450–#476, #499, #513, #516) close
  with it: their pull requests merged into branches other than main, so
  GitHub left them open.

**2. Build.**

| Issue | What | Blocked by |
| --- | --- | --- |
| #569 | Each instance keeps its own theme, saved in its state chunk. Today every instance shares one (the web view's local storage) | — |
| #454 | The editor remembers its window size across close and reopen | — |
| #484 | Chord progressions: audition the candidate patch in the plug-in | Chord progressions (#478) reaching main, then the integration branch |
| #494 | Pages of steps in the plug-in | The pages work (#485), not started |

**3. The user's Live 11 pass:** 18 checks in
[qualification/HOST-MATRIX.md](qualification/HOST-MATRIX.md), on a build
of the merged work. Nothing else is asked of a pass: no REAPER, no debug
switches, no freeze or export.

**4. Decisions**, in [Open decisions](#open-decisions). None blocks the
pass; the release ones block #433.

**5. Release (#433):** the decisions, a code-signing certificate, the
clean-machine packaging pass and the user documentation.
[RELEASE.md](RELEASE.md) has the list.

Contents: [Outstanding work](#outstanding-work) ·
[Provenance](#provenance-and-changes) ·
[Product scope](#product-scope) ·
[Target host: Ableton Live 11](#target-host-ableton-live-11) ·
[Architecture](#architecture) · [Repository map](#repository-map) ·
[Development workflow](#development-workflow) ·
[Ordered work](#ordered-work-and-dependencies) ·
[Release gates](#release-gates) · [Open decisions](#open-decisions) ·
[References](#references)

## Provenance and changes

Recovered the October 4 “Plan IPlug2 VST3 port” plan from chat
`01a10746-a43b-7692-8023-92746a450bf6`, plus the October 15 follow-up
“Find VST3 port planning” (`01a13e56-7586-78b3-ae12-78f6eb4bb1a5`).
The old ignored file was moved from the e22d worktree to 4e39; neither
file is present now. This is the updated, tracked implementation plan;
the historical ignored plan is not being force-added.

What carried over, and what changed:

| Kept from October | Changed since |
| --- | --- |
| iPlug2 as the VST3 wrapper | Sequencing reuses the Rust engine in `packages/engine-wasm`, built natively, instead of a C++ rewrite |
| The React/Vite app as a webview editor | The browser boundary is now binary (JSON debug optional), but native per-instance ownership and real-time safety still need explicit work |
| Windows x64 first | Patch files are now version 11, not v3; native state must run the current migrations |
| MIDI-only operation | pnpm and the current scripts replace the obsolete npm build commands |
| | Ableton Live 11 is the named primary host (was "identify the user's primary DAW") |

The old C++17 toolchain check and local SDK downloads were setup evidence,
not a working VST3. They do not establish a reproducible build.

## Product scope

The plugin generates and processes MIDI for instruments supplied by the
DAW. There are **no audio rendering of the sequence, audio export, or
native synthesizer**; sequencing is MIDI only. The one exception is step
auditions (#466, Decided below): the editor renders a step's audition
with the browser app's synth and SoundFont and the plug-in plays it on its
stereo output, so a step can be heard while editing; each voice's
instrument picker is back for that. Voices remain independent musical
lanes with notes, channels, patterns, mutes and CC envelopes. The plug-in
sends no program change for a voice's instrument.

**No audio export, anywhere.** The editor's File menu has Export MIDI and
no audio render (`pluginEditor.test.tsx`, `scripts/vst3/absence.mjs` and
the bundle check fail if it comes back). The plug-in also makes no claim
about the host's own offline render: Live's Export Audio/Video and Freeze
of a Puncher track are not supported, tested or a release gate. To keep a
part, record the receiving track in real time or export MIDI.

In scope for the first release:

- Windows x64 VST3, one host event input and one event output bus, with
  each voice on its own MIDI channel.
- Musical editing, undo/redo, themes, localization, patch/pattern files,
  MIDI files and recording, each as qualified in the host matrix.
- **A theme per instance** (#569): several Punchers in one set each keep
  the theme chosen in their own editor, saved with the instance.
- The browser application keeps every capability it has today, including
  its audio. Plugin work must not regress it.

Out of scope (separate future work): macOS, AU, CLAP, Linux, a native
standalone app, MPE, hardware multiport routing, and any host not named in
the release matrix. Ableton Live 12 is not claimed until it is qualified
separately.

### Platform dependencies

What a macOS build has to replace, not only recompile. Add to this list when a
feature takes on a new one.

- **Voice ports (#516)**: `VoicePorts.cpp` sends through WinMM (`midiOut*`, and
  the `winmm` link in `CMakeLists.txt`). macOS needs CoreMIDI behind the same
  `VoicePorts.h` interface, and the set-up text in `README.md` "Voice ports"
  rewritten around the IAC Driver in place of loopMIDI.

## Target host: Ableton Live 11

Live 11 is the host the user works in, so it decides what "works" means.
REAPER stays as the reference host: it is permissive, quick to rescan and
good for isolating whether a fault is in the plugin or in Live. A feature
passes only when it works in Live 11; passing in REAPER alone is a
diagnostic result, not a release result.

**Pin the host.** Record the exact Live build (Help › About Live, e.g.
11.3.x), edition (Suite/Standard/Intro/Lite) and Windows build in #422, and
re-record them whenever qualification is rerun. Intro and Lite cap track
counts but host VST3 plugins; the routing below needs two MIDI tracks.

### How Live hosts a MIDI-generating VST3

Live has no slot for VST MIDI effects, and a plugin on one track cannot feed
MIDI to the next device in the same chain. Ableton's documented pattern
(see References) is a two-track setup:

```
 MIDI track A: "Puncher"                  MIDI track B: "Keys"
 ┌──────────────────────────┐             ┌───────────────────────────────┐
 │ clip / keyboard input    │             │ MIDI From:  A  ›  Puncher     │
 │        ↓                 │  MIDI out   │ Monitor:    In                │
 │ Puncher VST3 (as an      │ ──────────▶ │        ↓                      │
 │ instrument device)       │             │ any instrument (Live or VST)  │
 └──────────────────────────┘             └───────────────────────────────┘
```

1. Load the plugin on MIDI track A. Live treats it as an instrument device.
2. On MIDI track B, set *MIDI From* to track A, set the lower chooser to
   the plugin, and set *Monitor* to *In*.
3. Load the instrument on track B. To keep the generated part as clips,
   arm track B and record.

The user-facing docs (#433) teach exactly this setup, with screenshots.

### Live 11 risks to settle in #422

Each row is a question #422 had to answer with evidence in Live 11 before
dependent work relied on it. "Reported" means community reports, not
Ableton documentation; treat it as a warning, not a fact. **The answers
are in [qualification/live11/RESULTS.md](qualification/live11/RESULTS.md)**
(2026-10-26, Live 11.3.43): L1 needed the silent output; L2, L3, L6, L7
and L10 pass; L4 passes for every CC and message type tried; L5 is no (so
voice ports, #516); L8 was dropped; L9 is checks 13 and 14 of the pass.

| # | Question | What is known | If it fails |
| --- | --- | --- | --- |
| L1 | Does Live load, process and list a VST3 with **zero audio buses**? | **Answered: no.** Live 11.3.43 refused the zero-bus build; its Log.txt says "VST3: No valid output bus could be found for input bus 0", then "VST3: Failed: Puncher (dev)". A build with one silent stereo output opened, played and passed its MIDI to a second track. Every build now has that output (decided, below) | Decide in an [open decision](#open-decisions) whether a silent stereo output bus is acceptable. It is not audio rendering, but it changes the product claim, so it needs the user's approval, never a silent workaround |
| L2 | Which VST3 subcategory makes Live put the plugin on a MIDI track and feed it clip MIDI? | Live has no VST MIDI-effect slot; reported: an "Fx" or MIDI-effect category misplaces the plugin, "Instrument" works | Choose the subcategory the pinned iPlug2 emits for that, and record it with the frozen IDs |
| L3 | Do **notes** from the plugin's event output reach track B? | Documented by Ableton for VST plugins | Blocker; stop and resolve scope |
| L4 | Do **CC** messages reach track B? (VST3 sends them as `LegacyMIDICCOutEvent`) | Reported for Live 11.3: notes arrive, some or all CCs do not; one report says only CC numbers the MIDI spec defines get through | CC envelopes are a core feature. Measure which CC numbers and which message types (pitch bend, aftertouch, program) survive, then decide the fallback in [open decisions](#open-decisions) |
| L5 | Can track B take **one channel** of the plugin's output, so voices go to different instruments? | Unknown for track-to-track routing | Fall back to one receiving track per instrument that filters by channel itself (a multitimbral instrument, or a channel filter device), and document it |
| L6 | Does Live call `process` while its **transport is stopped**, so audition and live input work? | Expected, unverified | Audition only while playing; document it |
| L7 | What does `ProcessContext` carry: tempo, time signature, PPQ position, bar position, playing state, **loop (cycle) range**? | Varies by host; must be measured | #427 derives what is missing (e.g. detects loop jumps from position discontinuities) |
| L8 | What happens on **Freeze**, **Export Audio/Video** (offline, faster than real time) and when track B records from a frozen track A? | Unknown | Document unsupported cases; never generate different notes offline |
| L9 | Does the **WebView2 editor** work in Live's plugin window: focus, typing (Live intercepts some keys), resize, 150 % DPI with and without Live's *Auto-Scale Plug-In Window*? | Unknown | Track in #426; keyboard shortcuts that Live swallows need an on-screen alternative |
| L10 | Where does WebView2 put its **user data folder**? | Its default is beside the host exe, which is under Program Files and not writable | Set an explicit per-user folder under `%LOCALAPPDATA%`; verify in Live and on a clean machine (#432) |

Two behaviours shape the daily dev loop rather than the product:

- **Live locks the plugin DLL while it runs.** A rebuilt `.vst3` cannot be
  copied over the loaded one. Close Live (or at least remove every instance
  and wait for unload) before installing a new build, then reopen the set.
- **Live scans the VST3 system folder** (`C:\Program Files\Common Files\VST3`)
  and, from 11.1, an optional VST3 custom folder (Preferences › Plug-Ins ›
  Plug-In Sources). Rescan after installing; forum reports describe custom
  folders that drop out until rescanned, so #422 decides which location the
  dev loop uses and documents the rescan step.

## Architecture

- **React/TypeScript editor**: editing and display, composed for the plugin
  explicitly (no browser player, synth or SoundFont stores).
- **iPlug2/C++ shell**: VST3 lifecycle, host event and parameter adapters,
  transport, state chunks and the webview.
- **Shared Rust engine**: musical execution, built natively behind a
  per-instance C ABI. The same crate still builds to WASM for the browser.
- **Control side** (non-real-time thread): validation, migration, patch
  preparation, serialization, resource loading and native/UI messaging.
- **Process thread** (host audio callback): adopt prepared revisions, consume
  host input and automation, render bounded work and emit MIDI with
  sample offsets inside the current block.

```
 webview (React)  ⇄  control side (C++/Rust)  ──prepared revision──▶  process thread
   edits, acks,        validate, migrate,         lock-free handoff     host MIDI in/out,
   snapshots           serialize, chunks   ◀──retired snapshots──       transport, render
```

The webview is never in the timing path. An asynchronous round trip to the
UI cannot add events to a block after the callback returns. Playback and
state save/restore work with the editor closed or never opened. Nothing in
the engine depends on real time, but the host's offline render and freeze
are not claimed or tested (Product scope).

Real-time rules for the process thread: no allocation or free, locks, JSON,
logging, file access, webview calls or waits. Do not reuse WASM
thread-local session/output storage as plugin-global state; Live can run
several instances and may call them from different worker threads, so all
state is per instance behind explicit handles with fixed capacities and ABI
error codes. Current clones, collections and dynamic state need auditing
even though the browser boundary reuses buffers. Snapshots are reclaimed
off the process thread; overload is bounded and never drops a note-off.

Use revisioned edits, request IDs, instance/session tokens and transport
epochs. Native state is authoritative; the UI receives acknowledgments and
throttled snapshots. State chunks are versioned, bounded and run the
current v11 file migrations without the UI. Freeze the plugin, class and
parameter IDs before saved-session compatibility tests; a Live set saved
with one ID will not find a plugin whose ID changed.

## Repository map

| Area | Starting points | Work |
| --- | --- | --- |
| Shared engine | `packages/engine-wasm/src/{lib,engine,model}.rs` | Portable API, native library, real-time audit |
| Reference behavior | `packages/core/src/engine`, `packages/core/src/wasm` | Differential fixtures and browser regression coverage |
| Composition | `app/src/stores/RootStore.ts` | Replace concrete browser player/synth dependencies with platform composition |
| MIDI and clock | `app/src/services/{SequencerPlayer,OutputRouter,AllOutDedupe,MIDIInput,MIDIRecorder}.ts` | Native host adapters and behavioral parity |
| State | `packages/core/src/file/file.ts` and migrations | v11 compatibility, native chunks, safe restore |
| Build | `app/package.json`, `app/vite.config.ts` | Separate plugin entry, relative assets, no SoundFont hooks or audio dependencies |

New locations (proposed; the issue that creates each one may refine it):

| Path | Contents | Created by |
| --- | --- | --- |
| `plugin/` | C++ shell, build files, native bridge, state adapter, this plan | #422 |
| `plugin/qualification/` | Host checklists, results tables, small Live/REAPER test sets | #422, grown by #431 |
| next to `packages/engine-wasm` | Portable/native Rust surface and C ABI | #423 |
| `app/src/platform/`, `app/src/plugin/` | Platform contracts, plugin composition, editor bridge client | #425, #426 |
| `scripts/vst3/` | Reproducible SDK fetch, build, staging, validation, install | #422, #432 |

Module names follow `AGENTS.md`. Never commit copied third-party SDK trees,
downloaded dependencies, build output or generated web bundles.

## Development workflow

The repository's standing rules apply unchanged: lanes in their own
worktrees, the issue text as spec, scoped tests, new tests seen failing
first, PRs that never self-merge. This section covers what the native
toolchain and a DAW add.

### Roles

| Who | Does | Never |
| --- | --- | --- |
| Orchestrator session | Schedules dependency-ready issues, briefs lanes, merges authorized PRs into `feature/vst3-plugin`, runs `pnpm test:all` at checkpoints, syncs main into the integration branch | Merges without the user's go-ahead; publishes |
| Implementer lane | One issue, one worktree, one branch; builds, tests, opens a PR into `feature/vst3-plugin` | Installs into the shared Live plugin folder without asking; touches another lane's files |
| Reviewer lane | Reviews a PR against its issue, fixes defects, gives a verdict | Builds new features |
| User (maintainer) | Runs Live 11 qualification passes, approves open decisions, authorizes merges, signing and release | — |

Agents cannot judge timing, sound or Live's UI reliably, so **every Live 11
result in a release gate comes from a pass the user runs** against the
checklist in `plugin/qualification/`. Agents prepare the build, the test
set and the checklist, and record the results the user reports.

### Branches

```
main ──▶ feature/vst3-plugin ──▶ vst3/<issue>-<slug>   (one per lane)
            ▲      │
            └──────┘ PRs from lanes, merged by the orchestrator on approval
```

- Lane branches: `vst3/<issue>-<slug>`, e.g. `vst3/422-host-shell`. Never a
  `claude/` prefix.
- The orchestrator merges main into `feature/vst3-plugin` when main moves,
  so browser fixes and the shared engine stay current. Lanes rebase or
  merge from the integration branch, not from main.
- `feature/vst3-plugin` reaches main only through a reviewed PR, after the
  release gates it claims have passed.

### Lane setup

On top of the root `AGENTS.md` setup (`pnpm install`, the SoundFont copy for
browser-app work):

1. Native toolchain, pinned by #422 in tracked config: MSVC and Windows SDK
   versions, CMake, the Rust toolchain from `rust-toolchain.toml` (its native
   host target is `x86_64-pc-windows-msvc`; the file currently lists only
   `wasm32-unknown-unknown` as an extra target).
2. Third-party SDKs (iPlug2, VST3 SDK and submodules, WebView2 SDK, WIL)
   come from `scripts/vst3/` into a gitignored location at pinned revisions.
   A fresh worktree has none of them, like the SoundFont landmine: run the
   fetch script, or point it at a shared cache outside the repo. Never copy
   them from another lane's worktree by hand.
3. Build output stays inside the lane's own worktree, so parallel lanes
   never overwrite each other's binaries.

### Three loops

Most work never needs Live. Pick the cheapest loop that proves the change.

| Loop | Use for | Runs | Evidence |
| --- | --- | --- | --- |
| **Browser** | Editor UI, plugin composition, bridge client logic | The `midiseq-app` preview, or a plugin-entry dev config added by #425, with a **fake native bridge** (as `verify:shot` fakes Web MIDI) | Preview URL; `pnpm verify:shot` screenshots |
| **Native, headless** | Rust engine, C ABI, C++ shell, state chunks, bridge protocol | `cargo test`, C++ unit tests, the Steinberg SDK `validator` on the built `.vst3` | Command output in the PR |
| **DAW** | Routing, transport, editor-in-host, recall | Install the build, run the Live 11 checklist (REAPER first when isolating a fault) | Filled checklist rows, exact versions, screenshots or captured MIDI |

The fake bridge is part of the product, not a test toy: #425/#426 keep it
in step with the real protocol so the browser loop stays trustworthy.

### Checks before a PR

All lanes: `pnpm typecheck` and `pnpm check` (read the exit code), plus the
vitest files for what changed. Then by area:

| Change touches | Also run |
| --- | --- |
| `packages/engine-wasm` | `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, the wasm32 clippy, and `pnpm test:wasm`. The browser app ships this crate too: a native-only change that breaks the WASM build or parity breaks main's app |
| C++ shell or build | A Release build of the `.vst3`, the SDK `validator` against it, and the C++ tests #422 sets up |
| `app/` editor or composition | The browser loop with the fake bridge, and a browser-app smoke check that audio and SoundFonts still work there |
| State chunks or migrations | Round-trip tests for current and legacy patches through the native path, without the UI |
| Routing, transport, editor-in-host | The DAW loop, recorded as checklist rows. Say plainly in the PR which rows still need the user's Live pass |

New turbo tasks for native builds must hash every file they read (see the
shared-cache landmine in `AGENTS.md`); otherwise keep native builds outside
turbo, called from `scripts/vst3/`.

### Installing into Live

There is one Live and one plugin folder on the machine, so installing is a
shared resource:

- One installed dev build at a time. A lane installs only when the user or
  the orchestrator asks, and the PR names the commit that was installed.
- Close Live before installing (DLL lock), rescan after, reopen the test set.
- Until the IDs are frozen, dev builds use a distinct name (e.g.
  "Puncher (dev)") so a dev build is never mistaken for a release. #422
  decides whether dev builds also use their own class ID.
- Installing locally is not a deploy. Publishing a release, signing with
  release credentials, and merging to main are, and need the user's explicit
  authorization each time.

### Ending a task

The root rule (finish with the preview URL) applies to anything the browser
can show. For native or host work, end with: the path of the built `.vst3`
and its commit, the validator result, and which Live 11 checklist rows pass,
fail or are waiting on the user's pass.

### Models and effort

C++, iPlug2 and native Rust work follow the "Any Rust work" row of the
`AGENTS.md` table (high effort for implementation and review). Editor-only
UI changes follow their usual rows.

## Ordered work and dependencies

The sub-issues of #421 are the execution source of truth; each one lists
scope, dependencies and acceptance evidence.

| # | Issue | Depends on | Live 11 focus |
| --- | --- | --- | --- |
| 1 | [Prove MIDI-only host compatibility and pin the native toolchain (#422)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/422) | — | Answer L1–L10 with evidence; pin the Live build |
| 2 | [Expose the shared Rust engine through a per-instance native API (#423)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/423) | #422 | Instances isolated across Live's worker threads |
| 3 | [Make Rust rendering and state handoff bounded and real-time safe (#424)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/424) | #423 | Dense patches within Live's smallest buffer size |
| 4 | [Add a plugin frontend with no SoundFonts or voice instruments (#425)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/425) | #422 | — (browser loop, fake bridge) |
| 5 | [Embed the React editor and implement the versioned native bridge (#426)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/426) | #422, #423, #425 | L9, L10: keys, focus, DPI in Live's window |
| 6 | [Drive sequencing from DAW transport with sample-offset events (#427)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/427) | #422, #423, #424 | L6, L7: stop/start, loop brace, tempo automation, playhead jumps |
| 7 | [Implement host MIDI routing, input, recording and note ownership (#428)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/428) | #423, #424, #427 | L3–L5: the two-track routing, recording onto track B, CC fallback |
| 8 | [Persist native project state and current patch-file migrations (#429)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/429) | #423, #424, #425 | Live set save/reopen with the editor never opened |
| 9 | [Define stable host automation and performance controls (#430)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/430) | #426, #427, #429 | Parameters in Live's *Configure* list and automation lanes |
| 10 | [Verify musical parity and qualify supported DAWs (#431)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/431) | #426, #428, #429, #430 | Full Live 11 matrix, L8 offline render |
| 11 | [Automate reproducible builds and distributable Windows packages (#432)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/432) | #422, #423, #425, #429 | Install location Live scans; clean-machine rescan |
| 12 | [Complete beta validation, documentation and public release (#433)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/433) | #431, #432 | The routing guide above, with screenshots |

**Where it stands.** #422–#432 are merged into `feature/vst3-plugin`
(through the release candidate, #448). What came after, and what is left,
is in [Outstanding work](#outstanding-work).

The waves these ran in, kept for the dependency reasoning:

| Wave | Issues | Notes |
| --- | --- | --- |
| 0 | #422 | Gate for everything. If L1 or L3 fails, stop and resolve scope first |
| 1 | #423, #425 | Rust vs `app/`; no shared files |
| 2 | #424, #426 | Rust vs C++ bridge and `app/`; coordinate on the C ABI header |
| 3 | #427, #429 | Both touch the C++ processor; split files up front or run in sequence |
| 4 | #428, #430, #432 | #428 and #430 both touch host adapters; schedule by file ownership |
| 5 | #431 | Mostly user-run Live passes plus fixes |
| 6 | #433 | Release; needs the user's authorization for the concrete artifact |

The orchestrator runs `pnpm test:all` before each merge into
`feature/vst3-plugin` and at the end of each wave.

## Release gates

1. The shell scans, loads and processes in **Live 11 and REAPER** with the
   bus layout settled in #422 (one stereo output that is always silent),
   and routes notes and the agreed CC set to an instrument on
   another track.
2. Native behavior matches the shared musical fixtures. Callback safety and
   bounded capacity/overflow behavior have measured evidence.
3. Closed-editor playback, timing discontinuities, note release,
   recording, automation and independent instances (each with its own
   theme, #569) pass. The host's offline export and freeze are not a gate
   (Product scope).
4. Projects and presets restore before the editor is created; migrations and
   corrupt-state handling pass; stable IDs survive a simulated upgrade of a
   saved Live set.
5. Plugin assets contain no SoundFonts, synths, instrument UI or audio
   export. The installed editor needs no checkout, dev server or internet.
6. The SDK validator and the host qualification pass; clean-machine install,
   update/uninstall, WebView2 handling, notices and signed artifacts pass.
7. Beta blockers are resolved and release docs and downloads are verified.
   Publishing needs the user's authorization for the final artifact.

Do not claim sample-accurate automation until the pinned wrapper's
parameter-queue behavior is verified in Live. Host timing fields, CC input
mapping and MIDI output support must be qualified per host, with
unsupported cases documented rather than marked as passes.

Gates 5 and 6 are checked mechanically by `scripts/vst3/package-check.mjs`
and CI (`vst3-windows.yml`); [RELEASE.md](RELEASE.md) lists the remaining
release prerequisites and the #432 user decisions, all **pending user
decision** and recorded in "Open decisions" below.

## Decided

| Decision | Answer |
| --- | --- |
| Silent stereo output (L1) | Every build, dev and release, has one stereo audio output that is always silent (`PLUG_CHANNEL_IO "0-2"`, `plugin/config.h`). The user decided after testing in Live 11.3.43: the zero-bus build failed to open, with Live's Log.txt saying "VST3: No valid output bus could be found for input bus 0", then "VST3: Failed: Puncher (dev)"; the build with the silent output opened, played, and its MIDI reached a second track. `HostSmokeTest` fails on any non-zero output sample but an audition's (#466) |
| Audition sound (#466) | A step's audition is heard on the stereo output, rendered in the editor with the browser app's synth (`app/src/audio/audition.worker.ts`, spessasynth_core, MuseScore_General 0.2.0) at the host's rate, a chunk at a time, and played by native (`plugin/AuditionSound.h`) from the next block. The PCM crosses through a WebView2 shared buffer of 4 slots (an iPlug2 source edit hands native the `ICoreWebView2`, `scripts/vst3/fetch.mjs`), never as JSON. The SoundFont ships in the bundle and loads when the editor opens; until then an audition is MIDI only. Each voice plays its own instrument (the picker is back, saved with the patch). An audition is always sent as MIDI as well (#499, which removed #466's setting; a saved `AUDN` section is skipped). Another audition, stopPreview, panic, the host starting, a reset, the editor closing and a bypassed block fade the sound out over 3 ms; Live's device off calls no `process` (nothing can fade), so on resuming after a gap the rest fades out rather than playing on. Sequencing stays MIDI only, and the output is silent apart from auditions. Measured: the first chunk leaves the editor 15–40 ms after the click |
| CCs out (L4) | No fallback needed: CC 1, 11, 74 and 20, pitch bend and channel aftertouch all reached a second track in Live 11.3.43 (2026-10-26) |
| A track per voice (L5) | Voice ports (#516): each voice of one Puncher can go to a MIDI port already on the computer, chosen in Settings → MIDI. Live's MIDI From offers no channel or voice of a plug-in; extra VST3 event buses and ports made by the plug-in both failed in Live 11 (`qualification/live11/RESULTS.md`); a second Puncher per voice (#464) was rejected by the user, and #514 removes its menu |
| No audio export; host offline render not claimed | 2026-11-12, the user: audio export is not a plug-in feature. The freeze and export rows left the pass and the release gates (Product scope) |
| A theme per instance | 2026-11-12, the user: each instance can have its own theme (#569) |
| Transport: host, plus own play (#451, #473) | #451 made the host's Play the only one: a plug-in can't start, stop or locate the DAW, so the editor showed the host's state read only, with All notes off in Stop's place. #473 reverses that for while the host is stopped: the editor's Play and Stop (capability `ownPlay`) run the sequence on native's own clock (`EngineRunner::PlayOwn`/`OwnTime`), from beat 0 at the host's tempo (the patch's when the host reports none) and signature, from the selected step. The host starting takes over (own play's notes off, then the host's run from the host's position); the host stopping doesn't restart it. No pause. While the host plays, or record is armed, Play is off. Own play isn't saved, and plays on with the editor closed until Stop, the host starting, a panic, a reset or bypass |

## Open decisions

Owned by the user; record each answer here and in the issue that needs it.

| Decision | Needed by | Options |
| --- | --- | --- |
| What to do with #464's voice-output code | Before #434 | #514 removes its menu but leaves the instance role, the `VOUT` chunk section and its tests in place. Remove them (and keep reading old chunks), or keep them unreachable |
| CC input channel count | #428, #430 | Today `VST3_NUM_CC_CHANS`=0: the host sends no CC, pitch bend or aftertouch (notes only). Each channel enabled adds 130 host-visible parameters (1 → 140 in all, 16 → 2,090) |
| Native mute/solo deviation | #430, #431 | Keep the approved deviation (a muted voice keeps running, only its output is filtered, so on unmute it resumes from a different step than the browser, which disables the voice), or match the browser |
| Native recorder | #428, #429 | The recorder lives in the editor; native only holds input for an armed recorder while the editor is closed. A native recorder writing the patch would let a take survive a save with the editor closed |
| Accent drags in host undo | #430 | A drag of the accent control is many host undo steps today; one step needs begin/end gesture messages in the bridge protocol |
| Dev class ID | #422 | Dev builds use their own class ID (`CB49EE76-…`, plugin/README.md); keep it separate from the reserved release ID, or reuse the release ID with a "(dev)" name |
| Dev install location | #422 | VST3 system folder (needs admin, Live's default) or the Live 11.1+ VST3 custom folder |
| Release install location | #432 | Per-machine `C:\Program Files\Common Files\VST3` (the installer's proposed default), per-user, or a custom folder (all three are implemented) |
| Distribution licence | #432, #433 | The licence the plug-in ships under (notices list only third-party terms today) |
| Branding and release identity | #432, #433 | Release name (`Puncher`), the reserved release class ID and vendor; packages use the dev identity until decided |
| VST trademark use | #433 | Whether and how the VST compatible logo/wording is used, per Steinberg's licensing terms |
| Bundling the WebView2 installer | #432 | Rely on the installed Evergreen Runtime (installer warns when missing), or bundle Microsoft's Evergreen Standalone Installer under its redistribution terms |
| Second qualified host | #433 | None for the first release (the pass is Live 11 only; REAPER stays a diagnostic), or qualify REAPER or another Windows DAW before release |

## References

Checked for this update. Framework APIs, dependency versions, licenses and
redistribution terms must be rechecked at the exact implementation pins.

- [iPlug2 webviews](https://github.com/iPlug2/iPlug2/wiki/Using-WebViews)
- [iPlug2 IWebView API](https://iplug2.github.io/docs/class_i_web_view.html)
- [VST3 host timing context](https://steinbergmedia.github.io/vst3_doc/vstinterfaces/structSteinberg_1_1Vst_1_1ProcessContext.html)
- [MIDI in VST3](https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical%2BDocumentation/About%2BMIDI/Index.html)
- [VST3 CC output events](https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical%2BDocumentation/Change%2BHistory/3.6.12/LegacyMIDICCOutEvent.html)
- [Ableton: Accessing the MIDI output of a VST plug-in](https://help.ableton.com/hc/en-us/articles/209070189-Accessing-the-MIDI-output-of-a-VST-plug-in) — the two-track routing
- [Ableton: VST/AU plug-in doesn't appear in Live's Browser](https://help.ableton.com/hc/en-us/articles/115000349184) — plug-in sources and rescans

Community reports behind the L-table warnings (anecdotal; verify in #422):

- [JUCE forum: VST3 MIDI plugins won't load in Ableton Live](https://forum.juce.com/t/vst3-midi-plugins-wont-load-in-ableton-live/36323) — zero-bus and category behaviour (L1, L2)
- [JUCE forum: MIDI CC from VST3 in Ableton Live 11](https://forum.juce.com/t/midi-cc-from-vst3-in-ableton-live-11/51107) — CC output in Live 11.3 (L4)
- [Ableton forum: VST3 custom folder in Live 11](https://forum.ableton.com/viewtopic.php?p=1799171) — custom folder reliability
