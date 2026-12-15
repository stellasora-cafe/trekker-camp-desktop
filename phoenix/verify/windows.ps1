# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param(
    [string]$Cli = 'nsh',
    [ValidateSet('windows','linux','macos')][string]$Platform='windows',
    [switch]$Headless,
    [string]$Fonts = $env:PHOENIX_TEST_FONTS
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/common.ps1"
$test = New-PhoenixTestCopy 'native'
if (!$Headless -and $Platform -ne 'windows') { throw 'Use a matching native platform or -Headless' }
$source = (Get-Content -Raw -LiteralPath "$test/verify/native.ts").Replace('launch({ width, height,', ('launch({ platform: "' + $Platform + '", width, height,'))
if ($Headless) { $source = $source.Replace('const capture = true;','const capture = false;') }
Set-Content -LiteralPath "$test/verify/native.test.ts" -Value $source -Encoding utf8NoBOM
$config = Get-Content -LiteralPath "$test/nsh.json" -Raw | ConvertFrom-Json
$config.id = 'cafe.stellasora.camp.phoenix.uitest'
$config | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$test/nsh.json" -Encoding utf8NoBOM
$server = $null
if ($Fonts) { $Fonts = (Resolve-Path -LiteralPath $Fonts).Path }
Write-Output $test
Push-Location $test
try {
    if (!$Headless -and $Fonts) {
        $info = [Diagnostics.ProcessStartInfo]::new((Get-Command node).Source)
        $info.WorkingDirectory = $test
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.Environment['PHOENIX_TEST_FONTS'] = $Fonts
        $info.ArgumentList.Add('verify/native-fixture.mjs')
        $info.ArgumentList.Add('30287')
        $server = [Diagnostics.Process]::Start($info)
        $limit = [DateTime]::UtcNow.AddSeconds(10)
        while (!(Test-Path -LiteralPath "$test/fixture.ready")) {
            if ($server.HasExited -or [DateTime]::UtcNow -gt $limit) { throw 'No local fixture' }
            Start-Sleep -Milliseconds 100
        }
    }
    $options = if ($Headless) { @('-j', '1') } else { @('--target', 'windows') }
    $tag = if ($Headless) { "headless-$Platform" } else { 'windows' }
    & $Cli test verify/native.test.ts @options --junit "$test/$tag.xml" 2>&1 | Tee-Object -FilePath "$test/ui.log"
    if ($LASTEXITCODE) { throw "Phoenix UI regression failed on $tag" }
    if (([xml](Get-Content -Raw -LiteralPath "$test/$tag.xml")).SelectNodes('//testcase').Count -lt 2) { throw 'Missing UI test results' }
    if ($Headless) { return }
    if ($server) {
        node ./verify/native-results.mjs $test windows --fonts
        if ($LASTEXITCODE) { throw 'Windows recovery, hot update or screenshot check failed' }
        return
    }
    foreach ($size in 900, 1440) {
        $views = @('guest','feed','motion','detail','compose','dark')
        if ($size -eq 900) { $views += 'widgets' }
        foreach ($name in $views) {
            if (!(Test-Path "$test/$name-$size.png")) { throw "Missing $name-$size.png" }
        }
    }
} finally {
    if ($server) {
        if (!$server.HasExited) { $server.Kill(); $server.WaitForExit() }
        $server.Dispose()
    }
    Pop-Location
}
