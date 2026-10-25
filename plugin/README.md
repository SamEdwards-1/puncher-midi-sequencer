# plugin/ — Puncher VST3 (Windows x64, MIDI only)

The native plug-in. Right now it is the **#422 host shell**, "Puncher (dev)":
an iPlug2 VST3 with no audio buses, one MIDI event bus each way, a state
chunk stub, a static-HTML WebView status page and a built-in MIDI test
generator. It exists to prove Ableton Live 11 and REAPER host a MIDI-only
VST3 before the real port. No synthesis code, by scope.

The plan and working agreement is [PLAN.md](PLAN.md); the issues under #421
are the spec. Repository rules are in the root `AGENTS.md`.

## Commands

From the repo root, Windows, no admin:

| Command | Does |
| --- | --- |
| `pnpm vst3:fetch` | Fetch iPlug2, the VST 3 SDK, WIL and WebView2 at the pins into `plugin/.deps/` (gitignored). No-op when current. `PUNCHER_VST3_DEPS=<dir>` uses a shared cache instead |
| `pnpm vst3:build` | Check the toolchain against the pins, fetch, configure, build Release, run the C++ tests (CTest) |
| `pnpm vst3:validate` | Build the SDK `validator` and `HostSmokeTest`, run both on the bundle, save `qualification/validator/default.txt` |
| `pnpm vst3:build --experiment-silent-stereo-out` | The L1 experiment bundle (below); `vst3:validate` takes the same flag |
| `scripts\vst3\install-dev.ps1` | **User only.** Copy a build to a folder the DAW scans; see [qualification/](qualification/) |

Output: `plugin/build/default/out/PuncherDev.vst3`. Build output stays in the
worktree so parallel lanes never overwrite each other's binaries. Nothing is
ever installed by the build (`IPLUG_DEPLOY_PLUGINS` is forced OFF; iPlug2's
default would copy into `C:\Program Files\Common Files\VST3`).

## Pins

`scripts/vst3/pins.json` is the single source. Git sources are pinned by
commit, the WebView2 package by sha256; `build.mjs` fails when the installed
toolchain differs (`--allow-toolchain-drift` reports instead).

