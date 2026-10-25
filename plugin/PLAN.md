# VST3 plugin implementation plan

Updated 2026-10-24 against main `a612ac668278a4e51936cd00390c03bcaea1efcf`.
Integration branch: `feature/vst3-plugin`.

## Provenance and changes

Recovered the October 4 “Plan IPlug2 VST3 port” plan from chat
`01a10746-a43b-7692-8023-92746a450bf6`, plus the October 15 follow-up
“Find VST3 port planning” (`01a13e56-7586-78b3-ae12-78f6eb4bb1a5`).
The old ignored file was moved from the e22d worktree to 4e39; neither
file is present now. This is the updated, tracked implementation plan;
the historical ignored plan is not being force-added.

Keep iPlug2, the React/Vite webview editor, Windows x64 first, and MIDI-only
operation. Replace the proposed C++ engine rewrite with reuse of the Rust
engine already in packages/engine-wasm. The current browser boundary is
binary (JSON debug is optional), but native instance ownership and
real-time safety still need explicit work. File format is now version 11.
Use pnpm and current scripts; do not reuse obsolete npm build commands.

The old C++17 toolchain check and local SDK downloads were setup evidence,
not a working VST3. No plugin binary or DAW compatibility is established.

## Product scope

The plugin generates/processes MIDI for instruments supplied by the DAW.
There are **no SoundFonts, built-in synthesizers, voice instruments or
instrument selectors, audio rendering, audio export, or audio output**.
Voices remain independent musical lanes with notes, channels, patterns,
mutes and CC envelopes. Audition emits MIDI to the host only. Imported
browser instrument metadata cannot initialize or restore an instrument.

First release: Windows x64 VST3, initially one host event input/output bus
with per-voice channels. Preserve musical editing, undo/redo, themes,
localization, patch/pattern files, MIDI files and recording as qualified.
macOS, AU, CLAP, Linux, native standalone, MPE and hardware multiport routing
are separate future scope. Preserve the browser application's capabilities.

Prove zero audio buses in named target DAWs first. Do not introduce dummy
audio buses as an unreviewed workaround. REAPER is the initial reference;
qualify at least one additional Windows host and identify the user's
primary DAW before promising support. A host's VST3 support alone does not
prove usable MIDI routing.

## Architecture

- React/TypeScript: editing and display through explicit plugin composition.
- iPlug2/C++: VST3 lifecycle, host event/parameter adapters, transport and webview.
- Shared Rust: musical execution, built natively behind a per-instance C ABI.
- Non-real-time control side: validation, migration, patch preparation,
  serialization, resource loading and native/UI messaging.
- Process thread: adopt prepared revisions, consume host input/automation,
  render bounded work and emit current-block sample-offset MIDI.

The webview is never in the timing path. MIDI still has process deadlines;
an asynchronous current-block round trip cannot insert events after the
callback returns. Playback and state save/restore work with the editor
closed or never opened and during faster-than-real-time host processing.

Do not reuse WASM thread-local session/output storage as plugin-global
state. Define explicit handles, ownership, capacities and ABI errors.
Current clones/collections and dynamic state need auditing even though the
browser binary boundary reuses buffers. No allocation/free, locks, JSON,
logging, files, webview calls or waits in the callback. Reclaim snapshots
off-thread; bound overload and preserve note releases.

Use revisioned edits, request IDs, instance/session tokens and transport
epochs. Native state is authoritative; the UI receives acknowledgments and
throttled snapshots. State chunks are versioned, bounded and support
current v11 file migrations independently of the UI. Freeze stable plugin
and parameter IDs before saved-session compatibility tests.

## Repository map

| Area | Starting points | Work |
| --- | --- | --- |
| Shared engine | packages/engine-wasm/src/{lib,engine,model}.rs | Portable API, native library, real-time audit |
| Reference behavior | packages/core/src/engine, packages/core/src/wasm | Differential fixtures and browser regression coverage |
| Composition | app/src/stores/RootStore.ts | Replace concrete browser player/synth dependencies with platform composition |
| MIDI and clock | app/src/services/{SequencerPlayer,OutputRouter,AllOutDedupe,MIDIInput,MIDIRecorder}.ts | Native host adapters and behavioral parity |
| State | packages/core/src/file/file.ts and migrations | v11 compatibility, native chunks, safe restore |
| Build | app/package.json, app/vite.config.ts | Separate plugin entry, relative assets, no SoundFont hooks or audio dependencies |

