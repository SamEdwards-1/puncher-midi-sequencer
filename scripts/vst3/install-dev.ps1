<#
.SYNOPSIS
  Copies a built "Puncher (dev)" bundle to a folder a DAW scans (#422).

.DESCRIPTION
  For the USER to run (agents never install; see plugin/PLAN.md "Installing
  into Live"). Copies plugin\build\<variant>\out\PuncherDev.vst3 to:

    -Target User    (default) %LOCALAPPDATA%\Programs\Common\VST3, the VST 3
                    per-user folder. No admin. Live 11.1+ scans it once it is
                    added as the VST3 custom folder; REAPER once it is added
                    to its VST path list.
    -Target System  C:\Program Files\Common Files\VST3, the folder Live scans
                    by default. Needs an elevated (Run as administrator)
                    PowerShell.
    -Target <path>  any other folder.

  Refuses to run while Ableton Live or REAPER is open: Live locks the loaded
  DLL, so a copy over it fails or leaves a half-written bundle.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Target System
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Variant experiment-silent-stereo-out
#>
param(
  [string]$Target = "User",
  [ValidateSet("default", "experiment-silent-stereo-out")]
  [string]$Variant = "default"
)
$ErrorActionPreference = "Stop"

$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
# bundle names match scripts/vst3/lib.mjs VARIANTS; the experiment is a
# separate plug-in, so installing it never replaces the default one
$name = if ($Variant -eq "default") { "PuncherDev" } else { "PuncherDevSilentOut" }
$bundle = Join-Path $repo "plugin\build\$Variant\out\$name.vst3"
if (-not (Test-Path (Join-Path $bundle "Contents\x86_64-win\$name.vst3"))) {
  throw "No built bundle at $bundle. Run: node scripts\vst3\build.mjs"
}

switch ($Target) {
  "User" { $dest = Join-Path $env:LOCALAPPDATA "Programs\Common\VST3" }
  "System" { $dest = Join-Path $env:CommonProgramFiles "VST3" }
  default { $dest = $Target }
}

$running = Get-Process -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessName -like "Ableton Live*" -or $_.ProcessName -eq "reaper" }
if ($running) {
  throw "Close $($running[0].ProcessName) first: it locks the loaded plug-in DLL."
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
$installed = Join-Path $dest "$name.vst3"
if (Test-Path $installed) { Remove-Item -Recurse -Force $installed }
Copy-Item -Recurse -Path $bundle -Destination $installed

$commit = "unknown"
try { $commit = (git -C $repo rev-parse --short=12 HEAD) } catch {}
Write-Output "Installed $Variant build (repo HEAD $commit) to $installed"
if ($Variant -ne "default") {
  Write-Output "EXPERIMENT build: a separate plug-in with a silent stereo output bus. Remove it after the L1 comparison."
}
Write-Output "Now rescan plug-ins in the DAW (see plugin\qualification\)."
