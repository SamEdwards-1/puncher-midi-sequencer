<#
.SYNOPSIS
  Copies a built "Puncher (dev)" bundle to a folder a DAW scans (#422).

.DESCRIPTION
  For the USER to run (agents never install; see plugin/PLAN.md "Installing
  into Live"). Copies plugin\build\default\out\PuncherDev.vst3 to:

    -Target User    (default) %LOCALAPPDATA%\Programs\Common\VST3, the VST 3
                    per-user folder. No admin. Live 11.1+ scans it once it is
                    added as the VST3 custom folder; REAPER once it is added
                    to its VST path list.
    -Target System  C:\Program Files\Common Files\VST3, the folder Live scans
                    by default. Needs an elevated (Run as administrator)
                    PowerShell.
    -Target <path>  any other folder.

  Refuses to run while Ableton Live, REAPER or FL Studio is open: a host
  locks the loaded DLL, so a copy over it fails or leaves a half-written bundle.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\vst3\install-dev.ps1 -Target System
#>
param(
  [string]$Target = "User"
)
$ErrorActionPreference = "Stop"

$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$name = "PuncherDev"
$bundle = Join-Path $repo "plugin\build\default\out\$name.vst3"
if (-not (Test-Path (Join-Path $bundle "Contents\x86_64-win\$name.vst3"))) {
  throw "No built bundle at $bundle. Run: node scripts\vst3\build.mjs"
}

switch ($Target) {
  "User" { $dest = Join-Path $env:LOCALAPPDATA "Programs\Common\VST3" }
  "System" { $dest = Join-Path $env:CommonProgramFiles "VST3" }
  default { $dest = $Target }
}

$running = Get-Process -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessName -like "Ableton Live*" -or $_.ProcessName -eq "reaper" -or $_.ProcessName -like "FL64*" }
if ($running) {
  throw "Close $($running[0].ProcessName) first: it locks the loaded plug-in DLL."
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
$installed = Join-Path $dest "$name.vst3"
if (Test-Path $installed) { Remove-Item -Recurse -Force $installed }
Copy-Item -Recurse -Path $bundle -Destination $installed

$commit = "unknown"
try { $commit = (git -C $repo rev-parse --short=12 HEAD) } catch {}
Write-Output "Installed dev build (repo HEAD $commit) to $installed"

# FL Studio's Patcher draws a plug-in as "<name in its plug-in database>.png"
# from the user's Artwork\Thumbnails folder, and as a puzzle piece when there
# is none (its own set, System\Config\Thumbnails, covers Image-Line's plug-ins
# only). Only where FL Studio is installed; FL reads the folder at start-up.
$flData = $null
try { $flData = (Get-ItemProperty "HKCU:\Software\Image-Line\Shared\Paths" -ErrorAction Stop)."Shared data" } catch {}
$thumbnail = Join-Path $repo "plugin\resources\fl-studio\Puncher (dev).png"
if ($flData -and (Test-Path $thumbnail)) {
  $thumbnails = Join-Path $flData "FL Studio\Artwork\Thumbnails"
  if (Test-Path (Join-Path $flData "FL Studio")) {
    New-Item -ItemType Directory -Force -Path $thumbnails | Out-Null
    Copy-Item -Force -Path $thumbnail -Destination $thumbnails
    Write-Output "Copied the FL Studio Patcher thumbnail to $thumbnails"
  }
}
Write-Output "Now rescan plug-ins in the DAW (see plugin\qualification\)."
