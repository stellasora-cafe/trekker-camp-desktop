# SPDX-License-Identifier: Apache-2.0
#Requires -Version 7.2
# Stage, build once, then run a matched pair from that same release binary.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Stage','Build','Measure')][string]$Action,
    [string]$Work,
    [string]$Cli,
    [string]$CargoTarget,
    [string]$Fonts = $env:PHOENIX_TEST_FONTS,
    [ValidateRange(1024,65535)][int]$Port = 30321,
    [ValidateRange(100,10000)][int]$Rows = 10000,
    [ValidateRange(0,100)][int]$Switches = 100,
    [ValidateSet('AB','BA')][string]$Order = 'AB'
)
$ErrorActionPreference = 'Stop'
$desktop = (Resolve-Path "$PSScriptRoot/../..").Path
$lab = (Resolve-Path "$desktop/artifacts/phoenix").Path
$node = Get-Command node -CommandType Application | Select-Object -First 1 -ExpandProperty Source
if (!$IsWindows -or ![Environment]::Is64BitProcess) { throw 'Windows x64 required' }
if ($Switches % 2) { throw 'Switches must describe complete round trips' }
if ($Action -ne 'Build') {
    if (!$Fonts) { throw 'Provide -Fonts with the four MiSans WOFF2 files' }
    $env:PHOENIX_TEST_FONTS = (Resolve-Path -LiteralPath $Fonts).Path
    foreach ($weight in 'Regular','Medium','Semibold','Bold') {
        if (!(Test-Path -LiteralPath "$env:PHOENIX_TEST_FONTS/MiSans-$weight.woff2")) { throw "Missing MiSans $weight" }
    }
}
if ($Action -eq 'Stage') {
    $cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { "$HOME/.cargo" }
    $registry = (Resolve-Path -LiteralPath "$cargoHome/registry/src/index.crates.io-1949cf8c6b5b557f").Path
    foreach ($crate in 'nsh-platform-windows','nsh-core','nsh-engine') {
        if (!(Test-Path -LiteralPath "$registry/$crate-0.9.0/Cargo.toml")) { throw "Missing cached NSH 0.9.0 source for $crate" }
    }
    . "$desktop/phoenix/verify/common.ps1"
    $work = New-PhoenixTestCopy 'endurance-media'
    & $node "$work/verify/endurance.mjs" prepare $work $Port 10000 100 0 wheel
    if ($LASTEXITCODE) { throw 'Client instrumentation failed' }
    & $node "$PSScriptRoot/wheel-memory.mjs" instrument $work $registry
    if ($LASTEXITCODE) { throw 'Incompatible NSH or Phoenix source' }
    Write-Output $work
    return
}

if (!$Work) { throw 'Specify the isolated directory returned by Stage' }
$work = (Resolve-Path -LiteralPath $Work).Path
if ((Split-Path -Parent $work) -ne $lab -or (Split-Path -Leaf $work) -notmatch '^endurance-media-\d+$') { throw 'Unexpected workspace' }
$manifest = Get-Content -LiteralPath "$work/nsh.json" -Raw | ConvertFrom-Json
$port = [int]$manifest.capabilities.network.http[0].port
if ($manifest.id -ne "cafe.stellasora.camp.phoenix.endurance$port") { throw 'Unexpected client identity' }
if ($Action -eq 'Build') {
    if (!$env:NSH_HOME) { $env:NSH_HOME = "$lab/tool/nsh" }
    if (!$Cli) { $Cli = "$env:NSH_HOME/bin/nsh.exe" }
    $cli = Get-Command $Cli -CommandType Application | Select-Object -First 1 -ExpandProperty Source
    $env:CARGO_TARGET_DIR = if ($CargoTarget) { [IO.Path]::GetFullPath($CargoTarget) } else { "$lab/baseline-check/target" }
    $env:CARGO_BUILD_JOBS = '1'
    $env:CARGO_NET_OFFLINE = 'true'
    & "$desktop/phoenix/ext/prepare-windows.ps1"
    $env:APPDATA = "$work/roaming"
    $env:LOCALAPPDATA = "$work/local"
    $cache = if ($env:NSH_CACHE) { $env:NSH_CACHE } else { "$lab/cache" }
    $env:NSH_CACHE = (New-Item -ItemType Directory -Path "$work/compiler-cache" -Force).FullName
    foreach ($compiler in Get-ChildItem -Path "$cache/typescript-*-win32-x64" -Directory) {
        if (!(Test-Path -LiteralPath "$env:NSH_CACHE/$($compiler.Name)")) {
            Copy-Item -LiteralPath $compiler.FullName -Destination $env:NSH_CACHE -Recurse
        }
    }
    Push-Location -LiteralPath $work
    try {
        & $cli check *> "$work/check.log"
        if ($LASTEXITCODE) { throw "Type check failed, see $work/check.log" }
        & $cli package --target windows --out "$work/out" *> "$work/build.log"
        if ($LASTEXITCODE) { throw "Release build failed, see $work/build.log" }
    } finally { Pop-Location }
    Write-Output "$work/out/Phoenix Endurance/Phoenix Endurance.exe"
    return
}

$binary = (Resolve-Path -LiteralPath "$work/out/Phoenix Endurance/Phoenix Endurance.exe").Path
$bundle = Get-Content -Raw -LiteralPath "$work/out/Phoenix Endurance/nsh/app.json" | ConvertFrom-Json
if ($bundle.id -ne $manifest.id) { throw 'Mismatched Windows bundle' }
if (!('Phoenix.Bench.Wheel' -as [type])) { Add-Type -Path "$work/verify/Wheel.cs" }
if (!('Phoenix.Bench.Counters' -as [type])) { Add-Type -Path "$PSScriptRoot/Counters.cs" }

