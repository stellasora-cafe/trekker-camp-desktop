# SPDX-License-Identifier: Apache-2.0
param([string]$Cli = 'nsh')
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/common.ps1"
$test = New-PhoenixTestCopy 'pages'
Write-Output $test
Copy-Item -LiteralPath "$test/verify/pages.ts" -Destination "$test/verify/pages.test.ts"
$info = [Diagnostics.ProcessStartInfo]::new((Get-Command node).Source)
$info.WorkingDirectory = $test
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$info.ArgumentList.Add('verify/pages.mjs')
$server = [Diagnostics.Process]::Start($info)
Push-Location -LiteralPath $test
try {
    $limit = [DateTime]::UtcNow.AddSeconds(10)
    while (!(Test-Path -LiteralPath 'page.ready')) {
        if ($server.HasExited -or [DateTime]::UtcNow -gt $limit) { throw 'No loopback page' }
        Start-Sleep -Milliseconds 100
    }
    & $Cli test verify/pages.test.ts --target windows --junit "$test/pages.xml"
    if ($LASTEXITCODE -or !(Test-Path -LiteralPath 'page.request') -or !(Test-Path -LiteralPath 'embed.request')) {
        throw 'WebView did not load both local pages'
    }
} finally {
    Pop-Location
    if (!$server.HasExited) { $server.Kill(); $server.WaitForExit() }
    $server.Dispose()
}
