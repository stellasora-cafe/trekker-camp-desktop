# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param([string]$Image='camp-phoenix-eval:rust-1.100',
    [ValidateSet('nsh-rust','gpui')][string[]]$Apps=@('nsh-rust','gpui'))
$ErrorActionPreference='Stop'
$work=(Resolve-Path "$PSScriptRoot/../../artifacts/phoenix/bench").Path
$from='type=bind,src='
docker run --rm --cpus=3 --memory=2g --network none --name camp-phoenix-eval-visual --label purpose=phoenix-eval `
  --mount "$from$work/input,dst=/input,readonly" --mount "$from$work/linux-run,dst=/results" `
  --mount "$from$PSScriptRoot,dst=/scripts,readonly" $Image bash /scripts/visual.sh @Apps
if ($LASTEXITCODE) { throw "Linux visual scenario failed for $Apps" }
