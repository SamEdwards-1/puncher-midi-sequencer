# plugin/ — Puncher VST3 (Windows x64, MIDI only)

The native plug-in, "Puncher (dev)": an iPlug2 VST3 with no audio buses,
one MIDI event bus each way and a built-in MIDI test generator (the #422
host shell), now with the React editor embedded, the versioned native bridge
to it (#426) and saved state that restores with no editor (#429). The test generator still makes the
MIDI until #427 drives sequencing from the Rust engine. No synthesis code,
by scope.

The plan and working agreement is [PLAN.md](PLAN.md); the issues under #421
are the spec. Repository rules are in the root `AGENTS.md`.

## Commands

From the repo root, Windows, no admin:

| Command | Does |
| --- | --- |
| `pnpm vst3:fetch` | Fetch iPlug2, the VST 3 SDK, WIL and WebView2 at the pins into `plugin/.deps/` (gitignored). No-op when current. `PUNCHER_VST3_DEPS=<dir>` uses a shared cache instead |
| `pnpm vst3:build` | Check the toolchain against the pins, fetch, build the editor (`pnpm --dir app build:plugin`) and the Rust engine library, configure, build Release, run the C++ tests (CTest). `--skip-editor` reuses `app/dist-plugin`, and fails when an editor source is newer |
| `pnpm vst3:validate` | Build the SDK `validator` and `HostSmokeTest`, run both on the bundle (20 real editor open/close cycles; `--editor-cycles N`), save `qualification/validator/default.txt` |
| `pnpm vst3:build --experiment-silent-stereo-out` | The L1 experiment bundle (below); `vst3:validate` takes the same flag |
| `scripts\vst3\install-dev.ps1` | **User only.** Copy a build to a folder the DAW scans; see [qualification/](qualification/) |
| `pnpm vst3:build --release`, `pnpm vst3:package` | Release config, its gates, and the user/symbols zips: [RELEASE.md](RELEASE.md) (#432) |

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

Frozen-for-release candidates: the reserved release class ID above, and the
parameter IDs #430 adds. Saved state keys host parameters by ID (the chunk's
`PARM` section), so a parameter ID, once released, is never renumbered or
reused; the chunk names no class ID, so a version bump of the plug-in alone
never orphans a saved project (`StateChunkTest`'s frozen chunk).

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

## Editor (L9, L10, #426)

The React editor (`app/plugin.html`, `app/src/plugin/`), built by
`pnpm --dir app build:plugin` into `app/dist-plugin/` and copied by a
post-build step (`CMakeLists.txt`) into `<bundle>\Contents\Resources\web\`,
with `plugin.html` renamed `index.html`. `PuncherDev` loads it with
`BundleResourcePath(path, gHINSTANCE)` + `web\index.html` → `LoadFile()`,
which maps the folder to `https://iplug.example/` (WebView2
`SetVirtualHostNameToFolderMapping`), so chunks, CSS, fonts and workers load
from the bundle with no server, checkout or internet. Not `LoadIndexHtml()`:
its Release branch in the pinned iPlug2 passes a bare `index.html` and loads
nothing on Windows. No iPlug2 source edit.

Navigation is limited to `https://iplug.example/`, so only bundled content
reaches the bridge; downloads are refused (iPlug2's default). WebView2 user
data goes to `%LOCALAPPDATA%\Puncher\dev\WebView2` (L10). Default size
1024×720, host-resizable from 400×480 to 3840×2160 (`config.h`).

The #422 status page (`resources/web/index.html`, compiled in) is now a
diagnostic view: shown when the bundle has no `web\` folder or the host was
started with `PUNCHER_STATUS_PAGE=1`.

### Bridge

Protocol 1: the message list and rules are in
`app/src/plugin/nativeBridge.ts`; the native end is `EditorBridge.{h,cpp}`
(validation, authoritative patch/revision/epoch/controls, engine
preparation), carried by `PuncherDev.cpp` ("Main thread: editor bridge").
In short: `hello` → `ready` (session, capabilities, native state); edits
name their `baseRevision` and are acked once the engine holds them; stale
or invalid edits get an error and one resync per revision; no echoes either
way. Everything runs on the main thread; the process thread sees only the
panic flag and bumps the transport epoch. The editor sends each patch twice:
as PatchJSON (the document native keeps) and as the engine's MSQB message
(`enginePatchMessage.ts`), which `midiseq_patch_prepare` validates. Since
#429 the document also passes the browser's full file checks
(`midiseq_document_prepare`) and what plays is the engine patch derived from
it, so the document and the engine can't disagree. The Rust library links
statically with `+crt-static` (iPlug2 builds `/MT`).

**Cost per edit.** That check runs on the main thread (Live's UI thread)
for every patch the editor sends, and the editor sends one per change,
drags included. It is linear in the patch: measured for
`midiseq_document_prepare` alone in a release build (#429 review), about
2 ms for the demo patch (16 KB), 7 ms at 50 KB, 40 ms at 400 KB, 110 ms at
1.1 MB and 0.9 to 1.4 s at the 11.6 MB maximum (300,000 envelope points),
on top of the editor message's own check and publishing the saved state.
Patches people draw are tens of KB, so edits stay well inside a frame; a
patch past about 1 MB would make the host's UI hitch on each edit. If such
patches turn up, prepare off the main thread and ack when done, or coalesce
the editor's sends during a drag (`BridgePlayer.setPatch`).

### Saved state (#429)

`StateChunk.{h,cpp}` (format and invariants in the header): a versioned,
CRC-checked, bounded chunk with the patch as a browser-format midiseq file,
the seed, the controls, host parameters and the engine's stopped runtime.
On restore the file runs through the browser's own parseFile and migrations
(ported to Rust in `packages/engine-wasm/src/document`, held to the
TypeScript by generated fixtures) before any editor exists; a refused chunk
keeps the state the instance had and is counted in the host report with its
reason (`stateError`). `SerializeState` copies bytes the main thread
publishes after every change, so a host's getState on any thread never
touches the bridge. Policy: no held notes and no transport position are
saved; a transport reset returns to the saved seed.

## Tests

| Test | Runs in | Proves |
| --- | --- | --- |
| `tests/TestGeneratorTest.cpp` | `vst3:build` (CTest) | Pattern contents, note-off never dropped, stopped-octave marker, offsets in block |
| `tests/EditorBridgeTest.cpp` | `vst3:build` (CTest) | Bridge bounds: nesting and size refused before parsing, ill-formed UTF-8 and overflowing numbers, outbox overflow → one resync |
| `tests/StateChunkTest.cpp` | `vst3:build` (CTest) | Saved state: round trip, the #422 stub, corrupt/truncated/oversized/future/crafted chunks, older file versions migrated, restore with no editor, a patch the file checks refuse, and the frozen chunk in `tests/fixtures/` restoring in a newer build |
| `tests/host/HostSmokeTest.cpp` | `vst3:validate` | Loads the bundle like a host: buses, class name and subcategory, MIDI out while playing / stopped / without context, CC encodings, state round trip, foreign chunk rejected |
| `tests/host/BridgeChecks.cpp` | `vst3:validate` (in HostSmokeTest) | Through the dev-build probe (`PUNCHER_DEV_BRIDGE_PROBE`): handshake, Unicode and ~11.6 MB (largest valid) patch round trips; saved state through getState/setState with the editor never opened, older files, refused chunks, duplicates; stale/malformed/oversized messages; real WebView2 editor open/close cycles with no leaks or echoes; two instances playing identically whatever the editor does |
| SDK `validator` | `vst3:validate` | Steinberg's conformance suite |

None of these prove a DAW routes the MIDI; that is the user's pass in
[qualification/](qualification/).

## Landmines

- **No SDKs in a fresh worktree.** `plugin/.deps/` is gitignored; run
  `pnpm vst3:fetch` (or any `vst3:` command). Never copy another lane's
  `.deps` by hand; share with `PUNCHER_VST3_DEPS` instead.
- **Live and REAPER lock the loaded DLL.** Close the DAW before rebuilding a
  bundle it has loaded or reinstalling, then rescan.
- **The state chunk is a saved-project format** (`StateChunk.h`, version 2).
  Change it only additively (a new section tag) or bump `kStateChunkVersion`
  and keep reading every older version; `tests/fixtures/state-chunk-v2.b64`
  is a chunk this build saved and must keep restoring (regenerate it only
  with a version bump, keeping the old one as a legacy case). iPlug2 appends
  its own bypass word after it.
- **Process-thread code** (`process`, `ProcessBlock`, `ProcessMidiMsg`) must
  not allocate, lock, log or touch files or the webview; it only writes
  `HostStats` atomics.
- **`index.html` must stay under 15,000 bytes** (MSVC string-literal limit);
  CMake fails the configure above that. (The status page, not the editor.)
- **The bridge has three ends that change together**: `nativeBridge.ts`,
  `fakeNativeBridge.ts` and `EditorBridge.cpp`. A rule changed in one and
  not the others makes the browser loop lie.
- **The bridge probe is dev-only.** `PUNCHER_DEV_BRIDGE_PROBE` (and the
  `queryInterface` override that exposes `IConnectionPoint`) is a CMake
  option, on for dev bundles; `vst3:build --release` (#432) configures with
  `-DPUNCHER_DEV_BRIDGE_PROBE=OFF` and `package-check.mjs` fails the release
  if the probe's strings are in the DLL. Dev-only code added later belongs
  behind `PUNCHER_RELEASE_BUILD`, with a marker in that check
  ([RELEASE.md](RELEASE.md)).
