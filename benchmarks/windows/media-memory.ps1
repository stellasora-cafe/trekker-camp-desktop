# SPDX-License-Identifier: Apache-2.0
# Diagnose the frozen TSX workload in a separate local Windows host and two fresh processes.
# Requires the benchmark input, NSH 0.9.0 and its cached Windows Rust dependencies.
#Requires -Version 7
[CmdletBinding()]
param(
    [string]$Cli = $(if ($env:NSH_HOME) { "$env:NSH_HOME/bin/nsh.exe" } else { 'nsh.exe' }),
    [string]$CargoTarget,
    [string]$DiagnosticHost
)
$ErrorActionPreference = 'Stop'
$desktop = (Resolve-Path "$PSScriptRoot/../..").Path
$lab = (Resolve-Path "$desktop/artifacts/phoenix").Path
$inputPath = (Resolve-Path "$lab/bench/input").Path
$work = (New-Item -ItemType Directory -Path "$lab/media-memory/$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())").FullName
$project = (New-Item -ItemType Directory -Path "$work/project").FullName
$engine = "$work/nsh-engine-0.9.0"
$cli = (Get-Command $Cli -CommandType Application).Source
if ($DiagnosticHost) { $DiagnosticHost = (Resolve-Path -LiteralPath $DiagnosticHost).Path }
if (!$CargoTarget) { $CargoTarget = "$lab/media-memory/target" }
$env:CARGO_TARGET_DIR = [IO.Path]::GetFullPath($CargoTarget)
$env:CARGO_BUILD_JOBS = '1'
$env:CARGO_NET_OFFLINE = 'true'
& "$desktop/phoenix/ext/prepare-windows.ps1"
$env:APPDATA = (New-Item -ItemType Directory -Path "$work/temp/roaming").FullName
$env:LOCALAPPDATA = (New-Item -ItemType Directory -Path "$work/temp/local").FullName
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { "$HOME/.cargo" }
$cached = Get-Item "$cargoHome/registry/src/index.crates.io-*/nsh-engine-0.9.0" | Select-Object -First 1
if (!$cached) { throw 'NSH engine 0.9.0 missing in Cargo cache.' }
Copy-Item -LiteralPath $cached.FullName -Destination $engine -Recurse
Copy-Item -LiteralPath "$desktop/phoenix/nsh.lock","$desktop/phoenix/tsconfig.json" -Destination $project
$native = (New-Item -ItemType Directory -Path "$project/ext/phoenix-native").FullName
$ui = (New-Item -ItemType Directory -Path "$project/src/ui").FullName
foreach ($name in 'src','Cargo.toml','Cargo.lock') {
    Copy-Item -LiteralPath "$desktop/phoenix/ext/phoenix-native/$name" -Destination $native -Recurse
}
foreach ($name in 'Avatar.tsx','ManagedImage.tsx','media.ts','theme.ts','branding') {
    Copy-Item -LiteralPath "$desktop/phoenix/src/ui/$name" -Destination $ui -Recurse
}
$archive = "$desktop/benchmarks/archive/2026-12-14/ui"
Copy-Item -LiteralPath "$archive/mfm.ts" -Destination $ui
$rich = Get-Content -LiteralPath "$archive/RichText.tsx" -Raw
$rich.Replace('computed, Image, reduceMotion','computed, reduceMotion').Replace('import { mfm,',@'
import { ManagedImage as Image } from "./ManagedImage";
import { mfm,
'@) | Set-Content -LiteralPath "$ui/RichText.tsx" -Encoding utf8NoBOM

$nativeSrc = "$native/src"
$lib = Get-Content -LiteralPath "$nativeSrc/lib.rs" -Raw
$module = 'registry.module::<media::PhoenixMedia>();'
if (!$lib.Contains($module)) { throw 'Missing PhoenixMedia registration.' }
$lib.Replace($module,"$module`n    registry.module::<media::MemoryProbe>();") |
    Set-Content -LiteralPath "$nativeSrc/lib.rs" -Encoding utf8NoBOM -NoNewline
Add-Content -LiteralPath "$nativeSrc/media.rs" -Value ("`n" + (Get-Content "$PSScriptRoot/media-heap.rs" -Raw)) -Encoding utf8NoBOM

$cfg=New-Item -ItemType Directory -Path "$project/.cargo" -Force
@"
[patch.crates-io]
nsh-engine = { path = "$($engine.Replace('\','/'))" }
[profile.dev.package.nsh-engine]
opt-level = 1
[profile.dev.package.nsh-platform-windows]
opt-level = 1
[profile.dev.package.nsh-testing]
opt-level = 1
[profile.dev.package.nsh-windows-host]
opt-level = 1
"@ | Set-Content -LiteralPath "$cfg/config.toml" -Encoding utf8NoBOM
$source=(Get-Content "$engine/src/lib.rs" -Raw).Replace("`r`n","`n")
$source=$source.Replace('const PERF_MEMORY_INTERVAL: Duration = IDLE_GC_LONGEST;', 'const PERF_MEMORY_INTERVAL: Duration = Duration::from_secs(1);')
$source=$source.Replace("self.read_memory();`n        self.last_gc","self.read_memory(true);`n        self.last_gc").Replace("self.read_memory();","self.read_memory(false);").Replace('fn read_memory(&mut self)', 'fn read_memory(&mut self, gc: bool)')
$before='let (js_heap, js_objects) = script.heap_usage();'
$after=@'
let (js_heap, js_objects) = script.heap_usage();
        if let Some(path) = std::env::var_os("PHOENIX_MEMORY_FILE") {
            use std::io::Write;
            if let Ok(mut out) = std::fs::OpenOptions::new().append(true).create(true).open(path) {
                let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis();
                let _ = writeln!(out, "{stamp},{js_heap},{js_objects},{},{},{}", self.state.core.node_count(), self.state.core.node_id_room(), gc as u8);
            }
        }
'@
if (!$source.Contains('self.read_memory(true);') -or !$source.Contains($before)) { throw 'Unexpected NSH engine source.' }
$source.Replace($before,$after) | Set-Content -LiteralPath "$engine/src/lib.rs" -Encoding utf8NoBOM -NoNewline


function Invoke-PhoenixMemoryCase([string]$Case, [bool]$Policy) {
    $out = (New-Item -ItemType Directory -Path "$work/$Case").FullName
    'stamp,js_heap,objects,nodes,node_ids,gc' | Set-Content -LiteralPath "$out/engine.csv" -Encoding utf8NoBOM
    @{
        name = 'PhoenixMedia'
        id = 'cafe.stellasora.camp.phoenix.memory'
        version = '0.1.0'
        nsh = '=0.9.0'
        dependencies = @{ 'phoenix-native' = @{ path = 'ext/phoenix-native' } }
        capabilities = @{
            windows = @{ max = 1; kinds = @('normal') }
            application = $true
            clipboard = $true
            fs = @{ read = @($inputPath); write = @($out) }
        }
    } | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$project/nsh.json" -Encoding utf8NoBOM

    $src=Get-Content -LiteralPath "$desktop/benchmarks/nsh-tsx/App.tsx" -Raw
    $src=$src.Replace('import { Image, List,','import { List,').Replace('from "./ui/','from "./src/ui/')
    $src=$src.Replace('interface RecordRow {', @'
    import { MemoryProbe } from "phoenix-native";
    import { mediaStats, clearMedia, setMediaBackground, MediaActive } from "./src/ui/media";
    import { ManagedImage as Image } from "./src/ui/ManagedImage";
    const active = signal(true);
    interface RecordRow {
'@)
    $src=$src.Replace('<List testID="timeline"','<MediaActive.Provider value={active}><List testID="timeline"').Replace('</List>','</List></MediaActive.Provider>')
    $config=@{ PHOENIX_INPUT=$inputPath.Replace('\','/'); PHOENIX_RUN=$out.Replace('\','/'); PHOENIX_IDLE_MS='800' }|ConvertTo-Json -Compress
    $src=$src.Replace('const env = process.env;', "const env = $config as Record<string, string>;")
    if ($Policy) { $src = $src.Replace('const items =', "setMediaBackground(false);`nconst items =") }
    $stages = @'
    function startScroll() {
      void exercise().catch(showError);
    }
    async function exercise() {
      const sleep = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds));
      const windowRef = Window.get("main");
      if (!windowRef) throw new Error("Expected the main desktop window");
      const stage = async (name: string, delay = 1750) => {
        const began = Date.now();
        await sleep(delay);
        const readings = [];
        for (let i = 0; i < 3; i++) {
          if (i) await sleep(650);
          readings.push({ name, began, stamp: Date.now(), rows: items().length, maxVisibleIndex, lastOffset, failed,
            visible: windowRef.state()?.visible, ...mediaStats(), ...MemoryProbe.sample() });
        }
        await result(name + ".json", readings);
      };
      const restoreRows = async () => {
        items.set(JSON.parse(await readFile(input + "/notes.json", "utf8")));
      };
      const detachList = () => {
        cleared.set(true);
        list = undefined as unknown as ListRef;
      };
      MemoryProbe.sample();
      await stage("01-ready");
      // Short low-rate steps preserve the same business rows without driving vsync.
      for (let offset = 375; offset <= 15000; offset += 375) {
        list.scrollToOffset({ offset, animated: false });
        await sleep(100);
      }
      await stage("02-loaded");
      active.set(false);
      await stage("03-unbound");
      MemoryProbe.dropEncoded();
      await stage("04-no-encoded");
      MemoryProbe.dropDecoded();
      await stage("05-no-decoded");
      detachList();
      await stage("06-no-list");
      items.set([]);
      await stage("07-no-data");
      await stage("08-idle", 5000);
      await restoreRows();
      await stage("09-data-only");
      items.set([]);
      await stage("10-no-data");
      await restoreRows();
      active.set(true);
      cleared.set(false);
      await stage("11-restored");
      setMediaBackground(true);
      clearMedia();
      await stage("12-background", 2500);
      windowRef.hide();
      await stage("13-hidden", 2500);
      await result("done.json", { maxVisibleIndex, maxOffset, failed, loaded, ...windowBounds });
      Application.quit();
    }

'@
    $src = $src.Substring(0,$src.IndexOf('function startScroll()')) + $stages + $src.Substring($src.IndexOf('async function populate()'))
    $src | Set-Content -LiteralPath "$project/App.tsx" -Encoding utf8NoBOM

    Set-Location $project
    & $cli build --out "$out/bundle" -v *> "$out/bundle.log"
    if ($LASTEXITCODE) { throw "NSH bundle build failed. See $out/bundle.log" }
    if (!(Test-Path "$work/host.exe")) {
        if (!$DiagnosticHost) {
            cargo build -j1 --offline --manifest-path .nsh/rust-describe/windows-host/Cargo.toml *> "$work/build.log"
            if ($LASTEXITCODE) { throw "Diagnostic host build failed. See $work/build.log" }
            $DiagnosticHost = "$env:CARGO_TARGET_DIR/debug/nsh-app-phoenix-native-windows-host.exe"
        }
        Copy-Item -LiteralPath $DiagnosticHost -Destination "$work/host.exe"
    }

    Set-Location $work
    $settings = [Diagnostics.ProcessStartInfo]::new("$work/host.exe")
    $settings.UseShellExecute = $false
    $settings.CreateNoWindow = $true
    $settings.WorkingDirectory = $work
    $settings.RedirectStandardOutput = $true
    $settings.RedirectStandardError = $true
    $settings.Environment['NSH_FPS'] = 'hidden'
    $settings.Environment['PHOENIX_MEMORY_FILE'] = "$out/engine.csv"
    $settings.Environment['PHOENIX_MEDIA_ROOT'] = $inputPath
    $tokens = @(
        '--bundle', "$out/bundle/bundle.nshc", '--app-id', 'cafe.stellasora.camp.phoenix.memory',
        '--data-dir', "$out/data", '--background', '--window-size', '1440x900'
    )
    foreach ($token in $tokens) { $settings.ArgumentList.Add($token) }
    $proc = [Diagnostics.Process]::Start($settings)
    try {
        $stdout = $proc.StandardOutput.ReadToEndAsync()
        $stderr = $proc.StandardError.ReadToEndAsync()
        if (!$proc.WaitForExit(80000)) {
            $proc.Kill()
            $proc.WaitForExit()
            throw "Diagnostic host timed out in $Case"
        }
        $stdout.Result | Set-Content "$out/stdout.log" -Encoding utf8NoBOM
        $stderr.Result | Set-Content "$out/stderr.log" -Encoding utf8NoBOM
        if ($proc.ExitCode -or !(Test-Path "$out/done.json")) {
            throw "Diagnostic host failed, code $($proc.ExitCode). Inspect local logs in $out"
        }
        Get-Content "$out/done.json"
    } finally {
        $proc.Dispose()
    }
}

Push-Location $project
try {
    Invoke-PhoenixMemoryCase 'phoenix' $true
    Invoke-PhoenixMemoryCase 'nsh' $false
    $summary = node "$PSScriptRoot/media-memory.mjs" "$work/phoenix" "$work/nsh"
    if ($LASTEXITCODE) { throw 'Incomplete measurements.' }
    $summary | Set-Content -LiteralPath "$work/memory.csv" -Encoding utf8NoBOM
    Write-Host "$work/memory.csv"
} finally {
    Pop-Location
}
