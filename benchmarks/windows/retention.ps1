# SPDX-License-Identifier: Apache-2.0
# Use the frozen TSX runner to explain the December comparison, independent of the updated client.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidatePattern('^[a-z0-9_-]+$')][string]$Series)
$ErrorActionPreference = 'Stop'
$lab = (Resolve-Path "$PSScriptRoot/../../artifacts/phoenix/bench").Path
$exe = "$lab/tsx-bin/PhoenixTSX/PhoenixTSX.exe"
foreach ($fixture in 'repeat', 'static') {
    $dir = (New-Item -ItemType Directory -Path "$lab/$fixture" -Force).FullName
    Copy-Item -LiteralPath "$lab/input/MiSans-Regular.ttf","$lab/input/MiSans-Bold.ttf","$lab/input/avatars","$lab/input/emoji","$lab/input/media" -Destination $dir -Recurse -Force
    $notes = Get-Content -LiteralPath "$lab/input/notes.json" -Raw | ConvertFrom-Json
    foreach ($note in $notes) {
        if (!$note.media) { continue }
        if ($fixture -eq 'repeat') {
            $note.media = if ($note.media.EndsWith('.gif')) { 'media/000.gif' } else { 'media/001.png' }
        } elseif ($note.media.EndsWith('.gif')) {
            $newName = $note.media.Replace('.gif', '.png')
            Copy-Item -LiteralPath "$dir/media/001.png" -Destination "$dir/$newName" -Force
            $note.media = $newName
        }
    }
    ConvertTo-Json -InputObject $notes -Depth 6 -Compress | Set-Content "$dir/notes.json" -Encoding utf8NoBOM
}
foreach ($variant in 'input','static','repeat','clear','idle','revisit') {
    $fixture = if ($variant -in 'static','repeat') { $variant } else { 'input' }
    $scroll = if ($variant -eq 'revisit') { 125000 } else { 12500 }
    $speed = if ($variant -eq 'idle') { 0 } else { 1200 }
    & "$PSScriptRoot/run.ps1" -Exe $exe -Engine tsx -Run "$Series-$variant" -Fixture $fixture -Idle 4500 -Scroll $scroll -Speed $speed -Settle 11500 -Span 15000 -Clear:($variant -eq 'clear')
}
