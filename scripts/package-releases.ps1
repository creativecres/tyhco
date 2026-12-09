$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$Root = Split-Path -Parent $PSScriptRoot
$TargetRelease = Join-Path $Root "src-tauri\target\release"
$BundleDir = Join-Path $TargetRelease "bundle"
$ReleasesOut = Join-Path $Root "landing\releases"
$PublicReleasesOut = Join-Path $Root "public\releases"
$DownloadsJsonPath = Join-Path $Root "landing\downloads.json"
$ModuleInstallerNsi = Join-Path $PSScriptRoot "module-installer.nsi"

New-Item -ItemType Directory -Force -Path $ReleasesOut | Out-Null
New-Item -ItemType Directory -Force -Path $PublicReleasesOut | Out-Null

$MainExe = Join-Path $TargetRelease "creativecr-workspace.exe"
if (-not (Test-Path $MainExe)) {
    Write-Error "No se encontró el binario release en $MainExe. Ejecuta .\scripts\build-release.ps1 primero."
}
if (-not (Test-Path $ModuleInstallerNsi)) {
    Write-Error "No se encontró la plantilla NSIS en $ModuleInstallerNsi."
}

$NsisInstaller = Get-ChildItem (Join-Path $BundleDir "nsis") -Filter "*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
$MsiInstaller = Get-ChildItem (Join-Path $BundleDir "msi") -Filter "*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1

if (-not $NsisInstaller) {
    Write-Error "No se encontró el instalador NSIS .exe en $BundleDir\nsis"
}
if (-not $MsiInstaller) {
    Write-Error "No se encontró el instalador MSI en $BundleDir\msi"
}

Copy-Item $NsisInstaller.FullName (Join-Path $ReleasesOut $NsisInstaller.Name) -Force
Copy-Item $MsiInstaller.FullName (Join-Path $ReleasesOut $MsiInstaller.Name) -Force

$MakensisCandidates = @(
    (Join-Path $env:LOCALAPPDATA "tauri\NSIS\makensis.exe"),
    (Join-Path $env:LOCALAPPDATA "tauri\NSIS\Bin\makensis.exe")
)
$Makensis = $MakensisCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Makensis) {
    $MakensisCommand = Get-Command makensis -ErrorAction SilentlyContinue
    if ($MakensisCommand) {
        $Makensis = $MakensisCommand.Source
    }
}
if (-not $Makensis) {
    Write-Error "No se encontró makensis.exe. Tauri normalmente lo instala en %LOCALAPPDATA%\tauri\NSIS."
}

$Modules = @(
    @{
        Id            = "yiguirro"
        SetupName     = "Tyhco-Yiguirro-0.1.0-win-x64-setup.exe"
        ShortcutTitle = "Yigüirro — Procesador de Texto"
        RegKey        = "Yiguirro"
        IconName      = "yiguirro"
    },
    @{
        Id            = "hormiga"
        SetupName     = "Tyhco-Hormiga-0.1.0-win-x64-setup.exe"
        ShortcutTitle = "Hormiga — Hojas de Cálculo"
        RegKey        = "Hormiga"
        IconName      = "hormiga"
    },
    @{
        Id            = "tucan"
        SetupName     = "Tyhco-Tucan-0.1.0-win-x64-setup.exe"
        ShortcutTitle = "Tucán — Presentaciones Vectoriales"
        RegKey        = "Tucan"
        IconName      = "tucan"
    },
    @{
        Id            = "colibri"
        SetupName     = "Tyhco-Colibri-0.1.0-win-x64-setup.exe"
        ShortcutTitle = "Colibrí — Inteligencia de Negocios"
        RegKey        = "Colibri"
        IconName      = "colibri"
    },
    @{
        Id            = "board"
        SetupName     = "Tyhco-Tablero-0.1.0-win-x64-setup.exe"
        ShortcutTitle = "Tablero de Misión — Pizarra Espacial"
        RegKey        = "TableroMision"
        IconName      = "tablero"
    }
)

