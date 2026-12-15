# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('tsx', 'nsh', 'gpui')][string]$Engine,
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9_-]+$')][string]$Run,
    [ValidateSet('input', 'repeat', 'static', 'images', 'glyph-256', 'glyph-1024', 'glyph-4096')][string]$Fixture = 'input',
    [int]$Width = 1440, [int]$Height = 900,
    [int]$Idle = 10000, [int]$Scroll = 30000, [int]$Settle = 12000, [int]$Speed = 1200,
    [int]$SampleMs = 500, [int]$Span = 60000, [switch]$Clear, [switch]$Rich
)
$ErrorActionPreference = 'Stop'
$work = (Resolve-Path "$PSScriptRoot/../../artifacts/phoenix/bench").Path
$Exe = (Resolve-Path -LiteralPath $Exe).Path
$folder = (New-Item -ItemType Directory -Path "$work/runs/$Run").FullName
$config = @{
    PHOENIX_INPUT=(Resolve-Path -LiteralPath "$work/$Fixture").Path
    PHOENIX_RUN=$folder
    PHOENIX_WIDTH=$Width
    PHOENIX_HEIGHT=$Height
    PHOENIX_IDLE_MS=$Idle
    PHOENIX_SCROLL_MS=$Scroll
    PHOENIX_SETTLE_MS=$Settle
    PHOENIX_SPEED=$Speed
    PHOENIX_SPAN=$Span
    PHOENIX_CLEAR=[int]$Clear.IsPresent
    PHOENIX_RICH=[int]$Rich.IsPresent
}
if (-not ('Phoenix.Bench.Counters' -as [type])) { Add-Type -Path "$PSScriptRoot/Counters.cs" }
$si = [Diagnostics.ProcessStartInfo]::new($Exe)
$si.UseShellExecute = $false
$si.CreateNoWindow = $true
$si.WorkingDirectory = Split-Path -Parent $Exe
$si.RedirectStandardError = $true
$si.RedirectStandardOutput = $true
foreach ($pair in $config.GetEnumerator()) { $si.Environment[$pair.Key] = [string]$pair.Value }
$si.Environment['APPDATA'] = (New-Item -ItemType Directory -Path "$folder/roaming").FullName
$si.Environment['LOCALAPPDATA'] = (New-Item -ItemType Directory -Path "$folder/local").FullName
$counters = [Phoenix.Bench.Counters]::new()
$writer = [IO.StreamWriter]::new("$folder/samples.csv")
$writer.AutoFlush = $true
$writer.WriteLine([Phoenix.Bench.Counters]::Header)
$proc = $null
try {
    $started = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $proc = [Diagnostics.Process]::Start($si)
    $out = $proc.StandardOutput.ReadToEndAsync()
    $err = $proc.StandardError.ReadToEndAsync()
    $properties = [ordered]@{
        name=$Run; engine=$Engine; fixture=$Fixture; width=$Width; height=$Height; pid=$proc.Id
        start_ms=$started; idle_ms=$Idle; scroll_ms=$Scroll; settle_ms=$Settle; speed=$Speed; span=$Span
        sample_ms=$SampleMs; clear=$Clear.IsPresent; rich=$Rich.IsPresent; exe_bytes=(Get-Item -LiteralPath $Exe).Length
        processors=[Environment]::ProcessorCount; geometry=@()
    }
    $properties | ConvertTo-Json | Set-Content -LiteralPath "$folder/run.json" -Encoding utf8NoBOM
    Write-Output "$Run pid $($proc.Id)"
    $deadline = 30000 + $Idle + $Scroll + $Settle
    $next = $SampleMs
    while (!$proc.WaitForExit([Math]::Max(1, [int]($next - $clock.ElapsedMilliseconds)))) {
        try {
            $writer.WriteLine($counters.Sample($proc, $clock))
            if (!$properties.geometry.Length -and $proc.MainWindowHandle) {
                $properties.geometry = [Phoenix.Bench.Counters]::Geometry($proc.MainWindowHandle)
                $properties | ConvertTo-Json | Set-Content -LiteralPath "$folder/run.json" -Encoding utf8NoBOM
            }
        } catch {
            if ($proc.HasExited) { break }
            throw
        }
        $next = [Math]::Max(($next + $SampleMs), ($clock.ElapsedMilliseconds + 1))
        if ($clock.ElapsedMilliseconds -gt $deadline) { throw "Scenario timed out $Run" }
    }
    $out.Result | Set-Content -LiteralPath "$folder/stdout.txt" -Encoding utf8NoBOM
    $err.Result | Set-Content -LiteralPath "$folder/stderr.txt" -Encoding utf8NoBOM
    if ($proc.ExitCode -ne 0 -or !(Test-Path -LiteralPath "$folder/done.json")) {
        throw "Failed $Run exit $($proc.ExitCode). See $folder"
    }
    $ready = Get-Content -LiteralPath "$folder/ready.json" -Raw | ConvertFrom-Json
    $done = Get-Content -LiteralPath "$folder/done.json" -Raw | ConvertFrom-Json
    Write-Output ("{0} startup={1} ms frames={2} px={3}" -f $Run, ($ready.ready_ms-$started),
        $done.frames, ($properties.geometry -join 'x'))
} finally {
    if ($proc -and !$proc.HasExited) { $proc.Kill(); $proc.WaitForExit() }
    if ($proc) { $proc.Dispose() }
    $writer.Dispose()
    $counters.Dispose()
}
