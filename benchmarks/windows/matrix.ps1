# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Gpui,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9_-]+$')][string]$Series,
    [ValidateSet('smoke','core','narrow','glyph','image','soak','rich')][string[]]$Suites=@('core','narrow'),
    [ValidateSet('tsx','nsh','gpui')][string[]]$Engines=@('tsx','nsh','gpui')
)
$ErrorActionPreference='Stop'
$lab = (Resolve-Path "$PSScriptRoot/../../artifacts/phoenix").Path
$processes = @{
    tsx = "$lab/bench/tsx-bin/PhoenixTSX/PhoenixTSX.exe"
    nsh = "$lab/nsh-rust/target/release/phoenix-nsh-rust.exe"
    gpui = $Gpui
}
function Invoke-WindowSample([string]$Route, [string]$Group, [int]$Round, [hashtable]$Options) {
    if ($Route -notin $Engines) { return }
    $name = "$Series-$Group-$Round-$Route"
    $dir = "$lab/bench/runs/$name"
    if (Test-Path -LiteralPath $dir) { throw "Sample already exists $name" }
    & "$PSScriptRoot/run.ps1" -Engine $Route -Run $name -Exe $processes[$Route] @Options
    $start = Get-Content -LiteralPath "$dir/run.json" -Raw | ConvertFrom-Json
    $ready = Get-Content -LiteralPath "$dir/ready.json" -Raw | ConvertFrom-Json
    $finish = Get-Content -LiteralPath "$dir/done.json" -Raw | ConvertFrom-Json
    if ($start.geometry.Length -ne 3 -or $ready.rows -ne 1000 -or
        [Math]::Abs($ready.width-$start.width) -gt 1 -or [Math]::Abs($ready.height-$start.height) -gt 1 -or
        [Math]::Abs($start.geometry[0] * 96 / $start.geometry[2] - $start.width) -gt 1 -or
        [Math]::Abs($start.geometry[1] * 96 / $start.geometry[2] - $start.height) -gt 1) {
        throw "Wrong viewport or data in $name"
    }
    $maxIndex = if ($Route -eq 'gpui') { $finish.max_first_row } else { $finish.max_visible_index }
    if ($maxIndex -lt 4 -or !$finish.frames -or $finish.image_errors -or $finish.media.failures -or $finish.media.paint_errors) {
        throw "Scroll or image failure in $name"
    }
    if ($start.clear -and $Route -eq 'gpui' -and ($finish.text_only_paints -lt 2 -or $finish.media.cached -ne 0)) {
        throw "Media teardown did not complete in $name"
    }
    if ($start.clear -and $Route -ne 'gpui' -and !$finish.cleared) { throw "List still mounted in $name" }
    if (!(Import-Csv -LiteralPath "$dir/samples.csv" | Where-Object { $_.gpu_dedicated_mb -and $_.gpu_pct } | Select-Object -First 1)) {
        throw "No GPU counters in $name"
    }
}
$orders=@(@('tsx','nsh','gpui'),@('nsh','gpui','tsx'),@('gpui','tsx','nsh'),
          @('gpui','nsh','tsx'),@('nsh','tsx','gpui'),@('tsx','gpui','nsh'))
foreach ($suite in $Suites) {
    switch ($suite) {
        smoke {
            foreach ($r in $orders[0]) { Invoke-WindowSample $r $suite 1 @{Idle=2800; Scroll=3400; Settle=2000} }
        }
        core {
            for ($i=0; $i -lt 6; $i++) {
                foreach ($r in $orders[$i]) { Invoke-WindowSample $r $suite ($i+1) @{} }
            }
        }
        narrow {
            for ($i=0; $i -lt 3; $i++) {
                foreach ($r in $orders[$i+3]) { Invoke-WindowSample $r $suite ($i+1) @{Width=900; Height=640} }
            }
        }
        glyph {
            $i=0
            foreach ($n in 256,1024,4096) {
                foreach ($r in $orders[$i]) {
                    Invoke-WindowSample $r "glyph$n" 1 @{Fixture="glyph-$n"; Idle=6500; Scroll=20000; Speed=2400; Span=24000; Settle=11000}
                }
                $i++
            }
        }
        image {
            foreach ($r in $orders[2]) {
                Invoke-WindowSample $r $suite 1 @{Fixture='images'; Idle=10000; Scroll=120000; Speed=6000; Span=360000; Settle=40000; Clear=$true}
            }
        }
        rich {
            for ($i=1; $i -le 3; $i++) { Invoke-WindowSample 'tsx' $suite $i @{Rich=$true} }
        }
        soak {
            foreach ($r in $orders[1]) {
                Invoke-WindowSample $r $suite 1 @{Idle=60000; Scroll=3600000; Settle=120000; SampleMs=1000}
            }
        }
    }
}