Proposed implementation locations: plugin/ for the C++ shell/build/bridge/
state adapter; a portable/native Rust surface alongside the current crate;
app/src/platform and app/src/plugin for composition and editor integration;
scripts/vst3 for reproducible build/staging/validation. Final module naming
follows AGENTS.md. No copied third-party SDK trees or generated web bundles
are committed.

## Ordered work and dependencies

[VST3 plugin #421](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/421)
and its sub-issues are the execution source of truth.
Each child specifies scope, dependencies and acceptance evidence.

1. [prove MIDI-only host compatibility and pin the native toolchain (#422)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/422) — depends on nothing.
2. [expose the shared Rust engine through a per-instance native API (#423)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/423) — depends on #422.
3. [make Rust rendering and state handoff bounded and real-time safe (#424)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/424) — depends on #423.
4. [add a plugin frontend with no SoundFonts or voice instruments (#425)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/425) — depends on #422.
5. [embed the React editor and implement the versioned native bridge (#426)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/426) — depends on #422, #423, #425.
6. [drive sequencing from DAW transport with sample-offset events (#427)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/427) — depends on #422, #423, #424.
7. [implement host MIDI routing, input, recording and note ownership (#428)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/428) — depends on #423, #424, #427.
8. [persist native project state and current patch-file migrations (#429)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/429) — depends on #423, #424, #425.
9. [define stable host automation and performance controls (#430)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/430) — depends on #426, #427, #429.
10. [verify musical parity and qualify supported DAWs (#431)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/431) — depends on #426, #428, #429, #430.
11. [automate reproducible builds and distributable Windows packages (#432)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/432) — depends on #422, #425, #423, #429.
12. [complete beta validation, documentation and public release (#433)](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/433) — depends on #431, #432.

Dependency-ready tasks may proceed separately. Implementers branch from
feature/vst3-plugin and target it with PRs; do not merge without the
orchestrator's authorization. Follow repository checks: pnpm install,
typecheck, Biome and relevant test files; see new regression tests fail
before their fixes. Full-suite integration checks belong to the orchestrator.
Browser-visible changes also require the configured live preview.

## Release gates

1. Zero-audio-bus shell scans, runs and routes notes/CC in two named hosts.
2. Native behavior matches shared musical fixtures; callback safety and
   bounded capacity/overflow behavior have measured evidence.
3. Closed-editor playback, offline host processing, timing discontinuities,
   note release, recording, automation and independent instances pass.
4. Projects/presets restore before editor creation; migrations and corrupt
   state handling pass; stable IDs survive a simulated upgrade.
5. Plugin assets contain no SoundFonts, synths, instrument UI or audio export.
   Installed editor needs no checkout, dev server or internet.
6. SDK validator and host qualification pass; clean-machine install,
   update/uninstall, WebView2 handling, notices and signed artifacts pass.
7. Beta blockers are resolved and release docs/downloads are verified.
   Actual publishing requires the final artifact's release authorization.

Do not claim sample-accurate automation until the pinned wrapper's parameter
queue behavior is verified. Host optional timing, CC input mapping and MIDI
output support must be qualified, with unsupported cases documented.

Gates 5 and 6 are checked mechanically by `scripts/vst3/package-check.mjs`
and CI (`vst3-windows.yml`); [RELEASE.md](RELEASE.md) lists the remaining
release prerequisites and the #432 user decisions, all **pending user
decision**: release install location (proposed: per-machine
`C:\Program Files\Common Files\VST3`, with per-user and custom folder
documented), the distribution licence, branding and release identity, VST
trademark use, and bundling the WebView2 installer. When the "Open
decisions" table (#435) lands, these rows go there.

## References checked for this update

- [iPlug2 webviews](https://github.com/iPlug2/iPlug2/wiki/Using-WebViews)
- [iPlug2 IWebView API](https://iplug2.github.io/docs/class_i_web_view.html)
- [VST3 host timing context](https://steinbergmedia.github.io/vst3_doc/vstinterfaces/structSteinberg_1_1Vst_1_1ProcessContext.html)
- [MIDI in VST3](https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical%2BDocumentation/About%2BMIDI/Index.html)
- [VST3 CC output events](https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical%2BDocumentation/Change%2BHistory/3.6.12/LegacyMIDICCOutEvent.html)

Framework APIs, dependency versions, licenses and redistribution terms must
be checked at the exact implementation pins. The old local SDK/toolchain
versions do not establish a reproducible or qualified release environment.
