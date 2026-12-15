# SPDX-License-Identifier: Apache-2.0
function Copy-PhoenixBuild([string]$Destination) {
    $root = (Resolve-Path "$PSScriptRoot/..").Path
    $test = (New-Item -ItemType Directory -Path $Destination).FullName
    Copy-Item -LiteralPath "$root/src","$root/assets","$root/verify","$root/tests","$root/App.tsx","$root/nsh.lock","$root/nsh.json","$root/tsconfig.json" -Destination $test -Recurse
    New-Item -ItemType Directory -Path "$test/ext/phoenix-native" | Out-Null
    Copy-Item -LiteralPath "$root/ext/phoenix-native/Cargo.toml","$root/ext/phoenix-native/Cargo.lock","$root/ext/phoenix-native/src" -Destination "$test/ext/phoenix-native" -Recurse
    if ($IsWindows) { & "$root/ext/stage-windows.ps1" -Project $test }
    return $test
}

function New-PhoenixTestCopy([string]$Label) {
    $test = Copy-PhoenixBuild "$PSScriptRoot/../../artifacts/phoenix/$Label-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
    $env:APPDATA=(New-Item -ItemType Directory -Path "$test/roaming").FullName
    $env:LOCALAPPDATA=(New-Item -ItemType Directory -Path "$test/local").FullName
    return $test
}