| Input | Pin |
| --- | --- |
| iPlug2 | `39ea73aafe6f62fa0b52b9c633d2a480f5abb353` (master, 2026-10-18) |
| VST 3 SDK | `3cdf9ca5d1f5b1b21e0a86832aa4abe55607bd96` (v3.8.1_build_84); submodules base `fcf9da0b`, cmake `054c9143`, pluginterfaces `4f547e8e`, public.sdk `586dc5e6` |
| WIL | `f0c6a81c0c9a4b23b6801f40554b8bec425a83b4` (v1.0.240803.1, the tag iPlug2's WebView.cmake names) |
| WebView2 SDK | 1.0.2903.40, sha256 `ef128016…5542ad74` (the version iPlug2 names) |
| MSVC / Windows SDK | 14.38 (14.38.33130) / 10.0.22621.0, Visual Studio 2022 generator, x64 |
| CMake | 3.27.2-msvc1 (bundled with Visual Studio 2022) |
| Rust | 1.90.0, `x86_64-pc-windows-msvc` (matches `packages/engine-wasm/rust-toolchain.toml`; nothing Rust is linked yet, #423) |

The one change made to a fetched tree is in `scripts/vst3/fetch.mjs`
(`SOURCE_EDITS`): a hook in iPlug2's `WebViewCachePath()` so the plug-in
picks its own WebView2 user data folder (L10). It fails loudly if a pin bump
moves the code.

## Identity

Frozen for dev builds; a Live set finds a plug-in by class ID, so changing
one orphans every saved set that used it.

| What | Value |
| --- | --- |
| Display name / vendor | `Puncher (dev)` / `Puncher` |
| Bundle | `PuncherDev.vst3`, version 0.0.1 |
| Dev processor class ID | `CB49EE76-3F1E2C60-4297651F-3D6ECC70` |
| Experiment processor class ID | `1A191CC9-E827EF3A-919F7611-D1D03929` (`PuncherDevSilentOut.vst3`, "Puncher (dev) EXPERIMENT silent out") |
| Controller class ID | `680A95C2-B114D2F2-CA2AD691-9C3A86FD` (unused while iPlug2 builds a single-component VST3) |
| Reserved for release | `9F375516-8E7CD1D4-2F394866-90ADAF1D` — not used by any build yet |
| iPlug2 four-char codes | `PnDv` (plug-in), `Pnch` (manufacturer); not used for the VST3 IDs |

Dev builds have their own class ID (the "Dev build identity" open decision,
taken this way pending the user's say): a set saved with the dev build never
silently binds a release, and both can be installed at once.

## Bus layout and category (L1, L2)

- **Zero audio buses.** iPlug2's MIDI-effect type (`PLUG_TYPE 2`) adds a
  0-channel "Dummy Output" audio bus at the pinned commit
  (`IPlug/VST3/IPlugVST3_ProcessorBase.h`), so the shell is an instrument
  (`PLUG_TYPE 1`) with `"0-0"` I/O and has no audio bus at all. The validator
  reports `Audio Buses: [0 In(s) => 0 Out(s)]`, `Event Buses: [1 In(s) => 1 Out(s)]`.
- **Event buses: 16 channels each way** (`VST3_NUM_MIDI_*_CHANS=16`; iPlug2's
  default is 1). `VST3_NUM_CC_CHANS=0`: no MIDI-CC-to-parameter mapping on
  the input, which would add 2,080 hidden parameters to Live's list.
- **Subcategory `Instrument`** (iPlug2 would emit `Instrument|Synth` for
  `PLUG_TYPE 1`). Live has no VST MIDI-effect slot; an instrument loads on a
  MIDI track and gets clip MIDI, and the shell synthesises nothing, so not
  `Synth`. Confirmed or refuted by the user's Live pass (L2).
- **MIDI output encoding** (pinned iPlug2, `ProcessMidiOut`): notes as
  `kNoteOnEvent`/`kNoteOffEvent`; CC, pitch bend and channel aftertouch as
  `kLegacyMIDICCOutEvent` (controlNumber = CC, `kPitchBend` 129,
  `kAfterTouch` 128). This is the encoding L4 measures in Live.
- **L1 experiment** (`PUNCHER_EXPERIMENT_SILENT_STEREO_OUT`, CMake option,
  OFF by default): a separate plug-in with one silent stereo output, only to
  compare with the default in the same Live set. Keeping an audio bus is the
  user's decision (PLAN.md, Open decisions), never a default.

## Test generator and host report

`TestGenerator.h` (pattern documented there): eighth-note steps at the host
tempo over channels 1–4, each step sending CC 1, 11, 74, CC 20 (undefined),
pitch bend, channel aftertouch and a note; notes an octave lower while the
transport is stopped. It runs whenever `process()` is called.

The plug-in overrides `process()` to record the raw `ProcessContext` flags
and fields (L6, L7), counts every event it sends and every MIDI message it
receives, and on the main thread writes them once a second to
`%LOCALAPPDATA%\Puncher\dev\host-report.txt` (`-2`, `-3`… for more
instances; `host-report-silent-out*.txt` for the experiment). The status page
shows the same fields. The report exists even if the editor is never opened.

## Editor (L10)

A static HTML page (`resources/web/index.html`), compiled in as a string.
WebView2 user data goes to `%LOCALAPPDATA%\Puncher\dev\WebView2`, not
iPlug2's shared `%APPDATA%\iPlug2\WebViewCache` and never beside the host
exe. The React editor is #426.

Loading files from the bundle (for #426): only the helper is broken. The
pinned iPlug2's Release `LoadIndexHtml()` calls `LoadFile("index.html")`
with no folder, and the Windows `LoadFile()` ignores the bundle ID
(`IPlugWebViewEditorDelegate.h`, `IPlugWebView_win.cpp`). `LoadFile()` with
an absolute path works: it maps that file's folder to
`https://iplug.example/` (`SetVirtualHostNameToFolderMapping`), so sibling
JS, CSS and fonts load too. So #426 copies the built editor into
`<bundle>\Contents\Resources\web\` (a post-build step; iPlug2's VST3.cmake
only creates the empty `Resources` folder) and calls
`BundleResourcePath(path, gHINSTANCE)` + `web\index.html` → `LoadFile()`.
No iPlug2 source edit is needed.

## Tests

| Test | Runs in | Proves |
| --- | --- | --- |
| `tests/TestGeneratorTest.cpp` | `vst3:build` (CTest) | Pattern contents, note-off never dropped, stopped-octave marker, offsets in block |
| `tests/host/HostSmokeTest.cpp` | `vst3:validate` | Loads the bundle like a host: buses, class name and subcategory, MIDI out while playing / stopped / without context, CC encodings, state round trip, foreign chunk rejected |
| SDK `validator` | `vst3:validate` | Steinberg's conformance suite |

None of these prove a DAW routes the MIDI; that is the user's pass in
[qualification/](qualification/).

## Landmines

- **No SDKs in a fresh worktree.** `plugin/.deps/` is gitignored; run
  `pnpm vst3:fetch` (or any `vst3:` command). Never copy another lane's
  `.deps` by hand; share with `PUNCHER_VST3_DEPS` instead.
- **Live and REAPER lock the loaded DLL.** Close the DAW before rebuilding a
  bundle it has loaded or reinstalling, then rescan.
- **The state chunk is a stub** (`PNCH`, version 1, empty payload; format at
  `PuncherDev.cpp`). #429 replaces the payload; keep the magic and bump the
  version. iPlug2 appends its own bypass word after it.
- **Process-thread code** (`process`, `ProcessBlock`, `ProcessMidiMsg`) must
  not allocate, lock, log or touch files or the webview; it only writes
  `HostStats` atomics.
- **`index.html` must stay under 15,000 bytes** (MSVC string-literal limit);
  CMake fails the configure above that.
