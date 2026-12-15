// SPDX-License-Identifier: Apache-2.0
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

namespace Phoenix.Bench {
    // PDH returns one instance per process, adapter and engine. Match the PID
    // including the trailing delimiter, even when other apps are also rendering.
    public sealed class Counters : IDisposable {
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
        private static extern uint PdhOpenQueryW(string source, IntPtr data, out IntPtr handle);
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
        private static extern uint PdhAddEnglishCounterW(IntPtr query, string path, IntPtr data, out IntPtr counter);
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
        private static extern uint PdhGetFormattedCounterArrayW(IntPtr counter, uint format, ref uint bytes, out uint count, IntPtr data);
        [DllImport("pdh.dll")]
        private static extern uint PdhCollectQueryData(IntPtr query);
        [DllImport("pdh.dll")]
        private static extern uint PdhCloseQuery(IntPtr query);

        [StructLayout(LayoutKind.Sequential)]
        private struct Memory {
            public uint cb, faults;
            public ulong peak, working, peakPaged, paged, peakNonpaged, nonpaged;
            public ulong pagefile, peakPagefile, committed, privateWorking, sharedCommit;
        }
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool K32GetProcessMemoryInfo(IntPtr process, ref Memory data, uint size);
        [DllImport("user32.dll")]
        private static extern uint GetGuiResources(IntPtr process, uint type);
        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr window, out Rect rect);
        [StructLayout(LayoutKind.Sequential)]
        private struct Rect { public int left, top, right, bottom; }
        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr hwnd);
        [DllImport("user32.dll")]
        private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

        private IntPtr query;
        private readonly IntPtr engine, dedicated, shared;
        private IntPtr buffer;
        private uint capacity;
        private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
        private const uint MoreData = 0x800007D2;
        private const uint FormatDouble = 0x00000200;
        private const double MiB = 1048576;
        private double lastSeconds, lastCpu;

        private IntPtr Add(string path) {
            uint status = PdhAddEnglishCounterW(query, path, IntPtr.Zero, out IntPtr counter);
            if (status != 0) throw new InvalidOperationException("PDH " + path + " " + status.ToString("X"));
            return counter;
        }

        public Counters() {
            if (IntPtr.Size != 8) throw new PlatformNotSupportedException("Requires Windows x64.");
            if (PdhOpenQueryW(null, IntPtr.Zero, out query) != 0) throw new InvalidOperationException("PDH open");
            dedicated = Add(@"\GPU Process Memory(*)\Dedicated Usage");
            shared = Add(@"\GPU Process Memory(*)\Shared Usage");
            engine = Add(@"\GPU Engine(*)\Utilization Percentage");
            PdhCollectQueryData(query);
        }

        private double Read(IntPtr counter, string prefix, bool maximum) {
            uint bytes = capacity;
            uint status = PdhGetFormattedCounterArrayW(counter, FormatDouble, ref bytes, out uint count, buffer);
            if (status == MoreData) {
                capacity = bytes + 4096;
                buffer = buffer == IntPtr.Zero ? Marshal.AllocHGlobal((int)capacity) :
                    Marshal.ReAllocHGlobal(buffer, (IntPtr)capacity);
                bytes = capacity;
                status = PdhGetFormattedCounterArrayW(counter, FormatDouble, ref bytes, out count, buffer);
            }
            if (status != 0) return double.NaN;
            double output = 0;
            bool matched = false;
            for (int i = 0; i < count; i++) {
                IntPtr item = buffer + i * 24; // wchar_t*, CStatus plus padding, PDH_FMT_DOUBLE
                if ((uint)Marshal.ReadInt32(item, 8) > 1) continue;
                IntPtr name = Marshal.ReadIntPtr(item);
                int p = 0;
                while (p < prefix.Length && Marshal.ReadInt16(name, 2 * p) == prefix[p]) p++;
                if (p != prefix.Length) continue;
                double value = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(item, 16));
                output = maximum ? Math.Max(output, value) : output + value;
                matched = true;
            }
            return matched ? output : double.NaN;
        }

        public static int[] Geometry(IntPtr window) {
            IntPtr previous = SetThreadDpiAwarenessContext((IntPtr)(-4));
            try {
                if (window == IntPtr.Zero || !GetClientRect(window, out Rect rect)) return Array.Empty<int>();
                return new[] { rect.right, rect.bottom, (int)GetDpiForWindow(window) };
            } finally { SetThreadDpiAwarenessContext(previous); }
        }

        private static string F(double value) => double.IsFinite(value) ? value.ToString("F4", Invariant) : "";

        public const string Header = "elapsed_ms,unix_ms,private_mb,working_mb,private_working_mb,peak_working_mb,cpu_core_pct,gpu_pct,gpu_dedicated_mb,gpu_shared_mb,handles,gdi,user";
        public string Sample(Process process, Stopwatch clock) {
            process.Refresh();
            IntPtr handle = process.Handle;
            var data = new Memory { cb = (uint)Marshal.SizeOf<Memory>() };
            if (!K32GetProcessMemoryInfo(handle, ref data, data.cb))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            double seconds = clock.Elapsed.TotalSeconds;
            long utc = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            double used = process.TotalProcessorTime.TotalSeconds;
            double percent = (used - lastCpu) / Math.Max(seconds - lastSeconds, 0.001) * 100;
            lastCpu = used;
            lastSeconds = seconds;
            int handles = process.HandleCount;
            uint gdi = GetGuiResources(handle, 0), user = GetGuiResources(handle, 1);
            uint status = PdhCollectQueryData(query);
            string prefix = "pid_" + process.Id + "_";
            double gpu = status == 0 ? Read(engine, prefix, true) : double.NaN;
            double ded = status == 0 ? Read(dedicated, prefix, false) : double.NaN;
            double sh = status == 0 ? Read(shared, prefix, false) : double.NaN;
            return string.Join(",", F(seconds * 1000), utc, F(data.committed / MiB), F(data.working / MiB),
                F(data.privateWorking / MiB), F(data.peak / MiB), F(percent), F(gpu), F(ded / MiB), F(sh / MiB),
                handles, gdi, user);
        }

        public void Dispose() {
            if (query != IntPtr.Zero) PdhCloseQuery(query);
            if (buffer != IntPtr.Zero) Marshal.FreeHGlobal(buffer);
            query = buffer = IntPtr.Zero;
        }
    }
}
