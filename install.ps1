# pi-zh installer
# Copies the installed official pi package into package/, snapshots the originals,
# then applies the Chinese patch. Pure ASCII on purpose: Windows PowerShell 5.1
# reads .ps1 as ANSI (cp936 on zh-CN), so non-ASCII text breaks parsing there.
#
# Usage: pwsh ./install.ps1  (or: powershell -ExecutionPolicy Bypass -File ./install.ps1)
#        pwsh ./install.ps1 -Source "D:\somewhere\pi-coding-agent"
#        pwsh ./install.ps1 -SkipCopy   # patch the existing package/ in place
param(
    [string]$Source = "$env:APPDATA\npm\node_modules\@earendil-works\pi-coding-agent",
    [switch]$SkipCopy,
    [switch]$InstallLauncher,
    [string]$LauncherDir = "D:\Programs\bin"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not $SkipCopy) {
    if (-not (Test-Path $Source)) {
        throw "Official pi package not found: $Source`nRun 'npm i -g @earendil-works/pi-coding-agent' first, or pass -Source."
    }
    Write-Host "Copying official package -> package/ ..."
    if (Test-Path "package") { Remove-Item "package" -Recurse -Force }
    robocopy $Source "package" /E /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }
}

if (-not $SkipCopy) {
    Write-Host "Snapshotting originals -> orig/ ..."
    node tools/snapshot.mjs
    if ($LASTEXITCODE -ne 0) { throw "snapshot failed" }
}

Write-Host "Applying Chinese patch ..."
node tools/apply-zh.mjs
if ($LASTEXITCODE -ne 0) { throw "apply-zh failed (see report above)" }

if ($InstallLauncher) {
    if (-not (Test-Path $LauncherDir)) {
        New-Item -ItemType Directory -Path $LauncherDir -Force | Out-Null
    }
    $shim = @'
@echo off
rem pi-zh shim: runs the localized build from its checkout. Do not move that folder.
setlocal
set "PI_ZH_HOME={0}"
if not exist "%PI_ZH_HOME%\package\dist\cli.js" (
  echo pi-zh: localized build not found at %PI_ZH_HOME%
  echo Run install.ps1 in that folder first.
  exit /b 1
)
node "%PI_ZH_HOME%\package\dist\cli.js" %*
'@ -f $PSScriptRoot
    $target = Join-Path $LauncherDir "pi-zh.cmd"
    Set-Content -Path $target -Value $shim -Encoding ASCII
    Write-Host "Launcher written: $target" -ForegroundColor Green
    Write-Host "Open a new terminal if 'pi-zh' is not found yet (PATH is read at shell start)."
}

Write-Host ""
Write-Host "Done. Run: .\pi-zh.cmd" -ForegroundColor Green
Write-Host "Verify: node tools/check-help.mjs ; cd pty-test; node check.mjs (needs @lydell/node-pty there)"
