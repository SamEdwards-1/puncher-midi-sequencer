<#
.SYNOPSIS
  Installs, upgrades, rolls back or uninstalls the Puncher VST3 plug-in.

.DESCRIPTION
  Shipped in the user package by scripts/vst3/package.mjs (#432); runs from
  the unzipped package folder with Windows PowerShell 5.1 or later.

  Default: a per-machine install to the VST3 system folder,
  C:\Program Files\Common Files\VST3, which Ableton Live 11 scans by default
  (needs an elevated PowerShell). -Scope User installs to
  %LOCALAPPDATA%\Programs\Common\VST3 (the VST3 per-user folder; no admin),
  -Destination to any folder. Live only scans those when its VST3 custom
  folder points there. Which default ships is a pending user decision
  (plugin/PLAN.md, "Open decisions").

  Invariants:
  - Touches only <destination>\<bundle>.vst3 and its rollback copy
    <bundle>.vst3.previous (not a .vst3 name, so hosts never scan it).
  - Never writes, moves or deletes user data: patches live in the host's
    projects and in files the user saved; the plug-in's own data folder
    (%LOCALAPPDATA%\Puncher: reports, editor WebView2 profile) is left alone,
    uninstall included.
  - Refuses to replace or remove a folder that is not a Puncher bundle (a
    junction or symlink never is one, so nothing outside the destination is
    reached), and refuses to run while a known DAW is open (it holds the
    DLL open).
  - The DLL checksum guards against a corrupt or partial copy, not against
    tampering: build-info.json travels in the same zip. Authenticity comes
    from the Authenticode signature (release builds) and SHA256SUMS.txt.
  - An upgrade copies the new bundle beside the old one, verifies its DLL
    against build-info.json, then swaps by renames; a failed swap restores
    the previous bundle.

.EXAMPLE
  .\Install-Puncher.ps1                      # per-machine (elevated PowerShell)
.EXAMPLE
  .\Install-Puncher.ps1 -Scope User          # per-user, no admin
.EXAMPLE
  .\Install-Puncher.ps1 -Destination D:\VST3 # custom folder
.EXAMPLE
  .\Install-Puncher.ps1 -Rollback            # swap back to the previous version
.EXAMPLE
  .\Install-Puncher.ps1 -Uninstall -Scope User
#>
[CmdletBinding(SupportsShouldProcess = $true, DefaultParameterSetName = 'Install')]
param(
  [ValidateSet('Machine', 'User')]
  [string]$Scope = 'Machine',
  [string]$Destination,
  [Parameter(ParameterSetName = 'Uninstall')][switch]$Uninstall,
  [Parameter(ParameterSetName = 'Rollback')][switch]$Rollback,
  # skip the Windows version and open-DAW checks (not the bundle checks)
  [switch]$Force
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$info = Get-Content -Raw -LiteralPath (Join-Path $here 'build-info.json') | ConvertFrom-Json
$bundleName = $info.bundle                       # e.g. PuncherDev.vst3
$dllName = $bundleName                           # Contents\x86_64-win\<bundle name>
$source = Join-Path $here $bundleName

# Microsoft Edge WebView2 Runtime client ID (Evergreen), per Microsoft's
# "Detect if a WebView2 Runtime is already installed" guidance.
$WebView2ClientId = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$DawProcesses = @('Ableton Live*', 'reaper', 'Cubase*', 'Nuendo*', 'FL64', 'Bitwig*', 'Studio One*')

function Get-TargetFolder {
  # Resolved against PowerShell's location, not [IO.Path]::GetFullPath's
  # process directory: in an elevated console that is C:\Windows\System32,
  # whatever folder the user cd'd to.
  if ($Destination) { return $PSCmdlet.GetUnresolvedProviderPathFromPSPath($Destination) }
  if ($Scope -eq 'User') { return Join-Path $env:LOCALAPPDATA 'Programs\Common\VST3' }
  # 64-bit Common Files even from a 32-bit PowerShell
  $common = $env:CommonProgramW6432
  if (-not $common) { $common = $env:CommonProgramFiles }
  return Join-Path $common 'VST3'
}

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  return (New-Object Security.Principal.WindowsPrincipal $id).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Test-ReparsePoint([string]$Path) {
  $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  return [bool]($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint))
}

# A junction or symlink is never ours, even when it points at a bundle: this
# script runs elevated, and removing or replacing one must not reach a
# folder outside the destination.
function Test-PuncherBundle([string]$Path) {
  if (Test-ReparsePoint $Path) { return $false }
  return Test-Path -LiteralPath (Join-Path $Path "Contents\x86_64-win\$dllName") -PathType Leaf
}

function Get-WebView2Version {
  $keys = @(
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$WebView2ClientId",
    "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$WebView2ClientId",
    "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$WebView2ClientId")
  foreach ($key in $keys) {
    # StrictMode throws on .pv of a missing key ($null), which would abort
    # the install on exactly the machines this check is for
    $props = Get-ItemProperty -LiteralPath $key -Name pv -ErrorAction SilentlyContinue
    if (-not $props) { continue }
    $pv = $props.pv
    if ($pv -and $pv -ne '0.0.0.0') { return $pv }
  }
  return $null
}

function Assert-Environment {
  if ($Force) { return }
  $build = [Environment]::OSVersion.Version.Build
  if (-not [Environment]::Is64BitOperatingSystem -or $build -lt $info.minimumWindows.build) {
    throw "Puncher needs $($info.minimumWindows.label); this is Windows build $build. -Force skips this check."
  }
  $open = Get-Process -Name $DawProcesses -ErrorAction SilentlyContinue
  if ($open) {
    $names = ($open | Select-Object -ExpandProperty ProcessName -Unique) -join ', '
    throw "Close $names first: a running DAW keeps the plug-in DLL open. -Force skips this check."
  }
}

function Assert-CanWrite([string]$Folder) {
  if ($Destination -or $Scope -eq 'User') { return }
  if (-not (Test-Admin)) {
    throw "Installing to $Folder needs an elevated PowerShell (Run as administrator). Or use -Scope User / -Destination <folder>."
  }
}

function Install-Bundle([string]$Folder) {
  if (-not (Test-PuncherBundle $source)) { throw "No $bundleName next to this script; unzip the whole package first." }
  $target = Join-Path $Folder $bundleName
  $incoming = "$target.installing"
  $previous = "$target.previous"
  if ((Test-Path -LiteralPath $target) -and -not (Test-PuncherBundle $target)) {
    throw "$target exists and is not a Puncher bundle; refusing to replace it."
  }
  if (-not $PSCmdlet.ShouldProcess($target, "Install $($info.plugin) $($info.version)")) { return }

  if ((Test-Path -LiteralPath $previous) -and -not (Test-PuncherBundle $previous)) {
    throw "$previous exists and is not a Puncher bundle; refusing to remove it."
  }
  New-Item -ItemType Directory -Force -Path $Folder | Out-Null
  if (Test-Path -LiteralPath $incoming) {
    # left by an interrupted run; removed only when it is a Puncher bundle
    # (a run interrupted mid-copy may leave one that is not: delete it by hand)
    if (-not (Test-PuncherBundle $incoming)) { throw "$incoming exists and is not a Puncher bundle; refusing to remove it. Delete it by hand." }
    Remove-Item -LiteralPath $incoming -Recurse -Force
  }
  Copy-Item -LiteralPath $source -Destination $incoming -Recurse
  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $incoming "Contents\x86_64-win\$dllName")).Hash
  if ($hash -ne $info.dllSha256.ToUpperInvariant()) {
    Remove-Item -LiteralPath $incoming -Recurse -Force
    throw "Copied DLL does not match build-info.json (sha256 $hash); nothing was changed."
  }

  $upgraded = Test-Path -LiteralPath $target
  if ($upgraded) {
    if (Test-Path -LiteralPath $previous) { Remove-Item -LiteralPath $previous -Recurse -Force }
    Rename-Item -LiteralPath $target -NewName (Split-Path -Leaf $previous)
  }
  try {
    Rename-Item -LiteralPath $incoming -NewName $bundleName
  } catch {
    if ($upgraded) { Rename-Item -LiteralPath $previous -NewName $bundleName }
    throw
  }
  if ($upgraded) {
    Write-Host "Upgraded $target to $($info.version). The previous version is kept for -Rollback."
  } else {
    Write-Host "Installed $($info.plugin) $($info.version) to $target."
  }
}

