# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param([string]$Cli = 'nsh')
$ErrorActionPreference = 'Stop'
$desktop = (Resolve-Path "$PSScriptRoot/../..").Path
$bench = (New-Item -ItemType Directory -Force -Path "$desktop/artifacts/phoenix/bench").FullName
$src = (New-Item -ItemType Directory -Force -Path "$bench/tsx").FullName
$out = (New-Item -ItemType Directory -Force -Path "$bench/tsx-bin").FullName
New-Item -ItemType Directory -Force -Path "$bench/runs", "$src/camp" | Out-Null
Copy-Item -LiteralPath "$desktop/benchmarks/archive/2026-12-14/ui" -Destination $src -Recurse -Force
Copy-Item -LiteralPath "$desktop/phoenix/src/ui/branding" -Destination "$src/ui" -Recurse -Force
Copy-Item -LiteralPath "$desktop/phoenix/src/camp/types.ts", "$desktop/phoenix/src/camp/errors.ts" -Destination "$src/camp"
Copy-Item -LiteralPath "$desktop/phoenix/tsconfig.json", "$PSScriptRoot/App.tsx" -Destination $src
$config = @{
    name = 'PhoenixTSX'
    id = 'cafe.stellasora.camp.bench.tsx'
    version = '0.1.0'
    nsh = '=0.9.0'
    capabilities = @{
        application = $true
        windows = @{ kinds = @('normal'); max = 1 }
        clipboard = $true
        fs = @{ read = @($bench); write = @("$bench/runs") }
        process = @{ env = @('PHOENIX_INPUT', 'PHOENIX_RUN', 'PHOENIX_WIDTH', 'PHOENIX_HEIGHT',
            'PHOENIX_IDLE_MS', 'PHOENIX_SCROLL_MS', 'PHOENIX_SETTLE_MS', 'PHOENIX_SPEED', 'PHOENIX_CLEAR',
            'PHOENIX_RICH', 'PHOENIX_SPAN') }
    }
}
$config | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$src/nsh.json" -Encoding utf8NoBOM
Push-Location $src
try {
    & $Cli check
    if ($LASTEXITCODE) { throw 'NSH TSX type check failed' }
    & $Cli package --target windows --out $out
    if ($LASTEXITCODE) { throw 'NSH TSX packaging failed' }
} finally {
    Pop-Location
}
