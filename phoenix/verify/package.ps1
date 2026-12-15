# SPDX-License-Identifier: Apache-2.0
#requires -Version 7.2
[CmdletBinding()]
param(
    [string]$Cli = 'nsh',
    [string]$Output = "$PSScriptRoot/../../artifacts/phoenix"
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path "$PSScriptRoot/..").Path
$stage = (New-Item -ItemType Directory -Path "$Output/windows-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())").FullName
$log = Join-Path $stage 'package.log'
$binary = (Get-Command $Cli -CommandType Application).Source
Push-Location $project
try {
    if (!((& $binary --version) -match '^nsh 0\.9\.0(?: |$)')) { throw 'NSH 0.9.0 is required' }
    & ./ext/prepare-windows.ps1
    $manifest = Get-Content -Raw -LiteralPath 'nsh.json' | ConvertFrom-Json
    if ($manifest.id -ne 'cafe.stellasora.camp.phoenix' -or $manifest.nsh -ne '=0.9.0') { throw 'Expected the Phoenix standalone project' }
    Write-Output $stage
    . "$PSScriptRoot/common.ps1"
    $build = Copy-PhoenixBuild "$stage/project"
    Push-Location -LiteralPath $build
    try {
        & $binary check
        if ($LASTEXITCODE) { throw 'NSH check failed' }
        & $binary package --target windows --out "$stage/build" --verbose *> $log
        if ($LASTEXITCODE) {
            Get-Content $log -Tail 25
            throw "NSH package failed. See $log"
        }
    } finally { Pop-Location }
    $app = Join-Path "$stage/build" $manifest.name
    $identity = Get-Content -Raw -LiteralPath "$app/nsh/app.json" | ConvertFrom-Json
    if ($identity.id -ne $manifest.id -or $identity.version -ne $manifest.version) { throw 'Unexpected NSH application identity' }
    node ./verify/notices.mjs $app $log "$build/.nsh/rust-describe"
    if ($LASTEXITCODE) { throw 'Missing source or third-party notices' }
    $inventory = Get-Content -Raw -LiteralPath "$app/LICENSES/rust-dependencies.json" | ConvertFrom-Json
    foreach ($feature in 'js','net','svg','websocket','webview','updater','editor','highlight','math','media','sound') {
        if ($feature -notin $inventory.features) { throw "Missing NSH package feature $feature" }
    }
    $exe = "$($manifest.name).exe"
    foreach ($item in $exe,'nsh/bundle.nshc','nsh/capabilities.json','NOTICE','LICENSES/phoenix.json',
        'source/phoenix/BUILD.md','source/phoenix/verify/package.ps1',
        'source/phoenix/ext/nsh-windows-0.9.0.patch','source/phoenix/ext/stage-windows.ps1','source/phoenix/ext/phoenix-native/Cargo.lock') {
        if (!(Test-Path -LiteralPath "$app/$item" -PathType Leaf)) { throw "Missing $item" }
    }
    $invalid = Get-ChildItem -LiteralPath $app -Recurse -Force | Where-Object {
        $_.Name -match '^(?:\.git|\.config|\.env(?:\..*)?|node_modules|private-assets|target|test-users\.json|storage\.json|phoenix-vault)$' -or
        $_.Extension -in '.secret','.pem','.pfx','.key','.woff','.woff2','.ttf','.otf','.log'
    }
    if ($invalid) { throw 'Private file, build cache or unbundled font in the portable directory' }
    $zip = Join-Path $stage "Phoenix-$($manifest.version)-windows-x64.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($app, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
    $clean = Join-Path $stage 'unpacked'
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $clean)
    if (!(Test-Path -LiteralPath "$clean/$($manifest.name)/$exe")) { throw 'Missing portable executable after extraction' }
    Write-Output $zip
} finally { Pop-Location }
