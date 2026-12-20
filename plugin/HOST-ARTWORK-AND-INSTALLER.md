# Host artwork and a Windows installer: research and plan

Research and a plan only (2026-12-13). Nothing here is built. It sits beside
[PLAN.md](PLAN.md) and [RELEASE.md](RELEASE.md) because `plugin/` keeps its
plans at the top level; there is no `plugin/docs/`.

It answers three questions:

1. Which hosts show a picture of a plug-in that the plug-in's maker can supply.
2. How Puncher should supply those pictures.
3. What a real installer window for Windows should do, and with which tool.

**How sure each fact is.** Every row and claim carries one of these:

- **Official**: stated in the vendor's own documentation (linked in Sources).
- **Seen here**: observed on the maintainer's machine (FL Studio, 2026-12).
- **Forum**: only forum posts or third-party tools say so.
- **Not verified**: looked for and not found; treat as unknown.

## The findings that matter most

1. **Only two hosts take a picture from the plug-in's maker without a
   partnership**: FL Studio (a PNG in a per-user folder, written by an
   installer) and Cubase/Nuendo (PNG files inside the VST3 bundle, no
   installer step). Native Instruments' NKS artwork needs a partner agreement
   with NI. Every other host checked either makes its own screenshot when the
   user asks, or shows no picture at all.
2. **Two kinds of artwork can ship inside the bundle today**: Steinberg's
   snapshots (`Contents/Resources/Snapshots/`) and the Windows Explorer folder
   icon (`desktop.ini` + `PlugIn.ico`). `package-check.mjs` already allows
   both.
3. **The signing step in RELEASE.md no longer matches what can be bought.**
   Since 1 June 2023 public certificate authorities must keep code-signing
   keys in hardware, so the planned "PFX file in a GitHub secret" cannot be
   obtained for a new certificate. An EV certificate also no longer skips the
   SmartScreen warning. The practical routes are Azure Artifact Signing (if
   the maintainer's country qualifies) or SignPath Foundation (needs an open
   source licence, which is itself a pending decision).
4. **An installer that asks for admin rights cannot safely write per-user
   files**, and FL Studio's picture folder is per-user (on this machine it is
   under OneDrive, so the path must come from the registry, never from a
   guessed `Documents`). The artwork step has to run as the person who
   started the installer, not as the administrator.

## 1. Which hosts show a supplied picture

### Hosts with a mechanism the maker can use

| Host | Where the file goes | Name the host matches | Format and size | When the host reads it | Host's own picture | How sure |
| --- | --- | --- | --- | --- | --- | --- |
| **FL Studio, Patcher map** | Per-user: `<Shared data>\FL Studio\Artwork\Thumbnails`. `<Shared data>` is the `Shared data` value of `HKCU\Software\Image-Line\Shared\Paths` (default `Documents\Image-Line`; here `OneDrive\Documents\Image-Line`). macOS: not verified (expected `~/Documents/Image-Line/FL Studio/Artwork/Thumbnails`) | `<name in FL's plug-in database>.png`. That name defaults to the plug-in's own name (`Puncher (dev)`); a user who renames the database entry loses the match | PNG. FL's own set is 184x128 | When FL starts | None for third-party plug-ins: a puzzle piece. The wrapper menu has "Make editor thumbnail" (Official), but where it writes and whether it replaces a supplied file is not verified | Seen here; folder also Forum |
| **Cubase / Nuendo, Media rack** (right zone, Media tab, VST instruments and effects) | Inside the bundle: `Contents/Resources/Snapshots/`. Same on Windows and macOS | `<processor class ID as 32 hex digits>_snapshot.png`, and `<id>_snapshot_2.0x.png` for high-DPI screens. No scale in the name means 1x | PNG. No size is documented anywhere (Forum: a Steinberg thread asked and got none). It is meant to be a picture of the editor | Not documented; the files are part of the scanned bundle, so expect a rescan | The user can capture one with "Add VST Plug-in Picture to Media Rack" (Official). Those go to `Documents\Steinberg\VST Thumbnails` (Forum). Which wins when both exist: not verified | Official (VST 3.6.10 and later) |
| **Windows Explorer** (not a host, but the same idea) | Bundle root: `desktop.ini` and `PlugIn.ico` | `desktop.ini` holds `[.ShellClassInfo]` and `IconResource=Plugin.ico,0` | ICO | When Explorer draws the folder | None | Official. Needs file attributes: `desktop.ini` system + read-only + hidden, `PlugIn.ico` read-only + hidden. A zip does not keep them, so an installer must set them |

