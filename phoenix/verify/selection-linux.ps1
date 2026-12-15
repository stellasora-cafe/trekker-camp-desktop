# SPDX-License-Identifier: Apache-2.0
#requires -Version 7.2
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Archive)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$package = (Resolve-Path -LiteralPath $Archive).Path
if (!(Test-Path -LiteralPath $package -PathType Leaf) -or !$package.EndsWith('.tar.gz')) {
    throw 'Provide the GTK desktop distribution tar.gz archive.'
}
$project = (Resolve-Path -LiteralPath "$PSScriptRoot/..").Path
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$folder = (New-Item -ItemType Directory -Path "$project/../artifacts/phoenix/selection-linux/run-$stamp").FullName
Write-Output $folder
$mounts = @(
    '--mount', "type=bind,src=$package,dst=/release/phoenix.tar.gz,readonly"
    '--mount', "type=bind,src=$PSScriptRoot/selection-linux,dst=/scripts,readonly"
    '--mount', "type=bind,src=$PSScriptRoot/ime-linux/fixture.mjs,dst=/fixtures/server.mjs,readonly"
    '--mount', "type=bind,src=$PSScriptRoot/layout-posts.mjs,dst=/fixtures/base.mjs,readonly"
    '--mount', "type=bind,src=$PSScriptRoot/selection-linux/posts.mjs,dst=/fixtures/layout-posts.mjs,readonly"
    '--mount', "type=bind,src=$project/src/ui/branding,dst=/branding,readonly"
    '--mount', "type=bind,src=$folder,dst=/results"
)
$limits = @('--rm', '--pull=never', '--network=none', '--cpus=1', '--memory=896m', '--memory-swap=896m',
    '--name', "phoenix-selection-$stamp", '--label', 'purpose=phoenix-selection')
docker run @limits @mounts camp-phoenix-native:0.9.0 timeout 90 bash /scripts/session.sh *> "$folder/session.log"
$status = $LASTEXITCODE
if ($status -or !(Test-Path -LiteralPath "$folder/report.json")) {
    Get-Content "$folder/session.log" -Tail 12
    throw "Selection run failed with $status. See $folder"
}
$report = Get-Content "$folder/report.json" -Raw | ConvertFrom-Json
if (!$report.passed -or $report.cases.Count -ne 3) { throw "Incomplete selection evidence in $folder" }
node "$PSScriptRoot/selection-linux/check.mjs" "$folder"
if ($LASTEXITCODE) { throw "GTK accessible names or X11 clipboard failed. See $folder" }
$report.cases | ForEach-Object { Write-Output "PASS $($_.name) $($_.text)" }
Write-Output "GTK AT-SPI nodes $($report.atspi.nodes) with $($report.atspi.roles | ConvertTo-Json -Compress)"
