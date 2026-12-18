# Release builds and packages (#432)

How a release candidate is built, checked, packaged and (later) signed, and
what still needs the maintainer before anything ships. Publishing, signing
with real credentials, tagging and merging to main are deploys: each needs
the user's explicit go-ahead (root `AGENTS.md`, `plugin/PLAN.md`).

## Commands

From the repo root, Windows, no admin:

| Command | Does |
| --- | --- |
| `pnpm vst3:build --release` | The release config in `plugin/build/release/`: `-DPUNCHER_RELEASE=ON -DPUNCHER_DEV_BRIDGE_PROBE=OFF`, a version resource, a PDB in `symbols/` (outside the bundle), CTest, then `package-check.mjs` |
| `pnpm vst3:validate --release` | SDK validator + HostSmokeTest host checks on it (the bridge/state checks need the dev probe); saves `qualification/validator/release.txt` |
| `pnpm vst3:package [--out <dir>]` | `scripts/vst3/package.mjs`: user zip, symbols zip, `SHA256SUMS.txt`, `build-info.json` (default `plugin/build/package/`) |
| `node scripts/vst3/package-check.mjs [--package <staged dir>]` | The release gates alone, on the build or a staged package |

CI does all of it on `windows-2022` (`.github/workflows/vst3-windows.yml`,
called from `ci.yml` for pushes to `main`, `rust-threads*` and
`feature/vst3-plugin`, and PRs into or out of `feature/vst3-plugin`), and also builds and fully
validates the dev config.

## What the gates prove (`scripts/vst3/package-check.mjs`)

- **VST3 only.** `out/` and the package hold one `.vst3` bundle: no bare
  DLL (VST2), `.vst`, `.component` (AU), `.aaxplugin`, `.clap`, `.exe`/`.app`.
- **A valid bundle.** `Contents/x86_64-win/PuncherDev.vst3` is an x64 PE DLL
  and the only file there; `Contents/Resources/` exists; nothing else at the
  root or under `Contents/`. iPlug2's VST3.cmake does not run the SDK's
  moduleinfotool, so there is no `moduleinfo.json` (parsed when present).
- **Release config.** No dev-only code in the DLL or its PDB (`ENFORCED`,
  failing): the bridge probe (`PuncherBridgeProbe`, `PuncherBridgeStatus`),
  the #422 status page (`window.puncherStatus`, `PUNCHER_STATUS_PAGE`) and
  the MIDI test generator (`TestGenerator`, found by name in the PDB).
  `PuncherDev.cpp` compiles the last two out under
  `#ifndef PUNCHER_RELEASE_BUILD` (#445), as does the generated
  `kEditorHtml`. The version resource equals `config.h`'s `PLUG_VERSION_STR` and
  CMake's `project(VERSION)` (the `ProductVersion` and `FileVersion`
  values); the PDB exists outside the bundle, and the DLL names it as
  `PuncherDev.pdb`, with no build path.
- **No payload.** Every bundle file and every sourcemapped module passes
  `app/scripts/pluginBundleCheck.ts` (SoundFonts, synth, audio workers,
  browser player, analytics, remote assets) plus audio-file extensions; the
  user package has no `.map`/`.pdb`.
- **Known release blockers** (`KNOWN_BLOCKERS`, empty since the release
  candidate): dev-only code known to be compiled in, reported, not failed.
  `build-info.json` lists them as `releaseBlockers`, the CI summary says
  "Not releasable", and the sign job refuses the package. When the build
  no longer contains one, `vst3:build --release` prints `ok CLEARED: ...`;
  move that entry unchanged to `ENFORCED` so it can never come back.

## The package

`Puncher-<version>-<commit>-win64.zip` (about 1.6 MB):
`PuncherDev.vst3/` (no sourcemaps), `Install-Puncher.ps1`, `INSTALL.txt`,
`THIRD-PARTY-NOTICES.txt` (the same plug-in-only notices that `vst3:build`
puts in the bundle at `Resources/web/THIRD-PARTY-NOTICES.txt`, in place of
the browser app's copy; the editor's Settings links it),
`dependency-inventory.json`, `build-info.json` (version, commit, class ID,
toolchain and source pins, blockers, DLL sha256). Apart from it:
`...-symbols.zip` (PDB + editor sourcemaps, never for users) and
`SHA256SUMS.txt` over both zips. Zips are deterministic for identical inputs.
Rebuilding replaces the current package's staging folder and archives, plus
`SHA256SUMS.txt` and `build-info.json`. Other files in `--out` are preserved.
The checksums cover only the archives produced by that run.

