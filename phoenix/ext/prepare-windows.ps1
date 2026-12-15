# SPDX-License-Identifier: Apache-2.0
# Run in the PowerShell process used to build the Windows x64 NSH host.
[CmdletBinding()]
param(
    [string]$ToolsDirectory = (Join-Path $PSScriptRoot '../../artifacts/phoenix/platform-check')
)

& {
    param([string]$Directory)
    $ErrorActionPreference = 'Stop'
    $root = (New-Item -ItemType Directory -Path $Directory -Force).FullName
    $locator = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    if (!(Test-Path -LiteralPath $locator)) { throw 'Install the Visual Studio C++ build tools for x64.' }
    $vs = & $locator -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (!$vs) { throw 'Visual Studio C++ x64 tools were not found.' }
    $vcVersion = (Get-Content -LiteralPath "$vs/VC/Auxiliary/Build/Microsoft.VCToolsVersion.default.txt" -Raw).Trim()
    $vc = Join-Path $vs "VC/Tools/MSVC/$vcVersion"

    function Test-PhoenixSdk([string]$Path, [string]$Version) {
        return (Test-Path -LiteralPath "$Path/Lib/$Version/um/x64/kernel32.lib") -and
            (Test-Path -LiteralPath "$Path/Lib/$Version/ucrt/x64/ucrt.lib") -and
            (Test-Path -LiteralPath "$Path/Include/$Version/ucrt/corecrt.h") -and
            (Test-Path -LiteralPath "$Path/bin/$Version/x64/rc.exe")
    }

    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10'
    $version = Get-ChildItem -LiteralPath "$sdk/Lib" -Directory -ErrorAction Ignore |
        Where-Object { $_.Name -like '10.*' -and (Test-PhoenixSdk $sdk $_.Name) } |
        Sort-Object { [Version]$_.Name } -Descending | Select-Object -ExpandProperty Name -First 1
    if (!$version) {
        # Extract just the Windows SDK headers, libraries and tools needed by this build.
        $sdk = Join-Path $root 'kits'
        $version = '10.0.28000.0'
        if (!(Test-PhoenixSdk $sdk $version)) {
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            foreach ($name in 'microsoft.windows.sdk.cpp.x64', 'microsoft.windows.sdk.cpp') {
                $release = '10.0.28000.3231'
                $file = "$name.$release.nupkg"
                $archive = Join-Path $root $file
                & curl.exe -fsSL --retry 2 --max-time 300 -o $archive "https://api.nuget.org/v3-flatcontainer/$name/$release/$file"
                if ($LASTEXITCODE) { throw "Unable to download $file." }
                $zip = [IO.Compression.ZipFile]::OpenRead($archive)
                try {
                    foreach ($entry in $zip.Entries) {
                        if (!$entry.Name) { continue }
                        if ($entry.FullName -match '^c/(um|ucrt)/x64/') {
                            $relative = "Lib/$version/" + $entry.FullName.Substring(2)
                        } elseif ($entry.FullName.StartsWith("c/Include/$version/") -or $entry.FullName.StartsWith("c/bin/$version/x64/")) {
                            $relative = $entry.FullName.Substring(2)
                        } else { continue }
                        $path = [IO.Path]::GetFullPath((Join-Path $sdk $relative))
                        if (!$path.StartsWith("$sdk\")) { throw 'Invalid Windows SDK package path.' }
                        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
                        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path, $true)
                    }
                } finally {
                    $zip.Dispose()
                }
            }
            if (!(Test-PhoenixSdk $sdk $version)) { throw 'Windows SDK extraction failed.' }
        }
    }

    $clang = $env:LIBCLANG_PATH
    if (!$clang) { $clang = Join-Path $env:ProgramFiles 'LLVM/bin' }
    if (!(Test-Path -LiteralPath "$clang/libclang.dll")) {
        $clang = Join-Path $root 'llvm/clang/native'
        if (!(Test-Path -LiteralPath "$clang/libclang.dll")) {
            & uv pip install --cache-dir "$root/uv" --only-binary :all: --target "$root/llvm" libclang==18.1.1
            if ($LASTEXITCODE -or !(Test-Path -LiteralPath "$clang/libclang.dll")) { throw 'libclang installation failed.' }
        }
    }

    $libs = Join-Path $sdk "Lib/$version"
    $headers = Join-Path $sdk "Include/$version"
    $env:WindowsSdkDir = "$sdk\"
    $env:WindowsSDKVersion = "$version\"
    $env:UniversalCRTSdkDir = "$sdk\"
    $env:UCRTVersion = $version
    $env:VCToolsInstallDir = "$vc\"
    $env:VSCMD_ARG_TGT_ARCH = 'x64'
    $env:VSCMD_ARG_HOST_ARCH = 'x64'
    $env:LIB = "$vc/lib/x64;$libs/um/x64;$libs/ucrt/x64"
    $env:INCLUDE = "$vc/include;$headers/ucrt;$headers/shared;$headers/um;$headers/winrt;$headers/cppwinrt"
    $env:PATH = "$vc/bin/Hostx64/x64;$sdk/bin/$version/x64;$env:PATH"
    $env:LIBCLANG_PATH = $clang
    $env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-msvc'
    if (!$env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = Join-Path $root 'target' }
    if (!$env:CARGO_BUILD_JOBS) { $env:CARGO_BUILD_JOBS = '1' }
    $env:CARGO_PROFILE_DEV_DEBUG = '0'
    $env:CARGO_PROFILE_TEST_DEBUG = '0'
    $env:CARGO_PROFILE_DEV_INCREMENTAL = 'false'
    $env:RUSTC_WRAPPER = $null
    $env:NSH_RUNTIME = $null
    $env:NSH_LLD = $null
} $ToolsDirectory
