using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Nexo.WinHelper.Services;

public sealed class WindowTrackerService
{
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("user32.dll")]
    private static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

    [StructLayout(LayoutKind.Sequential)]
    private struct LASTINPUTINFO
    {
        public uint cbSize;
        public uint dwTime;
    }

    public object GetActiveWindow()
    {
        var hwnd = GetForegroundWindow();
        var title = string.Empty;
        var processName = string.Empty;
        var exePath = string.Empty;
        uint pid = 0;

        if (hwnd != IntPtr.Zero)
        {
            var sb = new StringBuilder(512);
            if (GetWindowText(hwnd, sb, sb.Capacity) > 0)
            {
                title = sb.ToString();
            }

            GetWindowThreadProcessId(hwnd, out pid);
            if (pid > 0)
            {
                try
                {
                    using var proc = Process.GetProcessById((int)pid);
                    processName = proc.ProcessName;
                    try
                    {
                        exePath = proc.MainModule?.FileName ?? string.Empty;
                    }
                    catch
                    {
                        // Elevated processes may block MainModule access; processName is sufficient.
                    }
                }
                catch
                {
                    // Process exited between calls.
                }
            }
        }

        return new
        {
            pid,
            processName,
            exePath,
            windowTitle = title,
            idleMs = GetIdleTimeMs(),
            timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
    }

    private static long GetIdleTimeMs()
    {
        var info = new LASTINPUTINFO
        {
            cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>()
        };

        if (!GetLastInputInfo(ref info))
        {
            return 0;
        }

        var tickCount = unchecked((uint)Environment.TickCount);
        var elapsed = unchecked(tickCount - info.dwTime);
        return elapsed;
    }
}