**Install** (`scripts/vst3/package-installer/`): per-machine to
`C:\Program Files\Common Files\VST3` (Live 11's default scan, needs an
elevated PowerShell) is the proposed default; `-Scope User`
(`%LOCALAPPDATA%\Programs\Common\VST3`, Live's VST3 custom folder) and
`-Destination` are the alternatives. Upgrade swaps by renames and keeps
`PuncherDev.vst3.previous` for `-Rollback`; `-Uninstall` removes only the
bundle and its rollback copy. It refuses to run with a known DAW open, to
replace or remove a folder that is not a Puncher bundle (a junction or
symlink never counts as one), or to install a DLL whose
sha256 differs from `build-info.json`. It never touches patches (they live in
the host's projects and user-saved files) or `%LOCALAPPDATA%\Puncher`.

**WebView2.** Not bundled. The installer reads the Evergreen runtime's
`pv` registry value (HKLM WOW6432Node, HKLM, HKCU) and, when missing,
warns and installs anyway. The intended behaviour is that the plug-in
still loads, plays and saves, and the editor stays empty until the runtime
is installed (the Evergreen Standalone Installer works offline). Not yet
proven: that is the user's pass (P6).

**Minimum Windows**: Windows 10 1909 (build 18363), x64, Live 11's own
minimum. The installer enforces it (`-Force` skips). Not yet proven on that
build (P7).

## Signing (prepared, not active)

The `sign` job runs only on a manual `workflow_dispatch` with `sign: true`,
in the `release-signing` environment, and skips itself with a notice when
its secrets are absent. Before that it fails on a staged package whose
`build-info.json` lists any release blocker (or no list at all), and
`package-sign.ps1` repeats the check. It signs and RFC 3161-timestamps the DLL
(`scripts/vst3/package-sign.ps1`, `signtool /fd sha256 /tr /td sha256`),
verifies with `signtool verify /pa`, then re-zips and re-hashes
(`package.mjs --repack --signed`).

GitHub creates a missing environment, unprotected, the first time a job
names it. Create `release-signing` by hand before adding its secrets, with
required reviewers and a deployment-branch rule (only `main` or release
tags), so a dispatch from any other branch can never reach the
certificate.

## Licence findings (at the current pins)

| Component | Licence | Note |
| --- | --- | --- |
| iPlug2 (+ Cockos WDL) | Zlib | Acknowledgement appreciated, not required |
| VST 3 SDK v3.8.1_build_84 | MIT (`LICENSE.txt` at the pin) | GPLv3/proprietary options are gone since 3.8. The VST name and logo are optional; using them follows Steinberg's usage guidelines |
| WIL v1.0.240803.1 | MIT | Header-only |
| nlohmann/json 3.12.0 | MIT | Inside iPlug2 |
| WebView2 SDK 1.0.2903.40 | BSD-3-Clause | Static loader linked into the DLL; the runtime is not redistributed |
| Rust crates (itoa, memchr, ryu-js, serde, serde_core, serde_json, zmij) + std | MIT / Apache-2.0 / Unlicense / BSL-1.0 options | Proc-macro crates are build-time only and not listed |
| JS in the editor (react, react-dom, scheduler, mobx, jotai, jotai-optics, optics-ts, use-sync-external-store, use-l10n, musictheoryjs, mdi-react) | MIT, ISC; mdi-react MIT AND OFL-1.1 | use-l10n ships no licence file; its declared MIT terms and author are reproduced |
| Geist (UI font) | SIL OFL 1.1 | |
| MSVC static runtime (/MT) | Visual Studio distributable code | No notice needed |

No copyleft component ships in the plug-in. The full list with texts is
generated per build (`scripts/vst3/package-notices.mjs`).

## User decisions (pending)

| Decision | Options | Proposed |
| --- | --- | --- |
| Release install location (also in PLAN.md's Open decisions) | Per-machine system folder, or per-user | Per-machine `C:\Program Files\Common Files\VST3` (Live 11 scans it by default); per-user and custom folder documented. **Pending user decision** |
| Project distribution licence | The repo has no LICENSE file; choose one for the plug-in binary (and source, if published) | None proposed |
| Product name, branding and release identity | Ship as "Puncher" with bundle `Puncher.vst3` and the reserved release class ID (`plugin/README.md`, Identity), or keep the dev identity for a beta | Packages use the dev identity until decided |
| VST trademark use | Use "VST"/the logo (follow Steinberg's guidelines) or not | Not used |
| Bundle the WebView2 runtime installer | No (current), or include Microsoft's Standalone Installer (adds its terms and ~180 MB) | No |

## Release prerequisites

1. Done: the status page and test generator are compiled out of release
   builds and enforced by `package-check.mjs` (no known blockers).
2. The decisions above.
3. A code-signing certificate (OV or EV) the maintainer obtains; stored as
   `PUNCHER_SIGNING_PFX_BASE64` and `PUNCHER_SIGNING_PFX_PASSWORD` secrets
   of a `release-signing` environment with required reviewers;
   optional `PUNCHER_TIMESTAMP_URL` variable (default DigiCert). An EV key on
   a hardware token or cloud HSM needs a different signing step.
4. The clean-machine pass (`qualification/packaging/`, P1-P7) and the Live
   11 pass (`qualification/HOST-MATRIX.md`).
5. The user's authorization for the concrete artifact (#433).
