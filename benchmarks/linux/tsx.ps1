# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param([string]$Image = 'camp-phoenix-linux-check:nsh-0.9.0')
$ErrorActionPreference='Stop'
$lab=(Resolve-Path "$PSScriptRoot/../../artifacts/phoenix").Path
$bench="$lab/bench"
$dest=(New-Item -ItemType Directory -Force -Path "$bench/linux-tsx").FullName
Copy-Item -LiteralPath "$bench/tsx/ui","$bench/tsx/camp","$bench/tsx/App.tsx","$bench/tsx/tsconfig.json" -Destination $dest -Recurse -Force
$manifest=Get-Content -LiteralPath "$bench/tsx/nsh.json" -Raw | ConvertFrom-Json
$manifest.capabilities.fs.read=@('/input')
$manifest.capabilities.fs.write=@()
$manifest | ConvertTo-Json -Depth 7 | Set-Content -LiteralPath "$dest/nsh.json" -Encoding utf8NoBOM
Copy-Item -LiteralPath "$PSScriptRoot/visual.test.tsx" -Destination $dest
$from='type=bind,src='
docker run --rm --network none --label purpose=phoenix-eval --name camp-phoenix-eval-linux-tsx `
    --mount "$from$bench/input,dst=/input,readonly" --mount "$from$dest,dst=/work" `
    --mount "$from$lab/linux-check/run-in-container.sh,dst=/run.sh,readonly" `
    --env PHOENIX_INPUT=/input $Image bash /run.sh /work nsh test visual.test.tsx --target linux --junit visual.xml
if ($LASTEXITCODE) { throw 'Linux TSX window check failed' }
