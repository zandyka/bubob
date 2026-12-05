using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class PowerService
{
    private const int HWND_BROADCAST = 0xFFFF;
    private const int WM_SYSCOMMAND = 0x0112;
    private const int SC_MONITORPOWER = 0xF170;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool LockWorkStation();

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

    [DllImport("powrprof.dll", SetLastError = true)]
    private static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint SetThreadExecutionState(uint esFlags);

    private const uint ES_DISPLAY_REQUIRED = 0x00000002;
    private const uint ES_SYSTEM_REQUIRED = 0x00000001;

    public object Execute(string action)
    {
        switch (action.ToLowerInvariant())
        {
            case "lock":
                LockWorkStation();
                return new { ok = true, action = "lock" };

            case "screen_off":
                // 2 = display off
                SendMessage(new IntPtr(HWND_BROADCAST), WM_SYSCOMMAND, new IntPtr(SC_MONITORPOWER), new IntPtr(2));
                return new { ok = true, action = "screen_off" };

            case "wake_screen":
                // -1 = display on + keep display awake briefly
                SetThreadExecutionState(ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
                SendMessage(new IntPtr(HWND_BROADCAST), WM_SYSCOMMAND, new IntPtr(SC_MONITORPOWER), new IntPtr(-1));
                return new { ok = true, action = "wake_screen" };

            case "sleep":
                SetSuspendState(false, false, false);
                return new { ok = true, action = "sleep" };

            case "hibernate":
                SetSuspendState(true, false, false);
                return new { ok = true, action = "hibernate" };

            case "shutdown":
                Process.Start(new ProcessStartInfo("shutdown.exe", "/s /t 0")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                });
                return new { ok = true, action = "shutdown" };

            case "restart":
                Process.Start(new ProcessStartInfo("shutdown.exe", "/r /t 0")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                });
                return new { ok = true, action = "restart" };

            default:
                throw new ArgumentException($"Unknown power action: {action}");
        }
    }
}
