using System.Management;
using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class DisplayService
{
    [DllImport("user32.dll")]
    private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);

    private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct PHYSICAL_MONITOR
    {
        public IntPtr hPhysicalMonitor;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string szPhysicalMonitorDescription;
    }

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint pdwNumberOfPhysicalMonitors);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint dwPhysicalMonitorArraySize, [Out] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool DestroyPhysicalMonitors(uint dwPhysicalMonitorArraySize, [In] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool GetMonitorBrightness(IntPtr hMonitor, out uint pdwMinimumBrightness, out uint pdwCurrentBrightness, out uint pdwMaximumBrightness);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool SetMonitorBrightness(IntPtr hMonitor, uint dwNewBrightness);

    public object GetBrightness()
    {
        // Try WMI first (standard for laptops / internal displays).
        try
        {
            using var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT CurrentBrightness FROM WmiMonitorBrightness");
            foreach (ManagementObject obj in searcher.Get())
            {
                var current = Convert.ToInt32(obj["CurrentBrightness"]);
                return new { supported = true, method = "wmi", brightness = Math.Clamp(current, 0, 100) };
            }
        }
        catch
        {
            // Fall through to DDC/CI.
        }

        // Fallback to DDC/CI for external monitors.
        var ddc = TryGetDdcBrightness();
        if (ddc.HasValue)
        {
            return new { supported = true, method = "ddc", brightness = ddc.Value };
        }

        return new { supported = false, method = "none", brightness = 100 };
    }

    public object SetBrightness(int level)
    {
        var clamped = Math.Clamp(level, 0, 100);

        // Try WMI first.
        try
        {
            using var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT * FROM WmiMonitorBrightnessMethods");
            foreach (ManagementObject obj in searcher.Get())
            {
                obj.InvokeMethod("WmiSetBrightness", new object[] { 1u, (byte)clamped });
                return new { supported = true, method = "wmi", brightness = clamped };
            }
        }
        catch
        {
            // Fall through to DDC/CI.
        }

        if (TrySetDdcBrightness(clamped))
        {
            return new { supported = true, method = "ddc", brightness = clamped };
        }

        return new { supported = false, method = "none", brightness = clamped };
    }

    private static int? TryGetDdcBrightness()
    {
        int? result = null;
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMonitor, IntPtr _, ref RECT _, IntPtr _) =>
        {
            if (result.HasValue) return false;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMonitor, out var count) || count == 0) return true;

            var monitors = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hMonitor, count, monitors)) return true;

            try
            {
                foreach (var m in monitors)
                {
                    if (GetMonitorBrightness(m.hPhysicalMonitor, out var min, out var cur, out var max) && max > min)
                    {
                        var pct = (int)Math.Round(((double)(cur - min) / (max - min)) * 100.0);
                        result = Math.Clamp(pct, 0, 100);
                        break;
                    }
                }
            }
            finally
            {
                DestroyPhysicalMonitors(count, monitors);
            }

            return !result.HasValue;
        }, IntPtr.Zero);

        return result;
    }

    private static bool TrySetDdcBrightness(int percent)
    {
        var anyUpdated = false;
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMonitor, IntPtr _, ref RECT _, IntPtr _) =>
        {
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMonitor, out var count) || count == 0) return true;

            var monitors = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hMonitor, count, monitors)) return true;

            try
            {
                foreach (var m in monitors)
                {
                    if (GetMonitorBrightness(m.hPhysicalMonitor, out var min, out _, out var max) && max > min)
                    {
                        var target = (uint)Math.Round(min + (max - min) * (percent / 100.0));
                        if (SetMonitorBrightness(m.hPhysicalMonitor, target))
                        {
                            anyUpdated = true;
                        }
                    }
                }
            }
            finally
            {
                DestroyPhysicalMonitors(count, monitors);
            }

            return true;
        }, IntPtr.Zero);

        return anyUpdated;
    }
}
