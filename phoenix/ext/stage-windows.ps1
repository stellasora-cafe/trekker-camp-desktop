# SPDX-License-Identifier: Apache-2.0
# Apply the Windows input fix to a private NSH build, never the Cargo cache.
#requires -Version 7.2
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Project)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath $Project).Path
$crate = 'nsh-platform-windows-0.9.0'
$homeDir = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { "$HOME/.cargo" }
$registry = "$homeDir/registry/src/index.crates.io-1949cf8c6b5b557f/$crate"
if (!(Test-Path -LiteralPath "$registry/Cargo.toml")) {
    & cargo info nsh-platform-windows@0.9.0 --registry crates-io | Out-Null
    if ($LASTEXITCODE) { throw 'Unable to fetch the Windows platform crate for NSH 0.9.0' }
}
$directory = (New-Item -ItemType Directory -Path "$projectRoot/.nsh/win").FullName
Copy-Item -LiteralPath $registry -Destination $directory -Recurse
$ceiling = $env:GIT_CEILING_DIRECTORIES
Push-Location -LiteralPath $directory
try {
    $env:GIT_CEILING_DIRECTORIES = Split-Path -Parent $directory
    & git apply --no-index -p0 "$PSScriptRoot/nsh-windows-0.9.0.patch"
    if ($LASTEXITCODE -or !(Select-String -Quiet -SimpleMatch 'TextServices::activate()' "$crate/src/text_input.rs") -or
        !(Select-String -Quiet -SimpleMatch 'self.color_emoji(e, bounds' "$crate/src/text_input.rs")) {
        throw 'Unable to stage the Phoenix Windows input patch'
    }
} finally {
    $env:GIT_CEILING_DIRECTORIES = $ceiling
    Pop-Location
}
New-Item -ItemType Directory -Path "$projectRoot/.cargo" | Out-Null
'[patch.crates-io]', ('nsh-platform-windows = { path = ".nsh/win/' + $crate + '" }') |
    Set-Content -LiteralPath "$projectRoot/.cargo/config.toml" -Encoding utf8NoBOM
