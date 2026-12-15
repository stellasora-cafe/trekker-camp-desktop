# SPDX-License-Identifier: Apache-2.0
#Requires -Version 7.0
[CmdletBinding()]
param([switch]$Test)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath "$PSScriptRoot/..").Path
$stage = Join-Path $root 'artifacts/gpui-native'
$project = Join-Path $stage 'app'
$patched = Join-Path $stage 'gpui-fast-windows'
$binaryDir = Join-Path $root 'artifacts/bin'
New-Item -ItemType Directory -Force -Path $project, $patched, $binaryDir | Out-Null

$originalToolchain = $env:RUSTUP_TOOLCHAIN
$originalTarget = $env:CARGO_TARGET_DIR
$originalFxc = $env:GPUI_FXC_PATH
try {
    $env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-msvc'
    $env:CARGO_TARGET_DIR = Join-Path $root 'artifacts/target'
    if (!$env:GPUI_FXC_PATH) {
        $env:GPUI_FXC_PATH = (Get-Command fxc.exe).Source
    }
    $manifest = Join-Path $PSScriptRoot 'Cargo.toml'
    $metadata = cargo metadata --manifest-path $manifest --format-version 1 --locked --filter-platform x86_64-pc-windows-msvc | ConvertFrom-Json -AsHashtable
    if ($LASTEXITCODE) { throw 'Failed to resolve the pinned crates.' }
    $engine = $metadata.packages | Where-Object name -eq 'gpui-fast-windows'
    if ($engine.version -ne '0.1.23') { throw 'Check the frame scheduler patch against the resolved Windows crate.' }
    $source = Split-Path -Parent $engine.manifest_path

    # Patch a fresh copy of the resolved sources. Cargo's global registry stays untouched.
    foreach ($item in Get-ChildItem -LiteralPath $source) {
        Copy-Item -LiteralPath $item.FullName -Destination $patched -Recurse -Force
    }
    git -C $root apply --no-index --directory=artifacts/gpui-native/gpui-fast-windows "$PSScriptRoot/windows-frame-request.patch"
    if ($LASTEXITCODE) { throw 'Failed to apply the Windows frame scheduling fix.' }
    $patchedFile = Join-Path $patched 'src/platform.rs'
    if (!(Select-String -LiteralPath $patchedFile -SimpleMatch 'let requested = crate::fast::frame_schedule::take_request(' -Quiet)) {
        throw 'The patched driver was not selected.'
    }

    $appManifest = Join-Path $project 'Cargo.toml'
    $config = Get-Content -LiteralPath $manifest -Raw
    $config += @'

[[bin]]
name = "phoenix-gpui"
path = "../../../prototype/src/main.rs"

[[example]]
name = "experience"
path = "../../../prototype/examples/experience.rs"

[patch.crates-io]
gpui-fast-windows = { path = "../gpui-fast-windows" }
'@
    Set-Content -LiteralPath $appManifest -Value $config -Encoding utf8NoBOM
    Copy-Item -LiteralPath "$PSScriptRoot/Cargo.lock" -Destination $project -Force
    cargo build --offline --release --bins --examples --manifest-path $appManifest
    if ($LASTEXITCODE) { throw 'Windows release build failed.' }
    if ($Test) {
        cargo test --offline --locked --release --manifest-path $appManifest
        if ($LASTEXITCODE) { throw 'Release tests failed.' }
    }
    Copy-Item -LiteralPath "$env:CARGO_TARGET_DIR/release/phoenix-gpui.exe" -Destination $binaryDir -Force
    Copy-Item -LiteralPath "$env:CARGO_TARGET_DIR/release/examples/experience.exe" -Destination $binaryDir -Force
    Write-Output (Join-Path $binaryDir 'phoenix-gpui.exe')
    Write-Output (Join-Path $binaryDir 'experience.exe')
} finally {
    $env:RUSTUP_TOOLCHAIN = $originalToolchain
    $env:CARGO_TARGET_DIR = $originalTarget
    $env:GPUI_FXC_PATH = $originalFxc
}
