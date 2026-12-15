# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param([string]$Cli = 'nsh')
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/common.ps1"
if (!$env:PLAYWRIGHT_BROWSERS_PATH) { $env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $HOME 'AppData/Local/ms-playwright' }
$test = New-PhoenixTestCopy 'site-client'
Write-Output $test
$lab = Split-Path -Parent $test
node "$test/verify/site.mjs" $test $lab (Get-Command $Cli).Source
if ($LASTEXITCODE) { throw 'Live client verification failed' }