`moduleinfo.json` (VST 3.7.5 and later) can also list each class's snapshots
(`"Snapshots": [{ "Scale Factor": 1, "Path": "..." }]`, Official). Puncher's
bundle has no `moduleinfo.json` (iPlug2's CMake does not run the SDK's tool,
RELEASE.md). The 3.6.10 file-name rule predates that file, so the names alone
should be enough; that is an inference to confirm in Cubase.

### Hosts that need a partnership

| Host | What it takes | How sure |
| --- | --- | --- |
| **Maschine, Komplete Kontrol (NKS)** | A set of PNGs in a shared folder (`C:\Users\Public\Documents\NI Resources\image\<vendor>\<product>\`, macOS `/Users/Shared/NI Resources/image/...`): `VB_logo.png` 279x47, `VB_artwork.png` 96x47, `MST_artwork.png` 134x66, `MST_logo.png` 240x96, `MST_plugin.png` 190x75, `OSO_logo.png` 417x64, lower-case folder names, a `.meta` file, plus colour and short-name JSON, and a product XML in NI's `Service Center` folder. The SDK that defines all of this is under NI's partner NDA; there is no fee but NI must grant access. Whether NKS accepts a plug-in that only generates MIDI is not verified | Sizes and names: Forum / third-party (PresetMagician). Partner NDA: Official |

Writing these files without the partner kit is what community tools do. It is
unsupported, the results are reported as mixed, and it is not planned here.

### Hosts that make their own picture (nothing to supply)

| Host | What it does | Can a maker supply one | How sure |
| --- | --- | --- | --- |
| **Studio One / Fender Studio Pro** | Its own plug-ins ship with thumbnails. For others the user opens the plug-in and picks "Update Plug-in Thumbnail"; it then shows in the browser's Thumbnail and Gallery views | Storage folder and name rule not verified; no sign it reads bundle snapshots | Official (the menu); rest not verified |
| **Reason** | The user clicks the camera in the plug-in window; Reason scales the shot for the browser and the rack device. Without one, a generic panel | Not verified | Official (the camera) |
| **Waveform** | Captures a picture the first time a plug-in's window opens; a camera button retakes it; stored in a "Plugin Images" folder in Tracktion's settings folder | Not verified | Forum (a Tracktion 7 era thread; may be out of date) |
| **FL Studio, plug-in database and Plugin Picker** | "Add to plugin database" may store a `.png` beside the entry's `.fst` (Forum). On this machine the database holds 826 `.fst` files and no `.png` at all, so this FL version stores none there (Seen here) | Not verified; nothing to plan | Mixed |

### Hosts with no per-plug-in picture found

| Host | What was checked | How sure |
| --- | --- | --- |
| **Ableton Live 11/12** | The manual shows generic icons in the browser; a forum thread asks for thumbnails | None found (Official manual, Forum) |
| **Bitwig Studio** | The user guide's browser chapter: an icon and a name | None found |
| **REAPER** | Cockos's FX browser pages. Pictures exist only through third-party add-ons that take their own screenshots | None native |
| **Logic Pro, GarageBand, MainStage** | Apple's Plug-in Manager guide: lists by category and maker | None found. AUv3 extension icons not verified |
| **Cakewalk / Sonar** | Only track icons (`<Developer>-<Plugin>_cnps.png`, Forum), which are not browser pictures | None found |
| **Akai MPC software / MPC Beats** | Akai's pages on scanning third-party plug-ins | None found |
| **Pro Tools** | AAX only; Puncher has no AAX build | Not applicable |
| **Plug-in managers** (OwlPlug, Native Access, Waves Central, Splice) | OwlPlug's README mentions no artwork read from a bundle; the others are stores for their own catalogues | None found / not verified |
| Cantabile, Gig Performer, Digital Performer, Samplitude, Mixcraft, MuLab, Ardour/Mixbus, Unify, Blue Cat PatchWork, Element, VST Live | Not researched in depth | Not verified |

## 2. How Puncher supplies the pictures

### What exists today

- `scripts/vst3/install-dev.ps1` (uncommitted, branch `vst3/fl-studio-host`)
  copies `plugin/resources/fl-studio/Puncher (dev).png` (184x128, the app icon
  small in the middle, made by hand from `app/public/icon-512.png`) into FL's
  Thumbnails folder, found through the registry value above, only when the
  `FL Studio` data folder exists.
- `plugin/README.md`, "Voice buses", paragraph "The picture in Patcher"
  records the rule.
- The release package (`scripts/vst3/package-installer/Install-Puncher.ps1`)
  does not copy it.

### Inside the bundle (no installer step)

| Artwork | File in the bundle | Notes |
| --- | --- | --- |
| Cubase/Nuendo snapshot | `Contents/Resources/Snapshots/<class id>_snapshot.png` and `..._snapshot_2.0x.png` | A screenshot of the real editor, not the icon: the Media rack shows what the plug-in looks like. `pnpm verify:shot` can already take it from `plugin.html` with the fake bridge, at 1x and 2x |
| Explorer folder icon | `desktop.ini`, `PlugIn.ico` at the bundle root | `package-check.mjs` already allows both names (`BUNDLE_ROOT_EXTRAS`). The installer sets the attributes; the zip route cannot, so there the icon simply does not show |

The snapshot adds a few hundred KB to a 1.6 MB package. It must pass
`app/scripts/pluginBundleCheck.ts`, which walks everything under `Resources`;
the issue confirms a PNG there is accepted.

### Outside the bundle (an installer writes it)

| Artwork | Destination | Who writes it |
| --- | --- | --- |
| FL Studio Patcher picture | `<Shared data>\FL Studio\Artwork\Thumbnails\<plug-in name>.png` | `install-dev.ps1` (dev), the release installer, and `Install-Puncher.ps1` for the zip route. Only when FL's data folder exists. Never overwrite a file the installer did not write unless it is byte-identical to an older Puncher one |

Nothing else needs a file outside the bundle. NKS is left out until there is
a partner agreement.

### Names follow the build's identity

No picture's name is typed by hand. Each comes from the identity the build
already declares (`plugin/config.h`, repeated in the package's
`build-info.json`):

| Picture | Name comes from | Dev build | Release (once "Branding and release identity" is decided) |
| --- | --- | --- | --- |
| FL Studio | `PLUG_NAME` | `Puncher (dev).png` | `Puncher.png` |
| Snapshot | the processor class ID, dashes removed | `CB49EE763F1E2C604297651F3D6ECC70_snapshot.png` | `9F3755168E7CD1D42F39486690ADAF1D_snapshot.png` |
| Explorer icon | fixed by the VST3 format | `PlugIn.ico` | `PlugIn.ico` |

The release name `Puncher` and the reserved class ID are still an open
decision (PLAN.md, "Branding and release identity"). Nothing in this plan
needs the answer early: the generator reads whatever the build says.

### One source, generated images

- **Sources**: `app/public/favicon.svg` (or `icon-512.png`) for everything
  drawn from the icon; the editor itself for the snapshot.
- **One script**, `scripts/vst3/artwork.mjs`, writes every size into
  `plugin/resources/artwork/`:
  - FL: 184x128 PNG, icon centred on the theme's background colour.
  - `PlugIn.ico`: 16, 24, 32, 48, 64 and 256 px in one file. An ICO is a small
    header around PNG images, so the script writes it directly.
  - Snapshot: 1x and 2x, through `pnpm verify:shot` against the plug-in editor.
  - Installer wizard images (section 3) and, later, a macOS `.icns`.
- **No new dependency**: rendering goes through headless Edge, which
  `verify:shot` already drives, rather than adding an image library.
- **The outputs are committed**, like the other generated fixtures in this
  repo, because the package zips must be identical for identical inputs and a
  browser render can change with the browser's version. The script has a
  check mode that fails when the icon-derived files differ from a fresh
  render by more than a small tolerance; the snapshot is refreshed by hand
  when the editor's look changes (a release checklist line).
- `vst3:build` copies the snapshot files and the icon into the bundle under
  the names in the table above; `package.mjs` puts the FL picture in the
  package beside the bundle.

## 3. A Windows installer with a real window

### What is already decided or built

- The package is a zip with `Install-Puncher.ps1` (per-machine default,
  `-Scope User`, `-Destination`, upgrade by rename with `-Rollback`,
  `-Uninstall`, refuses with a DAW open, checks the DLL's hash, checks
  Windows 10 1909+, warns when WebView2 is missing).
- Pending user decisions that the installer inherits: install location
  (per-machine proposed), bundling the WebView2 installer (no proposed),
  licence, release identity.
- Out of scope for the first release: macOS.

The installer below replaces the script as the main download. The zip stays
as the manual route.

### Tool: Inno Setup

| Tool | Fit | Why / why not |
| --- | --- | --- |
| **Inno Setup** (7.1 / 6.7, free; commercial users are asked to buy a licence) | **Recommended** | A wizard out of the box. One installer offers "for everyone" or "just me" (`PrivilegesRequiredOverridesAllowed=dialog`), and `{autocf64}\VST3` resolves to the right VST3 folder for each. Finds programs that hold the files it is replacing through Windows Restart Manager. Pascal script for the registry look-ups and per-host steps. An uninstall entry in Windows settings by default. Silent switches (`/VERYSILENT`), which winget needs. One small compiler on the CI runner. It is what iPlug2's own installer templates and most small plug-in makers use (Forum) |
| WiX (MSI) | Possible | Plain dialogs unless a custom UI is written; custom steps are heavy; has an Open Source Maintenance Fee for anyone earning over US$10,000 a year with it. No gain for one folder and a few pictures |
| NSIS | Possible | Free, but per-user/per-machine, locked-file detection and uninstall are all hand-written |
| MSIX | **No** | A packaged app cannot write outside its own container or load its code into another program's process (Official). A VST3 has to do both |
| Advanced Installer, InstallShield | No | Paid, nothing needed here |

### What the installer does, page by page

1. **Welcome**, with the version. Licence page once a licence is chosen.
2. **Who it is for**: everyone on this PC (asks for admin, installs to
   `C:\Program Files\Common Files\VST3`, the folder Live 11 and FL scan by
   default) or just me (`%LOCALAPPDATA%\Programs\Common\VST3`, no admin; Live
   needs it set as its VST3 custom folder, and the page says so). The default
   follows the "Release install location" decision.
3. **What was found**: a short list, each with a tick box.
   - Microsoft Edge WebView2 Runtime: found (version) or missing. When
     missing: "Download and install it now" (Microsoft's small Evergreen
     bootstrapper, about 2 MB, needs internet) or "Skip" with the plain
     consequence: the plug-in plays and saves, its window stays empty.
     Detection is Microsoft's documented `pv` registry value, as today.
   - FL Studio found: "Add Puncher's picture to Patcher". Shown only when the
     registry value and the data folder exist.
   - Cubase and Explorer need no entry: their artwork is in the bundle.
4. **Programs using the plug-in**: if any running program has the old DLL
   loaded, name it and ask the user to close it, then check again. Inno's
   Restart Manager support finds these by the locked file, so no list of DAW
   process names is needed for an upgrade. It must only ask, never close a
   DAW itself: an unsaved project is at stake. Inno has no built-in
   "warn only" setting, so this is a short script in `PrepareToInstall`
   (`CloseApplications=no` plus the check). On a first install nothing is
   locked; a running DAW just needs a rescan afterwards.
5. **Install**: copy the bundle, set the Explorer icon attributes, run the
   WebView2 bootstrapper if chosen, then the per-user artwork step.
6. **Done**: "Rescan plug-ins in your DAW", with the one line for Live and FL.

Kept from `Install-Puncher.ps1`: the Windows 10 1909 minimum, never touching
`%LOCALAPPDATA%\Puncher` or patches, and refusing to replace a folder that is
not a Puncher bundle. Dropped: the DLL hash check against `build-info.json`
(the installer's own signature covers its contents) and `-Rollback` (the
previous installer is the rollback).

**Dev and release side by side.** Each identity gets its own fixed installer
ID (`AppId`), so the dev build and a release never upgrade or uninstall each
other, matching their separate class IDs.

### Per-user files from an installer running as admin

When a standard user installs "for everyone", Windows asks for an
administrator's password and the installer then runs as that administrator:
its `HKCU` and `Documents` are the administrator's, not the user's. Inno's
documentation says user-level files should not be written in that mode. So:

- The FL picture is written by a `[Run]` step marked `runasoriginaluser`,
  which Inno runs as the person who started the installer. The step is a
  small script shipped in the installer (the same logic as `install-dev.ps1`).
- That flag does nothing when the installer was started from an already
  elevated program. Then the step runs as the admin and writes the picture
  only if that account has an FL data folder; otherwise it is skipped
  silently. The plug-in works either way; only Patcher's picture is missing.
- "Just me" installs have no such problem.

### Uninstall

- From Windows settings (Inno registers it). Removes the bundle and the
  Explorer icon files.
- Removes the FL picture only where the uninstaller can see the same user's
  folder and the file is the one it wrote. A leftover 3 KB picture is
  harmless and the uninstall page does not promise otherwise.
- Leaves patches, `%LOCALAPPDATA%\Puncher` and the WebView2 runtime (other
  programs use it).
- Same "close the program using it" check as install.

### Code signing and SmartScreen

What is true now:

- An unsigned installer shows "Windows protected your PC"; the user must
  click "More info" then "Run anyway". A signed one from a new publisher
  still warns until enough people have run it, but shows the publisher's
  name. An EV certificate no longer skips this (Official, Microsoft).
- Windows 11's Smart App Control blocks unsigned executables and DLLs that
  have no reputation, and it checks everything loaded, not only downloads.
  So the plug-in DLL must be signed as well as the installer.
- Public certificate authorities must keep code-signing keys in hardware
  since June 2023, and certificates issued from March 2026 last at most
  460 days. A downloadable PFX is no longer sold.

So `package-sign.ps1` and the `sign` job (a PFX in `PUNCHER_SIGNING_PFX_BASE64`)
need a different signing step, which RELEASE.md already hints at for hardware
keys. The options:

| Route | Cost | Conditions | Fit |
| --- | --- | --- | --- |
| **Azure Artifact Signing** (was Trusted Signing) | From US$9.99 a month | Organisations in the US, Canada, EU, UK and some others; **individuals only in the US or Canada**; identity check takes days to weeks | First choice if the maintainer qualifies. A GitHub Action (`azure/artifact-signing-action`) signs on the Windows runner with no key in the repo |
| **SignPath Foundation** | Free | Open-source project with an OSI licence and a public repo, no proprietary parts; the Foundation, not the maintainer, is named as publisher; each release is approved by a named person | First choice if the project goes open source. Blocked today by the missing licence decision |
| A certificate on a cloud key service (for example SSL.com eSigner) | A few hundred US$ a year | Identity check | Fallback |
| Unsigned | Free | | Acceptable only for a private beta, with the warning explained on the download page |

Order in the build: sign the DLL, compile the installer (Inno signs its
uninstaller during this step), sign the installer, then hash. The existing
gate that refuses to sign a package with release blockers stays in front.

### After the first release

- **winget**: `winget-pkgs` accepts Inno installers and knows their silent
  switches. It needs clean silent install and uninstall, which this plan
  gives. Whether it helps SmartScreen reputation is not verified.
- **Microsoft Store**: not possible for a VST3 (it needs MSIX).

### What macOS would need (not in this release)

- A `.pkg` built with `pkgbuild`/`productbuild` installing to
  `/Library/Audio/Plug-Ins/VST3` (or `~/Library/...` for one user), a
  universal binary (Apple silicon and Intel).
- An Apple Developer Program membership (US$99 a year): a Developer ID
  Application certificate for the bundle, a Developer ID Installer
  certificate for the package, hardened runtime, notarisation with
  `notarytool`, then stapling.
- No WebView2 step: the editor would use the system's WKWebView.
- The bundle snapshots work unchanged. FL Studio's macOS thumbnail folder
  needs confirming. No `desktop.ini`; a Finder icon is a different mechanism.
- Everything in PLAN.md "Platform dependencies" (CoreMIDI for voice ports)
  comes first.

These macOS points were not checked against Apple's pages in this pass.

## Ordered steps, each the size of one issue

| # | Issue | Depends on | Done when |
| --- | --- | --- | --- |
| 1 | **Generate plug-in artwork from one source.** `scripts/vst3/artwork.mjs` writes the FL picture, `PlugIn.ico` and the two snapshots into `plugin/resources/artwork/`, named from `config.h`; check mode; replaces the hand-made `resources/fl-studio/Puncher (dev).png` | The uncommitted FL work landing | The check fails on a stale icon-derived file; `install-dev.ps1` copies the generated FL picture |
| 2 | **Put snapshots and the Explorer icon in the bundle.** `vst3:build` copies them in; `package-check.mjs` checks the snapshot name equals the build's class ID and that `pluginBundleCheck.ts` accepts it | 1 | A release build's bundle holds both; a wrong-ID snapshot fails the gate |
| 3 | **FL picture in the zip route.** `Install-Puncher.ps1` copies and removes it (same rule as `install-dev.ps1`), `INSTALL.txt` says so | 1 | Install and `-Uninstall` on a machine with FL add and remove the file; without FL nothing is written |
| 4 | **Inno Setup installer.** `scripts/vst3/installer/puncher.iss` built by `pnpm vst3:package`: the pages above, both scopes, WebView2 detection and optional bootstrapper, the locked-file check, Explorer icon attributes, the per-user artwork step, uninstall. Inno's compiler pinned in `pins.json` and fetched like the other SDKs. CI builds it and uploads it beside the zip | 2, 3; the install-location decision for its default | CI produces `Puncher-<version>-win64-setup.exe`; `/VERYSILENT` install and uninstall pass on the runner; `package-check.mjs` runs on the installed bundle |
| 5 | **Installer rows in the clean-machine pass.** Add to `qualification/packaging/CHECKLIST.md`: standard user installing for everyone with another account's admin password (FL picture lands for the right user or is skipped), upgrade with Live open, uninstall, no WebView2 | 4 | The user's pass is recorded in `RESULTS.md` |
| 6 | **Replace the PFX signing step.** Change `package-sign.ps1` and the `sign` job to the chosen route; sign DLL, uninstaller and installer in that order; update RELEASE.md "Signing" and prerequisite 3 | 4; the signing-route decision | A dispatched run in the protected environment produces files that pass `signtool verify /pa` |
| 7 | **Host checks for the supplied pictures.** Cubase: the snapshot shows in the Media rack with no `moduleinfo.json`. FL: what "Make editor thumbnail" writes and whether it replaces the supplied file | 2; someone with Cubase | Results in `qualification/HOST-MATRIX.md`; README's "The picture in Patcher" updated |
| 8 | **winget manifest** (after the first signed public release) | 6 and a published release | A manifest PR passes `winget-pkgs` validation |

Steps 1 to 3 are useful without the installer and can go first. Each one
updates RELEASE.md's "The package" section in the same change.

## Open questions for the user

1. **Signing route.** Which country is the publisher in, and will it be a
   person or an organisation? That decides whether Azure Artifact Signing is
   open to you. If the project is going open source, SignPath Foundation is
   free, with the Foundation named as publisher. This also settles whether a
   private beta ships unsigned.
2. **Default scope.** RELEASE.md proposes "everyone on this PC". Keeping it
   means the admin prompt and the per-user artwork caveat above; "just me"
   avoids both but Live needs its custom folder set. Which default?
3. **WebView2 when missing.** The pending decision compares "nothing" with
   bundling Microsoft's 180 MB installer. A third choice is the 2 MB
   bootstrapper that downloads the runtime: carried inside the installer, or
   fetched only when needed? (Its redistribution wording still needs reading.)
4. **Snapshot picture.** A screenshot of the editor with which patch, theme
   and size? Dark theme is assumed.
5. **Cubase check.** Do you have Cubase or Nuendo to confirm the snapshot
   shows? If not, it ships on the strength of Steinberg's documentation and
   is marked unverified.
6. **NKS.** Worth asking Native Instruments for the partner kit, or leave
   Maschine and Komplete Kontrol with their generic tile?
7. **Keep the zip?** Plan assumes yes (manual installs, the rollback switch).
8. **Where this document lives.** It is in the main checkout
   (`vst3/release-candidate`), untracked. It refers to work that is so far
   only in the `vst3/fl-studio-host` worktree; move it there if that is where
   the plug-in docs will be committed.

## Sources

Official:

- Steinberg, VST 3 plug-in format (bundle layout, `desktop.ini`, `PlugIn.ico`, snapshot names): https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical+Documentation/Locations+Format/Plugin+Format.html
- Steinberg, UI snapshots (3.6.10): https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical+Documentation/Change+History/3.6.10/UI+Snapshots.html
- Steinberg, `moduleinfo.json`: https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical+Documentation/VST+Module+Architecture/ModuleInfo-JSON.html
- Steinberg, "Add VST Plug-in Picture to Media Rack" (read from a search summary; the page refused the fetch): https://archive.steinberg.help/nuendo/v12/en/cubase_nuendo/topics/mediabay/mediabay_adding_effect_control_panels_to_media_rack_t.html
- Image-Line, external plug-ins and the plug-in database: https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/basics_externalplugins.htm
- Image-Line, wrapper ("Make editor thumbnail"): https://image-line.com/support/FLHelp/html/plugins/wrapper.htm
- Fender Studio Pro (Studio One), thumbnail and gallery images: https://fenderstudiopromanual.fender.com/en/Content/The_Browser_Topics/Thumbnail_and_Gallery_Images.htm
- Reason, VST screenshots: https://docs.propellerheads.se/reason12/VST.14.5.html
- Bitwig user guide, browsers: https://www.bitwig.com/userguide/latest/browsers
- Ableton Live manual, using plug-ins: https://www.ableton.com/en/live-manual/12/using-plug-ins/
- Apple, Logic Pro Plug-in Manager: https://support.apple.com/guide/logicpro/lgcp9e26ef17/mac
- Akai, scanning third-party plug-ins: https://support.akaipro.com/en/support/solutions/articles/69000822863-akai-pro-mpc-software-scanning-3rd-party-vsts
- Native Instruments, partner portal NDA: https://www.native-instruments.com/en/company/legal-information/partner-portal-non-disclosure-agreement/
- Native Instruments, NKS for developers: https://native-instruments.com/en/specials/komplete/this-is-nks/developers
- OwlPlug README: https://github.com/DropSnorz/OwlPlug
- Inno Setup, overview and versions: https://jrsoftware.org/isinfo.php
- Inno Setup, `PrivilegesRequiredOverridesAllowed`: https://jrsoftware.org/ishelp/topic_setup_privilegesrequiredoverridesallowed.htm
- Inno Setup, install modes and user areas: https://jrsoftware.org/ishelp/topic_admininstallmode.htm
- Inno Setup, `CloseApplications`: https://jrsoftware.org/ishelp/topic_setup_closeapplications.htm
- Inno Setup, `[Run]` and `runasoriginaluser`: https://jrsoftware.org/ishelp/topic_runsection.htm
- Inno Setup, constants (`{autocf64}`, `{usercf}`, `{userdocs}`): https://jrsoftware.org/ishelp/topic_consts.htm
- Inno Setup, command line: https://jrsoftware.org/ishelp/topic_setupcmdline.htm
- Microsoft, what MSIX packages cannot do: https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-prepare
- Microsoft, distributing the WebView2 Runtime: https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution
- Microsoft, SmartScreen reputation, EV, Smart App Control: https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
- Microsoft, Artifact Signing quickstart (who qualifies): https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
- Microsoft, Artifact Signing GitHub Action: https://github.com/Azure/artifact-signing-action
- Microsoft, winget manifests: https://learn.microsoft.com/windows/package-manager/package/manifest
- CA/Browser Forum, code signing requirements (hardware keys): https://cabforum.org/working-groups/code-signing/requirements/
- CA/Browser Forum, ballot CSC-31 (460 days): https://cabforum.org/2025/11/17/ballot-csc-31-maximum-validity-reduction
- SignPath Foundation terms: https://signpath.org/terms
- WiX maintenance fee: https://docs.firegiant.com/wix/osmf/ and https://robmensching.com/blog/posts/2026/02/04/osmf-v11/ (figures read from search summaries)

Forum, press and third-party (each claim above that rests on these says so):

- Image-Line forum, Patcher icons folder: https://forum.image-line.com/viewtopic.php?p=1635808
- Image-Line forum, database `.fst`/`.png`/`.nfo` and bad captures: https://forum.image-line.com/viewtopic.php?p=2076655
- Image-Line forum, VST3 previews: https://forum.image-line.com/viewtopic.php?p=1972355
- Steinberg forum, `VST Thumbnails` folder: https://forums.steinberg.net/t/current-favourite-newfeature-vst-plugin-pictures/116497
- Steinberg forum, no documented snapshot size: https://forums.steinberg.net/t/vst3-snapshot-size-bug/201831
- Steinberg forum, capture button missing for some VST3s: https://forums.steinberg.net/t/vst-picture-capture-function-menus-removed-for-spectrasonics-vst3-trilian-stylus-rmx-plugins/744329
- Sound On Sound, Studio One browser: https://www.soundonsound.com/techniques/studio-one-browser
- KVR, Tracktion "Plugin Images": https://www.kvraudio.com/forum/viewtopic.php?p=6400822
- PresetMagician, NKS file names and sizes: https://presetmagician.gitbook.io/help/faq/nks
- NI community, `NI Resources` image path: https://community.native-instruments.com/discussion/comment/203608
- UJAM support, NKS Service Center files (page refused the fetch): https://support.ujam.com/hc/en-us/articles/21202411081372-Manually-Installing-NKS-Support-Files-for-UJAM-Plugins
- Ableton forum, request for plug-in thumbnails: https://forum.ableton.com/viewtopic.php?p=1796042
- Cakewalk forum, track icons: https://discuss.cakewalk.com/topic/48281-track-icons-anyone
- REAPER Plugin Picker (third-party): https://sakhnovkrg.github.io/ReaperPluginPickerSite/
- JUCE forum, WebView2 with Inno Setup: https://forum.juce.com/t/webview2-and-inno-setup/66223
- JUCE forum, iPlug2's Inno template: https://forum.juce.com/t/vst-installer-for-windows-lesson/26219/2
- SSL.com, end of downloadable keys: https://www.ssl.com/article/code-signing-key-storage-requirements-will-change-on-june-1-2023/amp/

Seen on the maintainer's machine (2026-12-13, read only): FL Studio's shared
data path under OneDrive; `Artwork\Thumbnails\Puncher (dev).png` present; the
plug-in database holding `.fst` files and no pictures.
