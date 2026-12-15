# SPDX-License-Identifier: Apache-2.0
#requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Archive,
    [ValidateSet('all','pinyin','mozc','baseline')][string]$Scenario = 'all',
    [ValidateSet('animated','static')][string]$Timeline = 'animated',
    [ValidateSet('default','async')][string]$Mode = 'default'
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$package = (Resolve-Path -LiteralPath $Archive).Path
if (!(Test-Path -LiteralPath $package -PathType Leaf) -or !$package.EndsWith('.tar.gz')) {
    throw 'Pass the Linux desktop distribution archive.'
}
$project = (Resolve-Path -LiteralPath "$PSScriptRoot/..").Path
$lab = "$project/../artifacts/phoenix/platform-check/ime-linux"
$dependencies = (New-Item -ItemType Directory -Force -Path "$lab/debs").FullName
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$result = (New-Item -ItemType Directory -Path "$lab/run-$stamp-$Timeline-$Mode").FullName
Write-Output $result
$image = 'camp-phoenix-native:0.9.0'
$limits = @('--rm','--cpus=1','--memory=850m','--memory-swap=850m','--label','purpose=phoenix-ime')
# Only this dependency step has a network. No app, profile or fixture is mounted.
$packages = @('ibus','ibus-libpinyin','ibus-gtk4','ibus-mozc','python3-gi','gir1.2-ibus-1.0')
docker run @limits --mount "type=bind,src=$dependencies,dst=/debs" $image `
    apt-get -y --no-install-recommends --download-only -o Dir::Cache::archives=/debs -o Acquire::Retries=2 `
    install @packages *> "$result/packages.log"
if ($LASTEXITCODE) { throw "IBus dependency download failed. See $result/packages.log" }

$cases = if ($Scenario -eq 'all') { 'baseline','pinyin','mozc' } else { $Scenario }
$failed = @()
foreach ($case in $cases) {
    $out = (New-Item -ItemType Directory -Path "$result/$case").FullName
    docker run @limits --network none --env "SCENARIO=$case" --env "TIMELINE=$Timeline" --env "MODE=$Mode" `
        --mount "type=bind,src=$dependencies,dst=/debs,readonly" `
        --mount "type=bind,src=$package,dst=/release/phoenix.tar.gz,readonly" `
        --mount "type=bind,src=$PSScriptRoot/ime-linux,dst=/scripts,readonly" `
        --mount "type=bind,src=$PSScriptRoot/layout-posts.mjs,dst=/fixtures/layout-posts.mjs,readonly" `
        --mount "type=bind,src=$project/src/ui/branding,dst=/branding,readonly" `
        --mount "type=bind,src=$out,dst=/results" `
        $image timeout 110 bash /scripts/session.sh @packages *> "$out/session.log"
    $exit = $LASTEXITCODE
    $passed = $false
    if (Test-Path -LiteralPath "$out/report.json") {
        $report = Get-Content -LiteralPath "$out/report.json" -Raw | ConvertFrom-Json
        $passed = $report.passed -eq $true -and $report.scenario -eq $case
    }
    if ($exit -or !$passed) {
        $failed += $case
        Get-Content -LiteralPath "$out/session.log" -Tail 12
    } else {
        Write-Output "PASS $case ($Timeline, $Mode)"
    }
}
if ($failed.Count) { throw "Linux composition failed for $($failed -join ', '). See $result" }
