# Clean-machine package pass (#432)

User-run. Agents build the package and test the install script into a temp
folder; they never install into Program Files or launch a DAW. Record
results in [RESULTS.md](RESULTS.md).

## The machine

A supported Windows (Windows 10 1909 / build 18363 or later, x64; a fresh
VM or Windows Sandbox is fine) with **none** of: Node, Rust, Visual Studio
or any SDK, this repo, a developer PATH, a SoundFont, a Vite server. Ableton
Live 11 installed. No internet needed after copying the package over.

## The package

From the `vst3-package` artifact of the VST3 Windows CI run (or
`node scripts/vst3/package.mjs`): `Puncher-<version>-<commit>-win64.zip`.
Check its SHA-256 against `SHA256SUMS.txt`
(`Get-FileHash .\Puncher-*-win64.zip`). Unzip it; open PowerShell in the
unzipped folder.

## Steps

1. **Install, per-machine.** Close Live. Elevated PowerShell:
   `powershell -ExecutionPolicy Bypass -File .\Install-Puncher.ps1`.
   Expect `C:\Program Files\Common Files\VST3\PuncherDev.vst3` and the
   WebView2 line. Open Live, Preferences > Plug-Ins > Rescan. Puncher (dev)
   appears under Plug-Ins > VST3; load it on a MIDI track, open the editor:
   the React editor shows (not a blank or status page). Save the set as
   `pkg-test.als` with a pattern you edited.
2. **Upgrade.** Close Live. Run the installer from a newer package (or the
   same one again). Expect "Upgraded ..." and `PuncherDev.vst3.previous`
   beside it. Reopen `pkg-test.als`: the plug-in loads with your pattern.
3. **Roll back.** Close Live. `.\Install-Puncher.ps1 -Rollback`. Reopen the
   set: still loads, pattern intact.
4. **Uninstall.** Close Live. `.\Install-Puncher.ps1 -Uninstall`. Rescan in
   Live: Puncher is gone; `pkg-test.als` opens with the plug-in missing (not
   a crash). `%LOCALAPPDATA%\Puncher` and the `.als` file are still there.
   Reinstall and reopen the set: the pattern is back (it lives in the set).
5. **Per-user install.** Non-elevated:
   `.\Install-Puncher.ps1 -Scope User`. In Live turn on *Use VST3 Plug-In
   Custom Folder* and choose `%LOCALAPPDATA%\Programs\Common\VST3`; rescan;
   Puncher appears. Uninstall with `-Uninstall -Scope User`.
6. **WebView2 missing.** On a machine (or Sandbox) without the WebView2
   Runtime (check: `Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'`
   fails): the installer warns and still installs. In Live the plug-in loads
   and plays; the editor window is empty and Live does not crash. Install
   the runtime (Evergreen Standalone Installer, offline), reopen the editor:
   it shows.
7. **Minimum Windows.** If you have a Windows 10 1909 machine or VM, repeat
   step 1 there. Otherwise record the oldest build you tested.
