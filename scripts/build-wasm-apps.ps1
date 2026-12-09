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

$env:CARGO_NET_GIT_FETCH_WITH_CLI = "true"
foreach ($Var in @(
    "CARGO_INCREMENTAL",
    "WORDCRAFT_REQUIRE_WINRES",
    "CRAFT_FONTS_REQUIRED",
    "CRAFT_I18N_REQUIRED",
    "CRAFT_PROOF_EMBED"
)) {
    [System.Environment]::SetEnvironmentVariable($Var, $null, "Process")
}

$I18nRev = "e56d26244bbac099bfd42e23fb12f78a4be418a7"
$I18nDir = Join-Path $Root "vendor\craft-i18n"
if (-not (Test-Path (Join-Path $I18nDir "locales"))) {
    Write-Host "Clonando catálogos de idioma craft-i18n ($I18nRev)..." -ForegroundColor Cyan
    git clone --no-checkout https://github.com/storytold/craft-i18n.git $I18nDir
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Push-Location $I18nDir
    try {
        git fetch --depth 1 origin $I18nRev
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        git checkout $I18nRev
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    finally {
        Pop-Location
    }
}
$env:CRAFT_I18N_DIR = $I18nDir
Write-Host "CRAFT_I18N_DIR activo: $I18nDir" -ForegroundColor Green

$Targets = @(
    @{
        Name = "Yigüirro (CreativeCR)"
        Dir  = Join-Path $Root "vendor\wordcraft"
        Bin  = "wordcraft-web"
        Out  = Join-Path $Root "public\apps\yiguirro"
    },
    @{
        Name = "Hormiga (CreativeCR)"
        Dir  = Join-Path $Root "vendor\gridcraft"
        Bin  = "gridcraft-web"
        Out  = Join-Path $Root "public\apps\hormiga"
    },
    @{
        Name = "Tucán (CreativeCR)"
        Dir  = Join-Path $Root "vendor\deckcraft"
        Bin  = "deckcraft-web"
        Out  = Join-Path $Root "public\apps\tucan"
    }
)

foreach ($T in $Targets) {
    Write-Host "=== Compilando $($T.Name) [$($T.Bin)] para wasm32-unknown-unknown ===" -ForegroundColor Cyan
    Push-Location $T.Dir
    try {
        cargo build --target wasm32-unknown-unknown --profile wasm-release -p $T.Bin --bin $T.Bin
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

        $WasmPath = Join-Path $T.Dir "target\wasm32-unknown-unknown\wasm-release\$($T.Bin).wasm"
        if (-not (Test-Path $WasmPath)) {
            Write-Error "No se encontró el binario WASM esperado en $WasmPath"
        }

        Write-Host "Generando bindings JS (wasm-bindgen) en $($T.Out)..." -ForegroundColor Green
        New-Item -ItemType Directory -Force -Path $T.Out | Out-Null
        wasm-bindgen --target web --weak-refs --no-typescript --remove-name-section --remove-producers-section --out-dir $T.Out --out-name app $WasmPath
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    finally {
        Pop-Location
    }
}

Write-Host "Todos los módulos WASM completos (WordCraft, GridCraft, DeckCraft) compilados correctamente." -ForegroundColor Green
