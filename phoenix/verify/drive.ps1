# SPDX-License-Identifier: Apache-2.0
# Run in a fresh PowerShell 7.2+ window after a Windows development-host test.
#Requires -Version 7.2
[CmdletBinding()]
param(
    [string]$Cli,
    [string]$TargetDir = $env:CARGO_TARGET_DIR
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'The native drive check requires Windows.' }
$lab = (Resolve-Path "$PSScriptRoot/../../artifacts/phoenix").Path
if (!$Cli) {
    if (!$env:NSH_HOME) { $env:NSH_HOME = Join-Path $lab 'tool/nsh' }
    $Cli = Join-Path $env:NSH_HOME 'bin/nsh.exe'
}
if (!$env:NSH_CACHE) { $env:NSH_CACHE = Join-Path $lab 'cache' }
if (!$TargetDir) { $TargetDir = Join-Path $lab 'baseline-check/target' }
$env:CARGO_TARGET_DIR = (Resolve-Path -LiteralPath $TargetDir).Path
$env:CARGO_BUILD_JOBS = '1'
$env:CARGO_NET_OFFLINE = 'true'
$env:RAYON_NUM_THREADS = '1'
$cli = (Get-Command $Cli -CommandType Application).Source
$runner = Join-Path $env:CARGO_TARGET_DIR 'debug/nsh-app-phoenix-native-windows-host.exe'
if (!(Test-Path -LiteralPath $runner)) { throw 'A cached Phoenix NSH Windows development host is required.' }
& "$PSScriptRoot/../ext/prepare-windows.ps1"
. "$PSScriptRoot/common.ps1"
$test = New-PhoenixTestCopy 'drive'
Write-Output $test
Copy-Item -LiteralPath $runner -Destination "$test/drive.exe"
Push-Location -LiteralPath $test
try {
    node ./verify/drive.mjs $cli
    if ($LASTEXITCODE) { throw "Native drive test failed. See $test" }
} finally { Pop-Location }
