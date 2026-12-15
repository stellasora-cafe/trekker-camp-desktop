# SPDX-License-Identifier: Apache-2.0
#requires -Version 7.2
[CmdletBinding()]
param(
    [string]$Sdk = "$PSScriptRoot/../../artifacts/phoenix/linux-check",
    [string]$Fonts = $env:PHOENIX_TEST_FONTS,
    [string]$Emoji = $env:PHOENIX_TEST_EMOJI,
    [ValidateSet('native','release','endurance')][string]$Suite = 'native'
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath "$PSScriptRoot/..").Path
$sdkPath = (Resolve-Path -LiteralPath $Sdk).Path
$destination = (New-Item -ItemType Directory -Path "$project/../artifacts/phoenix/linux-client-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())").FullName
$options = @()
$command = @('/src/verify/linux.sh','verify/native.test.ts')
if ($Suite -ne 'native') {
    $options += @('--network','none','-e','CARGO_NET_OFFLINE=true')
    $command = @("/src/verify/linux-$Suite.sh")
}
if ($Suite -eq 'endurance') {
    if (!$Fonts) { throw 'Provide the four WOFF2 fonts for the endurance workload.' }
    $inputPath = (Resolve-Path -LiteralPath "$project/../artifacts/phoenix/bench/input").Path
    $options += @('--mount',"type=bind,src=$inputPath,dst=/lab/bench/input,readonly")
}
if ($Suite -ne 'release' -and $Fonts) {
    $fontPath = (Resolve-Path -LiteralPath $Fonts).Path
    $options += @('--mount',"type=bind,src=$fontPath,dst=/fonts,readonly",'-e','PHOENIX_TEST_FONTS=/fonts')
}
if (!$Emoji) { $Emoji = "$project/../artifacts/phoenix/site/packages/backend/node_modules/@misskey-dev/emoji-assets/built/twemoji" }
if ($Suite -ne 'release' -and (Test-Path -LiteralPath "$Emoji/1f319.svg")) {
    $emojiPath = (Resolve-Path -LiteralPath $Emoji).Path
    $options += @('--mount',"type=bind,src=$emojiPath,dst=/emoji,readonly",'-e','PHOENIX_TEST_EMOJI=/emoji')
}
Write-Output $destination
docker run --rm --cpus=2 --memory=4g --label purpose=phoenix --name "camp-phoenix-tsx-gtk-$Suite" @options `
    --mount "type=bind,src=$project,dst=/src,readonly" --mount "type=bind,src=$sdkPath,dst=/sdk,readonly" `
    --mount "type=bind,src=$destination,dst=/results" --mount 'type=volume,src=camp-phoenix-eval-cache,dst=/cache' `
    camp-phoenix-native:0.9.0 bash @command
if ($LASTEXITCODE) { throw "Linux GTK $Suite test failed" }
if ($Suite -eq 'release') {
    foreach ($name in 'initial','resized','restored') {
        if (!(Test-Path -LiteralPath "$destination/$name.png")) { throw "Missing GTK window at $name" }
    }
    return
}
if ($Suite -eq 'endurance') {
    $summary = Get-Content -Raw -LiteralPath "$destination/analysis.json" | ConvertFrom-Json
    if (!$summary.full -or $summary.status -ne 'passed') { throw 'Incomplete GTK endurance run' }
    return
}
$argsForFonts = if ($Fonts) { '--fonts' }
node "$project/verify/native-results.mjs" $destination linux $argsForFonts
if ($LASTEXITCODE) { throw 'GTK recovery, hot update or screenshot check failed' }
