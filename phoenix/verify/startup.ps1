# SPDX-License-Identifier: Apache-2.0
#requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Exe,
    [switch]$Offline,
    [string]$Output = "$PSScriptRoot/../../artifacts/phoenix"
)
$ErrorActionPreference = 'Stop'
$exePath = (Resolve-Path -LiteralPath $Exe).Path
$directory = Split-Path -Parent $exePath
$identity = Get-Content -LiteralPath "$directory/nsh/app.json" -Raw | ConvertFrom-Json
if ($identity.id -cne 'cafe.stellasora.camp.phoenix' -or
    !(Test-Path -LiteralPath "$directory/LICENSES/phoenix.json") -or
    !(Test-Path -LiteralPath "$directory/source/phoenix/App.tsx")) { throw 'Run against the extracted Phoenix ZIP' }
if (Get-Process -Name $identity.name -ErrorAction SilentlyContinue) { throw 'Another Phoenix desktop client is active' }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
if (!('Phoenix.Bench.Counters' -as [type])) { Add-Type -Path "$PSScriptRoot/../../benchmarks/windows/Counters.cs" }
$root = (New-Item -ItemType Directory -Path "$Output/startup-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())").FullName
Write-Output $root
$loginButton = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty, 'login')
$siteCounter = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, '帖子')
$scope = [Windows.Automation.TreeScope]::Descendants
$retry = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty, 'retry')
if ($Offline -and (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) {
    throw 'Offline verification requires the isolated camp test site to be stopped.'
}
$runs = @()
$rounds = if ($Offline) { 1 } else { 3 }
foreach ($round in 1..$rounds) {
    $target = Join-Path $root "$round"
    $si = [Diagnostics.ProcessStartInfo]::new($exePath)
    $si.WorkingDirectory = $directory
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    foreach ($key in @($si.Environment.Keys)) {
        if ($key -match '^(?:NSH_|PHOENIX_|CARGO_)') { [void]$si.Environment.Remove($key) }
    }
    $si.Environment['APPDATA'] = "$target/Roaming"
    $si.Environment['LOCALAPPDATA'] = "$target/Local"
    $store = (New-Item -ItemType Directory -Path "$target/Roaming/$($identity.id)").FullName
    New-Item -ItemType Directory -Path "$target/Local" | Out-Null
    '{"phoenix.site":"http://localhost:3000"}' | Set-Content -LiteralPath "$store/storage.json" -Encoding utf8NoBOM
    $stats = [Phoenix.Bench.Counters]::new()
    $writer = [IO.StreamWriter]::new("$target/process.csv")
    $writer.AutoFlush = $true
    $writer.WriteLine([Phoenix.Bench.Counters]::Header)
    $window = $null
    $handleMs = $loginMs = $statsMs = $retryMs = $null
    $process = $null
    try {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        $process = [Diagnostics.Process]::Start($si)
        while ($null -eq $loginMs -or ($Offline -and $null -eq $retryMs) -or (!$Offline -and $null -eq $statsMs)) {
            if ($process.HasExited -or $timer.Elapsed.TotalSeconds -gt 30) {
                throw "Guest home did not become interactive in 30 s. Window=$handleMs Login=$loginMs Stats=$statsMs"
            }
            $process.Refresh()
            if (!$window -and $process.MainWindowHandle -ne [IntPtr]::Zero -and $process.Responding) {
                if ($null -eq $handleMs) { $handleMs = $timer.Elapsed.TotalMilliseconds }
                $window = [Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            }
            if ($window) {
                if ($null -eq $loginMs) {
                    $button = $window.FindFirst($scope, $loginButton)
                    if ($button -and $button.Current.IsEnabled -and !$button.Current.IsOffscreen) {
                        $loginMs = $timer.Elapsed.TotalMilliseconds
                    }
                }
                if ($Offline -and $window.FindFirst($scope, $retry)) {
                    $retryMs = $timer.Elapsed.TotalMilliseconds
                }
                if (!$Offline -and $null -eq $statsMs -and $window.FindFirst($scope, $siteCounter)) {
                    $statsMs = $timer.Elapsed.TotalMilliseconds
                }
            }
            [Threading.Thread]::Sleep(10)
        }
        $geometry = [Phoenix.Bench.Counters]::Geometry($process.MainWindowHandle)
        $item = [ordered]@{ round = $round; windowMs = $handleMs; loginMs = $loginMs; siteStatsMs = $statsMs; pixelsDpi = $geometry }
        if ($Offline) {
            $item.retryMs = $retryMs
            $item.disconnected = $true
        }
        $item | ConvertTo-Json -Compress | Write-Output
        $window = $button = $null
        # Let font decoding, layout and the first image requests finish.
        if ($process.WaitForExit(5000)) { throw 'Early exit during startup' }
        $writer.WriteLine($stats.Sample($process, $timer))
        $idleStart = $timer.Elapsed.TotalMilliseconds
        do {
            if ($process.WaitForExit(1000)) { throw 'Early exit during idle' }
            $writer.WriteLine($stats.Sample($process, $timer))
        } while ($timer.Elapsed.TotalMilliseconds - $idleStart -lt 60000)
        $item.idleMs = $timer.Elapsed.TotalMilliseconds - $idleStart
        $writer.Close()
        $rows = @(Import-Csv -LiteralPath "$target/process.csv" | Select-Object -Skip 1)
        $item.samples = $rows.Count
        foreach ($key in 'private_mb','private_working_mb','working_mb','cpu_core_pct','gpu_pct','gpu_dedicated_mb','gpu_shared_mb') {
            $values = @($rows | Where-Object { $_.$key -ne '' } | ForEach-Object { [double]$_.$key })
            if ($values.Count) { $item[$key] = [Math]::Round(($values | Measure-Object -Average).Average, 3) }
        }
        if (!$process.Responding -or !$process.CloseMainWindow() -or !$process.WaitForExit(10000) -or $process.ExitCode) {
            throw 'Phoenix did not respond and exit cleanly'
        }
        $runs += [pscustomobject]$item
        $runs | ConvertTo-Json -AsArray | Set-Content -LiteralPath "$root/startup.json" -Encoding utf8NoBOM
    } finally {
        if ($process) {
            if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }
            $process.Dispose()
        }
        $stats.Dispose()
        $writer.Dispose()
    }
}
$runs | Format-Table round,windowMs,loginMs,siteStatsMs,private_mb,private_working_mb,cpu_core_pct,gpu_pct
