# SPDX-License-Identifier: Apache-2.0
# Measure the same Windows runner as Phoenix, with an isolated bundle and app ID.
#requires -Version 7.2
[CmdletBinding()]
param([string]$Cli = 'nsh', [string]$ReleaseDirectory)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path "$PSScriptRoot/../../phoenix").Path
. "$project/verify/common.ps1"
& "$project/ext/prepare-windows.ps1"
$cli = (Get-Command $Cli -CommandType Application).Source
$env:CARGO_BUILD_JOBS = '1'
$test = New-PhoenixTestCopy 'endurance'
Write-Output $test
if ($ReleaseDirectory) { $ReleaseDirectory = (Resolve-Path -LiteralPath $ReleaseDirectory).Path }
Push-Location $test
try {
    & cl.exe /nologo /std:c++17 /EHsc /W4 /utf-8 /O2 "$PSScriptRoot/input-events.cpp" /Fe:events.exe
    if ($LASTEXITCODE) { throw 'Unable to build event counter' }
    $config = Get-Content -Raw nsh.json | ConvertFrom-Json
    $config.id = 'cafe.stellasora.camp.phoenix.event' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $config.name = 'Phoenix Endurance'
    $config.window.defaultSize.width = 720
    $config.window.defaultSize.height = 540
    $config.PSObject.Properties.Remove('updater')
    $config | ConvertTo-Json -Depth 12 | Set-Content -Encoding utf8NoBOM nsh.json
    '{"probe":"handles"}' | Set-Content -Encoding utf8NoBOM scenario.json
    $runtime = "$test/out/Phoenix Endurance"
    if ($ReleaseDirectory) {
        # Use an already built Phoenix endurance runner verbatim. All changes
        # to identity and content are made to the fresh, private copy.
        if (!(Test-Path -LiteralPath "$ReleaseDirectory/Phoenix Endurance.exe")) { throw 'Expected the endurance runner directory' }
        New-Item -ItemType Directory -Path out | Out-Null
        Copy-Item -LiteralPath $ReleaseDirectory -Destination $runtime -Recurse
        $app = Get-Content "$runtime/nsh/app.json" -Raw | ConvertFrom-Json
        if (!$app.id.StartsWith('cafe.stellasora.camp.phoenix.')) { throw 'Unexpected application' }
        $app.id = $config.id
        $app.window.defaultSize = $config.window.defaultSize
        $app | ConvertTo-Json -Depth 12 -Compress | Set-Content -Encoding utf8NoBOM "$runtime/nsh/app.json"
    } else {
        & $Cli package --target windows --out out
        if ($LASTEXITCODE) { throw 'Release build failed' }
    }
    Copy-Item "$PSScriptRoot/input-panels.tsx" App.tsx
    & $Cli build --release --out bundle
    if ($LASTEXITCODE) { throw 'Test bundle build failed' }
    Copy-Item -LiteralPath bundle/bundle.nshc -Destination "$runtime/nsh/bundle.nshc"
    $start = [Diagnostics.ProcessStartInfo]::new("$runtime/Phoenix Endurance.exe")
    $start.WorkingDirectory = $runtime
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $process = [Diagnostics.Process]::Start($start)
    $time = [Diagnostics.Stopwatch]::StartNew()
    $seen = @{}
    try {
        while (!$process.WaitForExit(140)) {
            if ($time.Elapsed.TotalSeconds -gt 110) { throw 'No panel progress' }
            $process.Refresh()
            $name = $process.MainWindowTitle
            if ($name -notmatch '^(pre|end)-[0-9]-[a-z]+$' -or $seen.ContainsKey($name)) { continue }
            $count = & ./events.exe $process.Id $test
            if ($LASTEXITCODE -or [int]$count -le 0) { throw 'Unable to sample events' }
            $seen[$name] = [int]$count
            [pscustomobject]@{
                elapsedMs = $time.ElapsedMilliseconds
                stage = $name
                handles = $process.HandleCount
                privateMiB = [Math]::Round($process.PrivateMemorySize64 / 1MB, 3)
                events = $seen[$name]
            } | Export-Csv -Append measurements.csv
        }
        if ($process.ExitCode -or $seen.Count -ne 20) { throw 'Missing input measurements' }
    } finally {
        if (!$process.HasExited) { $null = $process.CloseMainWindow() }
        $process.Dispose()
    }
    # Exclude initialization of TSF on the first ten inputs. Four further
    # batches open and dispose 40 fields with and without focus.
    $delta = $seen['end-8-input'] - $seen['end-3-input']
    Write-Output "Unnamed event change over 40 additional input mounts: $delta"
    if ($delta -ge 40) { throw 'An event or more retained per input after warm-up' }
} finally { Pop-Location }
