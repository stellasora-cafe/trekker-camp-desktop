# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Gpui, [string]$Image='camp-phoenix-eval:rust-1.100')
$ErrorActionPreference='Stop'
$bench=(Resolve-Path "$PSScriptRoot/..").Path
$apps=(New-Item -ItemType Directory -Force -Path "$bench/../artifacts/phoenix/bench/linux-src").FullName
$results=(New-Item -ItemType Directory -Force -Path "$bench/../artifacts/phoenix/bench/linux-run").FullName
foreach($item in @(@('nsh-rust',"$bench/nsh-rust"),@('gpui',$Gpui))) {
    $dest=(New-Item -ItemType Directory -Force -Path "$apps/$($item[0])").FullName
    $dir=(Resolve-Path -LiteralPath $item[1]).Path
    Copy-Item -LiteralPath "$dir/src","$dir/Cargo.toml","$dir/Cargo.lock" -Destination $dest -Recurse -Force
}
$from='type=bind,src='
docker run --rm --cpus=3 --memory=7g --name camp-phoenix-eval-build --label purpose=phoenix-eval `
  --mount "$from$apps,dst=/source,readonly" --mount "$from$results,dst=/results" `
  --mount "$from$PSScriptRoot,dst=/scripts,readonly" --mount "type=volume,src=camp-phoenix-eval-cache,dst=/cache" `
  $Image bash /scripts/build.sh
if ($LASTEXITCODE) { throw 'Linux Rust builds failed' }