function Undo-Upgrade([string]$Folder) {
  $target = Join-Path $Folder $bundleName
  $previous = "$target.previous"
  $swap = "$target.swap"
  if (-not (Test-PuncherBundle $previous)) { throw "No previous version at $previous to roll back to." }
  $hasTarget = Test-Path -LiteralPath $target
  if ($hasTarget -and -not (Test-PuncherBundle $target)) { throw "$target is not a Puncher bundle; refusing to move it." }
  if (Test-Path -LiteralPath $swap) { throw "$swap exists (an interrupted rollback?); move it away by hand first." }
  if (-not $PSCmdlet.ShouldProcess($target, 'Swap with the previous version')) { return }
  if ($hasTarget) { Rename-Item -LiteralPath $target -NewName (Split-Path -Leaf $swap) }
  try {
    Rename-Item -LiteralPath $previous -NewName $bundleName
  } catch {
    if ($hasTarget) { Rename-Item -LiteralPath $swap -NewName $bundleName }
    throw
  }
  if ($hasTarget) { Rename-Item -LiteralPath $swap -NewName (Split-Path -Leaf $previous) }
  Write-Host "Rolled back $target. Run -Rollback again to return to the newer version."
}

function Uninstall-Bundle([string]$Folder) {
  $removed = $false
  foreach ($path in @((Join-Path $Folder $bundleName), (Join-Path $Folder "$bundleName.previous"))) {
    if (-not (Test-Path -LiteralPath $path)) { continue }
    if (-not (Test-PuncherBundle $path)) { Write-Warning "$path is not a Puncher bundle; left alone."; continue }
    if ($PSCmdlet.ShouldProcess($path, 'Remove')) { Remove-Item -LiteralPath $path -Recurse -Force; $removed = $true }
  }
  if ($removed) { Write-Host "Removed $bundleName from $Folder." } else { Write-Host "Nothing to remove in $Folder." }
  Write-Host "Kept: your patches and $env:LOCALAPPDATA\Puncher (delete that folder by hand to remove reports and editor data)."
}

$folder = Get-TargetFolder
Assert-Environment
Assert-CanWrite $folder

switch ($PSCmdlet.ParameterSetName) {
  'Uninstall' { Uninstall-Bundle $folder }
  'Rollback' { Undo-Upgrade $folder }
  default {
    $wv2 = Get-WebView2Version
    if ($wv2) {
      Write-Host "WebView2 Runtime $wv2 found."
    } else {
      Write-Warning ("Microsoft Edge WebView2 Runtime not found. The plug-in still loads, plays and saves, " +
        "but its editor window stays empty until the runtime is installed: " +
        "https://developer.microsoft.com/microsoft-edge/webview2/ (Evergreen Bootstrapper, or the " +
        "Standalone Installer for an offline machine).")
    }
    Install-Bundle $folder
    if (-not $Destination -and $Scope -eq 'User') {
      Write-Host "Live 11 does not scan this folder by default: Preferences > Plug-Ins > turn on 'Use VST3 Plug-In Custom Folder' and choose $folder."
    }
  }
}
if ($PSCmdlet.ParameterSetName -ne 'Uninstall') {
  Write-Host 'Rescan plug-ins in your DAW (Live: Preferences > Plug-Ins > Rescan).'
}
