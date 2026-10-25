<#
.SYNOPSIS
  Authenticode-signs and timestamps the plug-in DLL in a staged package (#432).

.DESCRIPTION
  Run by the `sign` job of .github/workflows/vst3-windows.yml, only in the
  protected `release-signing` environment and only when its secrets exist.
  Not for local use: this repository holds no credentials and none may be
  created for it without the maintainer (plugin/PLAN.md, release
  prerequisites).

  Inputs (environment, never arguments, so nothing lands in a process list
  or log beyond signtool's own /p):
    PFX_BASE64     the code-signing certificate and key, PKCS#12, base64
    PFX_PASSWORD   its password
    TIMESTAMP_URL  RFC 3161 timestamp server; default DigiCert's
  The PFX is written to RUNNER_TEMP for the signtool call and deleted after.

  Signs only Contents\x86_64-win\<bundle>.vst3 (the one PE file; VST3 hosts
  load nothing else from the bundle), then verifies with the default
  Authenticode policy and fails on any error. Re-zip with
  `node scripts/vst3/package.mjs --repack <staged> --signed` afterwards.

.EXAMPLE
  ./scripts/vst3/package-sign.ps1 -Staged $env:RUNNER_TEMP/staged
#>
param([Parameter(Mandatory = $true)][string]$Staged)

$ErrorActionPreference = 'Stop'
if (-not $env:PFX_BASE64 -or -not $env:PFX_PASSWORD) { throw 'PFX_BASE64 and PFX_PASSWORD must be set.' }
$timestamp = if ($env:TIMESTAMP_URL) { $env:TIMESTAMP_URL } else { 'http://timestamp.digicert.com' }

$info = Get-Content -Raw (Join-Path $Staged 'build-info.json') | ConvertFrom-Json
# Never sign dev-only code: the sign job checks this too, before credentials.
if ($null -eq $info.releaseBlockers) { throw 'build-info.json has no releaseBlockers list; refusing to sign.' }
if (@($info.releaseBlockers).Count -gt 0) {
  throw "Refusing to sign: release blockers in build-info.json: $($info.releaseBlockers -join '; ')"
}
$dll = Join-Path $Staged "$($info.bundle)\Contents\x86_64-win\$($info.bundle)"
if (-not (Test-Path -LiteralPath $dll)) { throw "No DLL at $dll" }

# the newest x64 signtool from the installed Windows 10/11 SDKs
$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" |
  Sort-Object { [version]($_.Directory.Parent.Name) } -Descending | Select-Object -First 1
if (-not $signtool) { throw 'signtool.exe not found (Windows SDK).' }

$pfx = Join-Path $env:RUNNER_TEMP ("sign-" + [guid]::NewGuid() + '.pfx')
try {
  [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:PFX_BASE64))
  & $signtool.FullName sign /fd sha256 /f $pfx /p $env:PFX_PASSWORD /tr $timestamp /td sha256 /d $info.plugin $dll
  if ($LASTEXITCODE -ne 0) { throw "signtool sign exit $LASTEXITCODE" }
} finally {
  Remove-Item -LiteralPath $pfx -Force -ErrorAction SilentlyContinue
}
& $signtool.FullName verify /pa /tw /v $dll
if ($LASTEXITCODE -ne 0) { throw "signtool verify exit $LASTEXITCODE" }
Write-Host "Signed and timestamped $dll"
