# SPDX-License-Identifier: Apache-2.0
# Run in a dedicated PowerShell 7 process. No global input or foreground switches.
[CmdletBinding()]
param(
    [string]$Cli,
    [string]$TargetDir = $env:CARGO_TARGET_DIR,
    [string]$Cache = $env:NSH_CACHE,
    [string]$Fonts = $env:PHOENIX_TEST_FONTS
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'This test requires a Windows x64 desktop.' }
if ($Fonts) {
    $env:PHOENIX_TEST_FONTS = (Resolve-Path -LiteralPath $Fonts).Path
    foreach ($weight in 'Regular','Medium','Semibold','Bold') {
        if (!(Test-Path -LiteralPath "$env:PHOENIX_TEST_FONTS/MiSans-$weight.woff2" -PathType Leaf)) {
            throw "Missing MiSans-$weight.woff2"
        }
    }
}
$source = (Resolve-Path -LiteralPath "$PSScriptRoot/..").Path
. "$PSScriptRoot/common.ps1"
$work = (New-Item -Force -ItemType Directory -Path "$source/../artifacts/phoenix").FullName
$lab = Join-Path $work 'platform-check'
if (!$Cli) {
    if ($env:NSH_HOME) { $Cli = Join-Path $env:NSH_HOME 'bin/nsh.exe' }
    elseif (Test-Path -LiteralPath "$work/tool/nsh/bin/nsh.exe") {
        $env:NSH_HOME = Join-Path $work 'tool/nsh'
        $Cli = Join-Path $env:NSH_HOME 'bin/nsh.exe'
    } else { $Cli = 'nsh' }
}
$Cli = (Get-Command $Cli -CommandType Application).Source
if ($TargetDir) { $env:CARGO_TARGET_DIR = (New-Item -Force -ItemType Directory -Path $TargetDir).FullName }
if ($Cache) { $env:NSH_CACHE = (New-Item -Force -ItemType Directory -Path $Cache).FullName }
$env:CARGO_BUILD_JOBS = '1'
$run = (New-Item -ItemType Directory -Path "$lab/ime/run-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())").FullName
$env:APPDATA = (New-Item -ItemType Directory -Path "$run/roaming").FullName
$env:LOCALAPPDATA = (New-Item -ItemType Directory -Path "$run/local").FullName
$env:TEMP = (New-Item -ItemType Directory -Path "$run/tmp").FullName
$env:TMP = $env:TEMP
Write-Output $run
& "$source/ext/prepare-windows.ps1" -ToolsDirectory $lab
$project = Copy-PhoenixBuild "$run/app"
Copy-Item -LiteralPath "$source/App.test.tsx" -Destination $project
$config = Get-Content -LiteralPath "$source/nsh.json" -Raw | ConvertFrom-Json
$config.id = 'cafe.stellasora.camp.phoenix.imecheck'
$config.name = 'PhoenixImeCheck'
$config.capabilities.network.http = @($config.capabilities.network.http | Where-Object host -in 'localhost','127.0.0.1')
$config | ConvertTo-Json -Depth 16 | Set-Content -LiteralPath "$project/nsh.json" -Encoding utf8NoBOM

$native = Join-Path $project 'ext/phoenix-native'
Copy-Item -LiteralPath "$PSScriptRoot/ime.rs" -Destination "$native/src/ime.rs"
$lib = [IO.File]::ReadAllText("$native/src/lib.rs")
$needle = 'registry.module::<PhoenixVault>();'
if (!$lib.Contains($needle)) { throw 'Update the isolated module registration for this revision.' }
$lib = $lib.Replace($needle, $needle + ' registry.module::<ime::PhoenixIme>();') + [Environment]::NewLine + 'mod ime;'
[IO.File]::WriteAllText("$native/src/lib.rs", $lib)
@'
fn main() {
    println!("cargo:rustc-link-search=native={}", env!("CARGO_MANIFEST_DIR"));
    println!("cargo:rerun-if-changed=imecheck.lib");
}
'@ | Set-Content -LiteralPath "$native/build.rs" -Encoding utf8NoBOM
Push-Location -LiteralPath $native
try {
    & cl.exe /nologo /std:c++17 /utf-8 /MD /c /W4 /EHsc "$PSScriptRoot/ime.cpp" /Fo:ime-check.obj
    if ($LASTEXITCODE) { throw 'IME test helper build failed.' }
    & lib.exe /nologo /OUT:imecheck.lib ime-check.obj
    if ($LASTEXITCODE) { throw 'IME test helper archive failed.' }
} finally {
    Pop-Location
}

