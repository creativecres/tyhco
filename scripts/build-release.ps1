$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$VcvarsCandidates = @(
    "C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat",
    "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat",
    "C:\Program Files\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat",
    "C:\Program Files (x86)\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
)

$Vcvars = $VcvarsCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Vcvars) {
    Write-Error "No se encontró vcvars64.bat de Visual Studio. Instala MSVC Build Tools."
}

Write-Host "Inicializando MSVC desde: $Vcvars" -ForegroundColor Cyan
$EnvDump = cmd /c "`"$Vcvars`" >nul && set"
foreach ($Line in $EnvDump) {
    $Parts = $Line -split "=", 2
    if ($Parts.Length -eq 2) {
        [System.Environment]::SetEnvironmentVariable($Parts[0], $Parts[1], "Process")
    }
}

Set-Location $Root
Write-Host "Generando paquete de producción Tauri v2 (npx tauri build)..." -ForegroundColor Green
npx tauri build
exit $LASTEXITCODE
