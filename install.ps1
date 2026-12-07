# pi 汉化包安装脚本
# 作用：把本机已安装的官方 pi 包复制到仓库内，生成基线快照，再打汉化补丁。
# 用法：pwsh ./install.ps1            （默认从 npm 全局目录取包）
#       pwsh ./install.ps1 -Source "D:\somewhere\pi-coding-agent"
param(
    [string]$Source = "$env:APPDATA\npm\node_modules\@earendil-works\pi-coding-agent",
    [switch]$SkipCopy
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path $Source)) {
    throw "找不到官方 pi 包：$Source`n先 npm i -g @earendil-works/pi-coding-agent，或用 -Source 指定路径。"
}

if (-not $SkipCopy) {
    Write-Host "复制官方包 -> package/ ..."
    if (Test-Path "package") { Remove-Item "package" -Recurse -Force }
    robocopy $Source "package" /E /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy 失败，退出码 $LASTEXITCODE" }
}

Write-Host "生成基线快照 orig/ ..."
node tools/snapshot.mjs
if ($LASTEXITCODE -ne 0) { throw "snapshot 失败" }

Write-Host "应用汉化补丁 ..."
node tools/apply-zh.mjs
if ($LASTEXITCODE -ne 0) { throw "apply-zh 失败（见上方报告）" }

Write-Host ""
Write-Host "完成。运行：.\pi-zh.cmd" -ForegroundColor Green
Write-Host "校验：cd pty-test; node check.mjs（需要 pty-test/node_modules 里的 @lydell/node-pty）"
