$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$ReleaseExe = Join-Path $Root "src-tauri\target\release\creativecr-workspace.exe"
$DebugExe = Join-Path $Root "src-tauri\target\debug\creativecr-workspace.exe"

if (Test-Path $ReleaseExe) {
    & $ReleaseExe --mcp
} elseif (Test-Path $DebugExe) {
    & $DebugExe --mcp
} else {
    Write-Error "No se encontró creativecr-workspace.exe. Ejecuta primero cargo build --bin creativecr-workspace."
    exit 1
}