Copy-Item -LiteralPath "$PSScriptRoot/ime.ts" -Destination "$project/verify/ime.test.ts"
@'
// SPDX-License-Identifier: Apache-2.0
import "../App";
import { keymap } from "nsh";
import { PhoenixIme } from "phoenix-native";
for (const [key, name] of [
  ["f6", "open"], ["f7", "pinyin"], ["f8", "convert"], ["f9", "select"], ["f10", "cjk"],
  ["alt+1", "first"], ["alt+2", "second"], ["alt+n", "n"], ["alt+i", "i"], ["alt+s", "space"],
  ["alt+d", "status"], ["alt+r", "restore"], ["alt+o", "observe"], ["alt+c", "commit"], ["alt+x", "release"],
  ["alt+g", "generate"], ["alt+p", "choose"],
]) {
  keymap.bind(key, () => void PhoenixIme.step(name).then(
    value => console.log("IME-WINDOW", name, value),
    error => console.log("IME-FAILED", name, String(error))
  ), { when: "always" });
}
'@ | Set-Content -LiteralPath "$project/verify/ime-host.tsx" -Encoding utf8NoBOM
Push-Location -LiteralPath $project
try {
    & $Cli check --verbose *> "$run/check.log"
    if ($LASTEXITCODE) { throw "Check failed, see $run/check.log" }
    & $Cli test App.test.tsx --filter "IME preedit" --jobs 1 --junit "$run/headless.xml" *> "$run/headless.log"
    if ($LASTEXITCODE) { throw "Headless test failed, see $run/headless.log" }
    if ($Fonts) {
        # The API is stubbed for this test. Load the real private font bytes
        # at runtime and wait for the four native registrations before typing.
        $resFile = "$project/src/app/resources.ts"
        $res = [IO.File]::ReadAllText($resFile)
        $testFile = "$project/verify/ime.test.ts"
        $ui = [IO.File]::ReadAllText($testFile)
        $anchor = 'await app.waitFor("note-n80");'
        if (!$res.Contains('await loadFont(url)') -or !$res.Contains('job.loaded.add(name);') -or !$ui.Contains($anchor)) {
            throw 'Update the native font checks for this source revision.'
        }
        $imports = 'import { PhoenixIme } from "phoenix-native"; import { Storage } from "nsh";'
        $res = $res.Replace('await loadFont(url)', 'await loadFont(PhoenixIme.font(name))')
        $res = $res.Replace('job.loaded.add(name);', 'job.loaded.add(name); if (job.loaded.size === 4) void Storage.setItem("ime.family", loaded.family);')
        [IO.File]::WriteAllText($resFile, $imports + [Environment]::NewLine + $res)
        $wait = 'await app.waitUntil(() => app.storage()["ime.family"] === "MiSans", { timeout: 20000 });'
        [IO.File]::WriteAllText($testFile, $ui.Replace($anchor, $anchor + [Environment]::NewLine + $wait))
    }
    & $Cli test verify/ime.test.ts --target windows --jobs 1 --verbose --junit "$run/windows.xml" *> "$run/windows.log"
    if ($LASTEXITCODE) { throw "Native IME test failed, see $run/windows.log" }
    $events = Get-Content -LiteralPath "$run/windows.log" | Where-Object { $_ -match 'IME-(WINDOW|STATE|SENT|FAILED)' }
    $events | Set-Content -LiteralPath "$run/events.log" -Encoding utf8NoBOM
    foreach ($suite in 'windows','headless') {
        $xml = [xml](Get-Content -Raw -LiteralPath "$run/$suite.xml")
        if ($xml.SelectNodes('//testcase').Count -ne 1 -or $xml.SelectNodes('//failure|//error|//skipped').Count) {
            throw "Incomplete $suite test"
        }
    }
    if ($events -match 'IME-FAILED|restore restored=0' -or
        !($events -match 'open private=1 background=1') -or !($events -match 'release contextRestored=1') -or
        !($events -match 'observe .*preeditBytes=4 ') -or !($events -match 'observe .*preeditBytes=6 ') -or
        !($events -match 'observe .*preeditBytes=2 starts=[1-9][0-9]* updates=[1-9][0-9]* results=0 ends=0') -or
        @($events -match 'observe .*preeditBytes=0 starts=[1-9][0-9]* updates=[1-9][0-9]* results=[1-9][0-9]* ends=[1-9][0-9]*').Count -ne 2 -or
        !($events -match 'IME-SENT one exact request') -or
        !($events -match 'generate winrtCount=[2-8] position=[2-8] status=00000000 preeditBytes=4 ') -or
        !($events -match 'choose winrtApplied=1 scalar=5c3c') -or
        !($events -match 'IME-SENT Windows candidate one exact request') -or
        @($events -match 'release contextRestored=1').Count -ne 2) {
        throw "Missing native evidence, see $run/events.log"
    }
    foreach ($name in 'ime-preedit.png','ime-confirmed.png','ime-windows-choice.png','ime-windows-confirmed.png') {
        Copy-Item -LiteralPath "$project/$name" -Destination $run
    }
    $events
    if (!($events -match '(tsfCandidates|candidates)=[1-9]')) {
        Write-Warning 'The active background text service did not expose a TSF/IMM candidate list. WinRT conversion is tested separately.'
    } elseif (!($events -match 'candidates=[1-9][0-9]* selected=1')) {
        Write-Warning 'The text service exposed candidates. Selection of a candidate was not verified.'
    }
} finally {
    Pop-Location
}
