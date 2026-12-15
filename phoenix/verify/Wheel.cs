// SPDX-License-Identifier: Apache-2.0
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace Phoenix.Bench {
    // The endurance client owns the only recipient. No input goes to the
    // desktop, cursor, foreground window or any selected user application.
    public sealed class Wheel : IDisposable {
        [StructLayout(LayoutKind.Sequential)]
        private struct Point { public int x, y; }
        [StructLayout(LayoutKind.Sequential)]
        private struct Rect { public int left, top, right, bottom; }
        [DllImport("kernel32.dll")]
        private static extern uint SetThreadExecutionState(uint flags);
        private const uint Continuous = 0x80000000, SystemRequired = 1, DisplayRequired = 2;
        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr hwnd, out Rect bounds);
        [DllImport("user32.dll")]
        private static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")]
        private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
        [DllImport("user32.dll")]
        private static extern bool SystemParametersInfoW(uint action, uint param, out uint lines, uint flags);
        [DllImport("user32.dll")]
        private static extern bool PostMessageW(IntPtr hwnd, uint msg, UIntPtr wParam, IntPtr lParam);

        private readonly CancellationTokenSource stop = new CancellationTokenSource();
        private readonly Task worker;
        public long Events { get; private set; }
        public uint Lines { get; private set; }
        public bool Failed => worker.IsFaulted;
        // A native window opened with the display off can deliver its only
        // initial visibility event before the application has resumed.
        public static void PrepareDisplay() {
            if (SetThreadExecutionState(SystemRequired | DisplayRequired) == 0)
                throw new Exception("Cannot reset the idle timer for the visible run");
        }
        public Wheel(Process app, string directory) : this(app, directory, false) {}
        public Wheel(Process app, string directory, bool fast) {
            if (app.ProcessName != "Phoenix Endurance" || !Path.GetFileName(directory).StartsWith("endurance-")) {
                throw new ArgumentException("Expected an isolated Phoenix endurance client.");
            }
            worker = Task.Factory.StartNew(() => {
                // The OS request belongs to this test thread only. Release the
                // display after the visible run, including hide and restore.
                if (SetThreadExecutionState(Continuous | SystemRequired | DisplayRequired) == 0)
                    throw new Exception("Cannot keep the display available for the wheel test");
                try {
                    Run(app.Id, directory, fast ? 2.30 : 1.15);
                    var restored = Path.Combine(directory, "visible-complete");
                    while (!File.Exists(restored)) if (stop.Token.WaitHandle.WaitOne(200)) return;
                    SetThreadExecutionState(Continuous | SystemRequired);
                    stop.Token.WaitHandle.WaitOne();
                } finally { SetThreadExecutionState(Continuous); }
            }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        }
        private void Run(int id, string directory, double pointsPerMs) {
            var start = Path.Combine(directory, "scroll-start");
            var end = Path.Combine(directory, "scroll-end");
            var pause = Path.Combine(directory, "scroll-paused");
            while (!File.Exists(start)) if (stop.Token.WaitHandle.WaitOne(50)) return;
            using var app = Process.GetProcessById(id);
            IntPtr hwnd = app.MainWindowHandle;
            if (hwnd == IntPtr.Zero || app.ProcessName != "Phoenix Endurance") throw new Exception("No workload window");
            var oldContext = SetThreadDpiAwarenessContext((IntPtr)(-4));
            try {
                if (!SystemParametersInfoW(0x0068, 0, out uint lines, 0) || lines == 0 || lines > 100) {
                    throw new Exception("A line scrolling mouse setting is required.");
                }
                Lines = lines;
                var watch = Stopwatch.StartNew();
                double previous = 0, residual = 0;
                while (!stop.Token.WaitHandle.WaitOne(10) && !File.Exists(end)) {
                    if (app.HasExited || GetWindowThreadProcessId(hwnd, out uint pid) == 0 || pid != id ||
                        !GetClientRect(hwnd, out Rect bounds)) throw new Exception("Workload window closed");
                    if (IsIconic(hwnd) || File.Exists(pause)) {
                        previous = watch.Elapsed.TotalMilliseconds;
                        continue;
                    }
                    var p = new Point { x = bounds.right / 2, y = bounds.bottom / 2 };
                    if (!ClientToScreen(hwnd, ref p)) throw new Exception("No workload position");
                    double now = watch.Elapsed.TotalMilliseconds;
                    // High resolution wheel fractions. Native NSH maps each notch
                    // to the system's line count at 16 logical points per line.
                    residual += pointsPerMs * Math.Min(now - previous, 50) * 120 / (lines * 16);
                    previous = now;
                    var ticks = (int)residual;
                    if (ticks <= 0) continue;
                    residual -= ticks;
                    int pos = ((p.y & 0xffff) << 16) | (p.x & 0xffff);
                    if (!PostMessageW(hwnd, 0x020A, new UIntPtr(unchecked((uint)(-ticks << 16))), new IntPtr(pos))) {
                        throw new Exception("Local wheel message refused");
                    }
                    Events++;
                }
            } finally { SetThreadDpiAwarenessContext(oldContext); }
        }
        public void Dispose() {
            stop.Cancel();
            try { worker.GetAwaiter().GetResult(); }
            finally { stop.Dispose(); }
        }
    }
}