$SuiteIconPath = Join-Path $Root "src-tauri\icons\icon.ico"
if (-not (Test-Path $SuiteIconPath)) {
    Write-Error "No se encontró el icono de la suite en $SuiteIconPath."
}
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$ModuleArtifactById = @{}
foreach ($Mod in $Modules) {
    $ModuleArtifactById[$Mod.Id] = $Mod.SetupName
    $IconPath = Join-Path $Root "src-tauri\icons\modules\$($Mod.IconName)\icon.ico"
    if (-not (Test-Path $IconPath)) {
        Write-Error "No se encontró el icono del módulo en $IconPath."
    }

    $SetupPath = Join-Path $ReleasesOut $Mod.SetupName
    if (Test-Path $SetupPath) { Remove-Item $SetupPath -Force }

    $WrapperPath = Join-Path $env:TEMP "tyhco-$($Mod.Id)-installer.nsi"
    $Wrapper = @"
Unicode true
!define MODULE_ID "$($Mod.Id)"
!define MODULE_TITLE "$($Mod.ShortcutTitle)"
!define MODULE_REG "$($Mod.RegKey)"
!define OUT_FILE "$SetupPath"
!define MAIN_EXE "$MainExe"
!define ICON_FILE "$IconPath"
!define SUITE_ICON_FILE "$SuiteIconPath"
!define ROOT_DIR "$Root"
!include "$ModuleInstallerNsi"
"@
    [System.IO.File]::WriteAllText($WrapperPath, $Wrapper + "`n", $Utf8NoBom)
    try {
        & $Makensis "/INPUTCHARSET" "UTF8" $WrapperPath | Out-Null
    } finally {
        Remove-Item $WrapperPath -Force -ErrorAction SilentlyContinue
    }
    if ($LASTEXITCODE -ne 0) {
        Write-Error "makensis falló para $($Mod.Id) con código $LASTEXITCODE."
    }
    if (-not (Test-Path $SetupPath)) {
        Write-Error "makensis no generó $SetupPath."
    }
    Write-Host "Instalador modular generado: $SetupPath" -ForegroundColor Green
}

Get-ChildItem $ReleasesOut -Filter "Tyhco-*-0.1.0-win-x64.zip" -ErrorAction SilentlyContinue | Remove-Item -Force
Get-ChildItem $PublicReleasesOut -Filter "Tyhco-*-0.1.0-win-x64.zip" -ErrorAction SilentlyContinue | Remove-Item -Force

$Manifest = Get-Content $DownloadsJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($Pkg in $Manifest.packages) {
    if ($Pkg.id -eq "tyhco-suite-exe") {
        $Pkg.filename = $NsisInstaller.Name
        $Pkg.href = "./releases/$($NsisInstaller.Name)"
    } elseif ($Pkg.id -eq "tyhco-suite-msi") {
        $Pkg.filename = $MsiInstaller.Name
        $Pkg.href = "./releases/$($MsiInstaller.Name)"
    } elseif ($ModuleArtifactById.ContainsKey($Pkg.id)) {
        $Pkg.filename = $ModuleArtifactById[$Pkg.id]
        $Pkg.href = "./releases/$($Pkg.filename)"
    }

    $FilePath = Join-Path $ReleasesOut $Pkg.filename
    if (Test-Path $FilePath) {
        $Item = Get-Item $FilePath
        $Hash = (Get-FileHash $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()
        $SizeMB = [math]::Round($Item.Length / 1MB, 1)
        $Pkg.sha256 = "$Hash ($SizeMB MB)"
    }
    if ($Pkg.module -eq "workspace") {
        $Pkg | Add-Member -NotePropertyName "webLaunch" -NotePropertyValue "https://tyhco.creativecr.es/" -Force
    } else {
        $Pkg | Add-Member -NotePropertyName "webLaunch" -NotePropertyValue "https://tyhco.creativecr.es/?module=$($Pkg.module)" -Force
    }
}

$ManifestJson = $Manifest | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($DownloadsJsonPath, $ManifestJson + "`n", [System.Text.UTF8Encoding]::new($false))

# Publish absolute download URLs in public/downloads.json. The executable should
# not embed these files; they are hosted under /releases/ by Netlify.
$PublicDownloadsJsonPath = Join-Path $Root "public\downloads.json"
if (Test-Path $PublicDownloadsJsonPath) {
    foreach ($Pkg in $Manifest.packages) {
        $ArtifactPath = Join-Path $ReleasesOut $Pkg.filename
        $Pkg | Add-Member -NotePropertyName "availableOnWeb" -NotePropertyValue ([bool](Test-Path $ArtifactPath)) -Force
        if ($Pkg.href -like "./releases/*") {
            $Pkg.href = "https://tyhco.creativecr.es/releases/$($Pkg.filename)"
        }
    }
}
$PublicManifestJson = $Manifest | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($PublicDownloadsJsonPath, $PublicManifestJson + "`n", [System.Text.UTF8Encoding]::new($false))

Get-ChildItem $ReleasesOut -File | ForEach-Object {
    Copy-Item $_.FullName (Join-Path $PublicReleasesOut $_.Name) -Force
}
Write-Host "Sincronizados $($PublicReleasesOut) para el deploy web." -ForegroundColor Green

Write-Host "Resumen de paquetes generados en landing\releases:" -ForegroundColor Cyan
Get-ChildItem $ReleasesOut -File | ForEach-Object {
    $H = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    [PSCustomObject]@{
        Archivo = $_.Name
        Bytes   = $_.Length
        MB      = [math]::Round($_.Length / 1MB, 2)
        SHA256  = $H
    }
} | Format-Table -AutoSize
