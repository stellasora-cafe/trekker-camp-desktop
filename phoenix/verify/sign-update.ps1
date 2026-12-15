# SPDX-License-Identifier: Apache-2.0
#requires -Version 7.2
[CmdletBinding()]
param(
    [string]$Cli = 'nsh',
    [string]$Keys = $env:PHOENIX_SIGNING_DIR,
    [Parameter(Mandatory)][ValidateRange(2,2147483647)][int]$Build,
    [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference = 'Stop'
if (!$Keys) { throw 'Configure the isolated Phoenix signing directory' }
$keysPath = (Resolve-Path -LiteralPath $Keys).Path
$folder = (New-Item -ItemType Directory -Path $Output).FullName
$binary = (Get-Command $Cli -CommandType Application).Source
Push-Location "$PSScriptRoot/.."
try {
    & ./ext/prepare-windows.ps1
    $config = Get-Content -LiteralPath 'nsh.json' -Raw | ConvertFrom-Json
    $trust = $config.updater
    $root = (Get-Content -Raw -LiteralPath "$keysPath/root.pub").Trim()
    $public = (Get-Content -Raw -LiteralPath "$keysPath/manifest.pub").Trim()
    if ($config.id -ne 'cafe.stellasora.camp.phoenix' -or $Build -le $config.build -or
        $root -cnotin $trust.packages.roots -or $public -cne $trust.publicKey) { throw 'Unexpected build number or Phoenix signing identity' }
    $package = Join-Path $folder "phoenix-$Build.nshpkg"
    # Local package signing only. No store or upload subcommand.
    & $binary publish --cert "$keysPath/release.cert" --key "$keysPath/release.secret" --out $package --build $Build --min-runtime 0.9.0 --strip-debug
    if ($LASTEXITCODE) { throw 'Package signing failed' }
    & $binary verify $package --root "$keysPath/root.pub"
    if ($LASTEXITCODE) { throw 'Package trust verification failed' }
    & $binary update-manifest --package $package --key "$keysPath/manifest.secret" --out $folder --base-url http://127.0.0.1:30281
    if ($LASTEXITCODE) { throw 'Manifest signing failed' }
    $manifest = Get-Content -Raw -LiteralPath "$folder/latest.json" | ConvertFrom-Json
    if ($manifest.id -ne $config.id -or $manifest.package.build -ne $Build -or
        $manifest.package.url -cne "http://127.0.0.1:30281/phoenix-$Build.nshpkg" -or
        !(Test-Path -LiteralPath "$folder/latest.json.sig")) { throw 'Unexpected local test feed' }
    Write-Output $folder
} finally { Pop-Location }
