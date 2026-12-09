$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Los .br solo se sirven via HTTP Content-Encoding (Netlify); en el bundle
# de escritorio el asset protocol no los decodifica y ocuparian ~32 MB.
Get-ChildItem -Path (Join-Path $Root "dist\apps") -Recurse -Filter "*.wasm.br" |
    Remove-Item -Force

$ReleasesDir = Join-Path $Root "dist\releases"
if (Test-Path $ReleasesDir) {
    Remove-Item $ReleasesDir -Recurse -Force
}
