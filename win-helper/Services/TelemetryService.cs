using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class TelemetryService
{
    private ulong _prevIdle;
    private ulong _prevKernel;
    private ulong _prevUser;
    private bool _hasCpuSample;

    private long _prevNetRx;
    private long _prevNetTx;
    private DateTime _prevNetTime = DateTime.UtcNow;
    private bool _hasNetSample;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemTimes(out FILETIME lpIdleTime, out FILETIME lpKernelTime, out FILETIME lpUserTime);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS lpSystemPowerStatus);

    [StructLayout(LayoutKind.Sequential)]
    private struct FILETIME
    {
        public uint dwLowDateTime;
        public uint dwHighDateTime;
        public ulong ToUInt64() => ((ulong)dwHighDateTime << 32) | dwLowDateTime;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SYSTEM_POWER_STATUS
    {
        public byte ACLineStatus;
        public byte BatteryFlag;
        public byte BatteryLifePercent;
        public byte SystemStatusFlag;
        public int BatteryLifeTime;
        public int BatteryFullLifeTime;
    }

    public TelemetryService()
    {
        // Prime initial CPU and network counters.
        SampleCpuPercent();
        SampleNetworkBytesPerSec();
    }

    public object GetTelemetry()
    {
        var cpuPercent = SampleCpuPercent();
        var (ramPercent, ramUsedGb, ramTotalGb) = SampleMemory();
        var (diskPercent, diskUsedGb, diskTotalGb) = SamplePrimaryDisk();
        var (batteryPercent, isCharging, hasBattery) = SampleBattery();
        var (netDownKbps, netUpKbps) = SampleNetworkBytesPerSec();

        return new
        {
            cpuPercent = Math.Round(cpuPercent, 1),
            ramPercent = Math.Round(ramPercent, 1),
            ramUsedGb = Math.Round(ramUsedGb, 2),
            ramTotalGb = Math.Round(ramTotalGb, 2),
            diskPercent = Math.Round(diskPercent, 1),
            diskUsedGb = Math.Round(diskUsedGb, 1),
            diskTotalGb = Math.Round(diskTotalGb, 1),
            hasBattery,
            batteryPercent,
            isCharging,
            netDownKbps = Math.Round(netDownKbps, 1),
            netUpKbps = Math.Round(netUpKbps, 1),
            hostname = Environment.MachineName,
            uptimeSec = Environment.TickCount64 / 1000,
            timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
    }

    public object GetTopProcesses(int limit = 8)
    {
        var list = new List<(int pid, string name, double memMb)>();
        foreach (var proc in Process.GetProcesses())
        {
            try
            {
                list.Add((proc.Id, proc.ProcessName, Math.Round(proc.WorkingSet64 / (1024.0 * 1024.0), 1)));
            }
            catch
            {
                // Ignore protected system processes.
            }
            finally
            {
                proc.Dispose();
            }
        }

        return list
            .OrderByDescending(p => p.memMb)
            .Take(Math.Clamp(limit, 1, 25))
            .Select(p => new { p.pid, p.name, p.memMb })
            .ToArray();
    }

    private double SampleCpuPercent()
    {
        if (!GetSystemTimes(out var idleFt, out var kernelFt, out var userFt))
        {
            return 0;
        }

        var idle = idleFt.ToUInt64();
        var kernel = kernelFt.ToUInt64();
        var user = userFt.ToUInt64();

        if (!_hasCpuSample)
        {
            _prevIdle = idle;
            _prevKernel = kernel;
            _prevUser = user;
            _hasCpuSample = true;
            return 0;
        }

        var idleDiff = idle - _prevIdle;
        var kernelDiff = kernel - _prevKernel;
        var userDiff = user - _prevUser;

        _prevIdle = idle;
        _prevKernel = kernel;
        _prevUser = user;

        var total = kernelDiff + userDiff;
        if (total == 0) return 0;

        var busy = total > idleDiff ? total - idleDiff : 0;
        return Math.Clamp((double)busy * 100.0 / total, 0, 100);
    }

    private static (double percent, double usedGb, double totalGb) SampleMemory()
    {
        var mem = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        if (!GlobalMemoryStatusEx(ref mem) || mem.ullTotalPhys == 0)
        {
            return (0, 0, 0);
        }

        var totalGb = mem.ullTotalPhys / (1024.0 * 1024.0 * 1024.0);
        var usedGb = (mem.ullTotalPhys - mem.ullAvailPhys) / (1024.0 * 1024.0 * 1024.0);
        var pct = (usedGb / totalGb) * 100.0;
        return (pct, usedGb, totalGb);
    }

    private static (double percent, double usedGb, double totalGb) SamplePrimaryDisk()
    {
        try
        {
            var sysRoot = Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\";
            var drive = new DriveInfo(sysRoot);
            if (!drive.IsReady || drive.TotalSize == 0) return (0, 0, 0);
            var totalGb = drive.TotalSize / (1024.0 * 1024.0 * 1024.0);
            var usedGb = (drive.TotalSize - drive.AvailableFreeSpace) / (1024.0 * 1024.0 * 1024.0);
            return ((usedGb / totalGb) * 100.0, usedGb, totalGb);
        }
        catch
        {
            return (0, 0, 0);
        }
    }

    private static (int percent, bool isCharging, bool hasBattery) SampleBattery()
    {
        if (!GetSystemPowerStatus(out var status))
        {
            return (100, true, false);
        }

        var hasBattery = (status.BatteryFlag & 128) == 0 && status.BatteryLifePercent <= 100;
        var pct = hasBattery ? (int)status.BatteryLifePercent : 100;
        var charging = status.ACLineStatus == 1;
        return (pct, charging, hasBattery);
    }

    private (double downKbps, double upKbps) SampleNetworkBytesPerSec()
    {
        long totalRx = 0;
        long totalTx = 0;
        try
        {
            foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (nic.OperationalStatus != OperationalStatus.Up ||
                    nic.NetworkInterfaceType == NetworkInterfaceType.Loopback)
                {
                    continue;
                }

                var stats = nic.GetIPv4Statistics();
                totalRx += stats.BytesReceived;
                totalTx += stats.BytesSent;
            }
        }
        catch
        {
            return (0, 0);
        }

        var now = DateTime.UtcNow;
        if (!_hasNetSample)
        {
            _prevNetRx = totalRx;
            _prevNetTx = totalTx;
            _prevNetTime = now;
            _hasNetSample = true;
            return (0, 0);
        }

        var dt = Math.Max(0.2, (now - _prevNetTime).TotalSeconds);
        var rxRate = Math.Max(0, totalRx - _prevNetRx) / dt / 1024.0;
        var txRate = Math.Max(0, totalTx - _prevNetTx) / dt / 1024.0;

        _prevNetRx = totalRx;
        _prevNetTx = totalTx;
        _prevNetTime = now;

        return (rxRate, txRate);
    }
}