function Invoke-PhoenixWheelMemory([string]$Variant) {
    $name = "endurance-$Variant-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
    $trial = (New-Item -ItemType Directory -Path "$work/$name").FullName
    Write-Host "Starting $trial"
    & $node "$PSScriptRoot/wheel-memory.mjs" trial $work $Variant $name $Rows $Switches
    if ($LASTEXITCODE) { throw 'Trial setup failed' }
    $serverInfo = [Diagnostics.ProcessStartInfo]::new($node)
    $serverInfo.WorkingDirectory = $trial
    $serverInfo.UseShellExecute = $false
    $serverInfo.CreateNoWindow = $true
    foreach ($token in @('./serve.mjs','serve',$trial,"$port","$Rows","$Switches",'0','wheel')) {
        $serverInfo.ArgumentList.Add($token)
    }
    $si = [Diagnostics.ProcessStartInfo]::new($binary)
    $si.WorkingDirectory = Split-Path -Parent $binary
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    $si.Environment['APPDATA'] = (New-Item -ItemType Directory -Path "$trial/roaming").FullName
    $si.Environment['LOCALAPPDATA'] = (New-Item -ItemType Directory -Path "$trial/local").FullName
    $si.RedirectStandardError = $true
    $si.RedirectStandardOutput = $true
    $app = $server = $wheel = $stats = $log = $errors = $stdout = $null
    try {
        $server = [Diagnostics.Process]::Start($serverInfo)
        $until = [DateTime]::UtcNow.AddSeconds(15)
        while (!(Test-Path -LiteralPath "$trial/server-ready")) {
            if ($server.HasExited -or [DateTime]::UtcNow -gt $until) { throw 'Loopback server unavailable' }
            Start-Sleep -Milliseconds 100
        }
        $log = [IO.StreamWriter]::new("$trial/process.csv")
        $log.AutoFlush = $true
        $log.WriteLine([Phoenix.Bench.Counters]::Header)
        $stats = [Phoenix.Bench.Counters]::new()
        [Phoenix.Bench.Wheel]::PrepareDisplay()
        $timer = [Diagnostics.Stopwatch]::StartNew()
        $app = [Diagnostics.Process]::Start($si)
        $err = $app.StandardError.BaseStream.CopyToAsync(($errors = [IO.File]::Create("$trial/app-stderr.log")))
        $out = $app.StandardOutput.BaseStream.CopyToAsync(($stdout = [IO.File]::Create("$trial/app-stdout.log")))
        $wheel = [Phoenix.Bench.Wheel]::new($app, $trial)
        $probeChecked = $false
        while (!$app.WaitForExit($(if ($timer.Elapsed.TotalSeconds -lt 180) { 500 } else { 5000 }))) {
            if ($wheel.Failed) { throw 'Native wheel test driver stopped' }
            if ($timer.Elapsed.TotalSeconds -gt ($Rows * 1.2 + 180)) { throw 'Trial timeout' }
            if ($server.HasExited -and !(Test-Path -LiteralPath "$trial/result.json")) { throw 'Server disconnected' }
            if ($timer.Elapsed.TotalSeconds -gt 45 -and !(Test-Path -LiteralPath "$trial/trace.jsonl")) { throw 'Missing first screen' }
            if (!$probeChecked -and $timer.Elapsed.TotalSeconds -gt 75) {
                # Don't run the remaining 40 minutes without the native counters.
                $recent = Get-Content -LiteralPath "$trial/trace.jsonl" -Tail 6 |
                    Where-Object { $_.EndsWith('}') } | ForEach-Object { ConvertFrom-Json $_ }
                if (!($recent | Where-Object { $_.memory.jsHeap -gt 0 -and $_.memory.decodes -gt 0 })) {
                    throw 'The native memory probe is inactive'
                }
                $probeChecked = $true
            }
            try { $log.WriteLine($stats.Sample($app, $timer)) } catch { if (!$app.HasExited) { throw } }
        }
        $null = $err.GetAwaiter().GetResult()
        $null = $out.GetAwaiter().GetResult()
        if ($app.ExitCode -or $wheel.Failed -or !$wheel.Events) { throw "Native application or wheel failure in $trial" }
        [ordered]@{ events = $wheel.Events; lines = $wheel.Lines } | ConvertTo-Json | Set-Content -LiteralPath "$trial/wheel.json"
    } finally {
        # Only processes started by this trial are ever stopped here.
        foreach ($task in @($app,$server)) {
            if ($task) {
                if (!$task.HasExited) { $task.Kill(); $task.WaitForExit() }
                $task.Dispose()
            }
        }
        foreach ($resource in @($log,$errors,$stdout,$stats,$wheel)) { if ($resource) { $resource.Dispose() } }
    }
    & $node "$work/verify/report.mjs" $trial | Out-Host
    if ($LASTEXITCODE) { throw "Endurance acceptance failed for $Variant" }
    & $node "$PSScriptRoot/wheel-memory-report.mjs" $trial | Out-Host
    if ($LASTEXITCODE) { throw "Missing memory evidence for $Variant" }
    return $trial
}

$first = Invoke-PhoenixWheelMemory $Order.Substring(0,1)
$second = Invoke-PhoenixWheelMemory $Order.Substring(1,1)
& $node "$PSScriptRoot/wheel-memory-report.mjs" $first $second
if ($LASTEXITCODE) { throw 'Mismatched A/B conditions' }
