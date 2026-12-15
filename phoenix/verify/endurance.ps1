# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param(
    [string]$Cli = 'nsh',
    [ValidateRange(5,16000)][int]$Rows=10000,
    [ValidateRange(0,10000)][int]$Switches=100,
    [ValidateRange(0,86400)][int]$Seconds=28800,
    [ValidateRange(1024,65535)][int]$Port=30284,
    [ValidateSet('wheel','offset')][string]$Driver='wheel',
    [switch]$FastMedia,
    [string]$Fonts = $env:PHOENIX_TEST_FONTS
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/common.ps1"
$test = New-PhoenixTestCopy 'endurance'
Write-Output $test
$profileDir = $env:APPDATA
$lab = Split-Path -Parent $test
$env:CARGO_BUILD_JOBS='1'
Push-Location $test
try {
    if ($Fonts) {
        $env:PHOENIX_TEST_FONTS = (Resolve-Path -LiteralPath $Fonts).Path
        foreach ($weight in 'Regular','Medium','Semibold','Bold') {
            if (!(Test-Path -LiteralPath "$env:PHOENIX_TEST_FONTS/MiSans-$weight.woff2")) { throw "Missing MiSans $weight" }
        }
    }
    $settings = @($test, "$Port", "$Rows", "$Switches", "$($Seconds * 1000)", $Driver)
    if ($FastMedia) { $settings += 'fast' }
    if ($Driver -eq 'wheel' -and !('Phoenix.Bench.Wheel' -as [type])) { Add-Type -Path "$PSScriptRoot/Wheel.cs" }
    node ./verify/endurance.mjs prepare @settings
    if ($LASTEXITCODE) { throw 'Unable to isolate workload' }
    & $Cli check
    if ($LASTEXITCODE) { throw 'Endurance type check failed' }
    & $Cli package --target windows --out "$test/out"
    if ($LASTEXITCODE) { throw 'Release runner packaging failed' }
    $exe = (Resolve-Path -LiteralPath "$test/out/Phoenix Endurance/Phoenix Endurance.exe").Path
    $id = (Get-Content -Raw -LiteralPath "$test/out/Phoenix Endurance/nsh/app.json" | ConvertFrom-Json).id
    if ($id -ne "cafe.stellasora.camp.phoenix.endurance$Port") { throw 'Unexpected application identity' }
    if (!('Phoenix.Bench.Counters' -as [type])) { Add-Type -Path "$PSScriptRoot/../../benchmarks/windows/Counters.cs" }
    $serverInfo = [Diagnostics.ProcessStartInfo]::new((Get-Command node).Source)
    $serverInfo.WorkingDirectory=$test
    $serverInfo.UseShellExecute=$false
    $serverInfo.CreateNoWindow=$true
    foreach ($arg in @('./verify/endurance.mjs','serve') + $settings) { $serverInfo.ArgumentList.Add($arg) }
    $server=[Diagnostics.Process]::Start($serverInfo)
    $proc=$null
    $wheel=$null
    $stats=[Phoenix.Bench.Counters]::new()
    $log=[IO.StreamWriter]::new("$test/process.csv")
    $log.AutoFlush=$true
    $log.WriteLine([Phoenix.Bench.Counters]::Header)
    try {
        $end=[DateTime]::UtcNow.AddSeconds(15)
        while (!(Test-Path "$test/server-ready")) {
            if ($server.HasExited -or [DateTime]::UtcNow -gt $end) { throw 'No local test service' }
            Start-Sleep -Milliseconds 100
        }
        $si=[Diagnostics.ProcessStartInfo]::new($exe)
        $si.WorkingDirectory=Split-Path -Parent $exe
        $si.UseShellExecute=$false
        $si.CreateNoWindow=$true
        $si.Environment['APPDATA']=$profileDir
        $si.Environment['LOCALAPPDATA']=$env:LOCALAPPDATA
        $si.RedirectStandardError=$true
        $si.RedirectStandardOutput=$true
        if ($Driver -eq 'wheel') { [Phoenix.Bench.Wheel]::PrepareDisplay() }
        $timer=[Diagnostics.Stopwatch]::StartNew()
        $proc=[Diagnostics.Process]::Start($si)
        $err=$proc.StandardError.BaseStream.CopyToAsync(($errors=[IO.File]::Create("$test/app-stderr.log")))
        $out=$proc.StandardOutput.BaseStream.CopyToAsync(($stdout=[IO.File]::Create("$test/app-stdout.log")))
        Write-Output "Phoenix pid $($proc.Id)"
        if ($Driver -eq 'wheel') { $wheel = [Phoenix.Bench.Wheel]::new($proc, $test, [bool]$FastMedia) }
        $maxSeconds = [Math]::Max($Seconds + 600, $Rows * 1.2 + 120)
        while (!$proc.WaitForExit($(if ($timer.Elapsed.TotalSeconds -lt 180) { 500 } else { 5000 }))) {
            if ($wheel -and $wheel.Failed) { throw 'Native wheel test driver stopped' }
            if ($timer.Elapsed.TotalSeconds -gt $maxSeconds) { throw 'Duration exceeded' }
            if ($server.HasExited -and !(Test-Path result.json)) { throw 'Test service disconnected' }
            if ($timer.Elapsed.TotalSeconds -gt 40 -and !(Test-Path trace.jsonl)) { throw 'No first screen received' }
            try { $log.WriteLine($stats.Sample($proc,$timer)) } catch { if (!$proc.HasExited) { throw } }
        }
        $null = $err.GetAwaiter().GetResult()
        $null = $out.GetAwaiter().GetResult()
        if ($proc.ExitCode -ne 0) { throw "Client exit $($proc.ExitCode)" }
        $result=Get-Content -Raw -LiteralPath "$test/result.json" | ConvertFrom-Json
        if ($result.event -like 'failed*') { throw $result.event }
        if ($wheel) {
            if (!$wheel.Events -or $wheel.Failed) { throw 'Missing wheel measurements' }
            [ordered]@{ events = $wheel.Events; lines = $wheel.Lines } | ConvertTo-Json | Set-Content -LiteralPath "$test/wheel.json"
        }
        $result | ConvertTo-Json -Depth 5
        if ($result.event -ne 'finished' -or $result.unique -lt $Rows -or $result.pages -lt $Switches -or
            $result.elapsedMs -lt $Seconds*1000 -or $result.high -gt 200 -or !$result.mfm.parses -or
            $result.mfm.fallbacks -or $result.media.errors -or $result.error -or
            $result.auth -ne 'signedIn' -or $result.connection -ne 'online' -or $result.font -ne 'MiSans' -or
            $result.pending -gt 80 -or $result.counts.unknown -or $result.measured.bounds.size.width -le 0) {
            throw 'Endurance acceptance failed'
        }
    } finally {
        foreach ($task in @($proc,$server)) {
            if ($task) {
                if (!$task.HasExited) { $task.Kill(); $task.WaitForExit() }
                $task.Dispose()
            }
        }
        if ($errors) { $errors.Dispose() }
        if ($stdout) { $stdout.Dispose() }
        if ($wheel) { $wheel.Dispose() }
        $stats.Dispose()
        $log.Dispose()
    }
    node ./verify/report.mjs $test
    if ($LASTEXITCODE) { throw 'Endurance continuity or lifecycle regression' }
} finally { Pop-Location }
