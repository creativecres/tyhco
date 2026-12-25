$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

node scripts/prepare-tauri-dist.mjs
exit $LASTEXITCODE
