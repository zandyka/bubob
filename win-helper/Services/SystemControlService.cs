using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class SystemControlService
{
    private static readonly Guid BalancedGuid = new("381b4222-f694-41f0-9685-ff5bb260df2e");
    private static readonly Guid HighPerfGuid = new("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c");
    private static readonly Guid PowerSaverGuid = new("a1841308-3541-4fab-bc81-f71556f20b4a");

    private string _cachedPowerMode = "balanced";
    private long _powerModeCachedAtMs;
    private bool _cachedObsRunning;
    private long _obsCachedAtMs;

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int nIndex);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    public object GetQuickState()
    {
        var powerMode = ReadActivePowerMode();
        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if (nowMs - _obsCachedAtMs > 15_000)
        {
            _cachedObsRunning = IsProcessRunning("obs64") || IsProcessRunning("obs32");
            _obsCachedAtMs = nowMs;
        }
        var obsRunning = _cachedObsRunning;
        var (fullscreenApp, isFullscreen) = DetectFullscreenApp();
        var nightLight = IsNightLightEnabled();

        return new
        {
            powerMode,
            nightLight,
            obsRunning,
            isFullscreen,
            fullscreenApp,
            timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
    }

    public object SetPowerMode(string mode)
    {
        var guid = mode.ToLowerInvariant() switch
        {
            "high_performance" or "performance" => HighPerfGuid,
            "power_saver" or "saver" => PowerSaverGuid,
            _ => BalancedGuid
        };

        try
        {
            using var proc = Process.Start(new ProcessStartInfo
            {
                FileName = "powercfg.exe",
                Arguments = $"/setactive {guid}",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            });
            proc?.WaitForExit(2500);
        }
        catch
        {
            // Some Modern Standby laptops restrict legacy power schemes; return current status gracefully.
        }

        _powerModeCachedAtMs = 0;
        return new { ok = true, powerMode = ReadActivePowerMode() };
    }

    public object OpenSettingsUri(string uri)
    {
        var allowedPrefixes = new[]
        {
            "ms-settings:",
            "ms-screenclip:",
            "ms-actioncenter:"
        };

        if (!allowedPrefixes.Any(p => uri.StartsWith(p, StringComparison.OrdinalIgnoreCase)))
        {
            throw new ArgumentException($"Unsupported Windows URI: {uri}");
        }

        Process.Start(new ProcessStartInfo
        {
            FileName = uri,
            UseShellExecute = true
        });
        return new { ok = true, uri };
    }

    private string ReadActivePowerMode()
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if (_powerModeCachedAtMs > 0 && now - _powerModeCachedAtMs < 60_000)
        {
            return _cachedPowerMode;
        }

        try
        {
            using var proc = Process.Start(new ProcessStartInfo
            {
                FileName = "powercfg.exe",
                Arguments = "/getactivescheme",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true
            });
            if (proc is null) return _cachedPowerMode;
            var output = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(1500);
            var lower = output.ToLowerInvariant();
            if (lower.Contains(HighPerfGuid.ToString()) || lower.Contains("high performance") || lower.Contains("ultimate"))
                _cachedPowerMode = "high_performance";
            else if (lower.Contains(PowerSaverGuid.ToString()) || lower.Contains("power saver"))
                _cachedPowerMode = "power_saver";
            else
                _cachedPowerMode = "balanced";
            _powerModeCachedAtMs = now;
            return _cachedPowerMode;
        }
        catch
        {
            return _cachedPowerMode;
        }
    }

    private static bool IsProcessRunning(string name)
    {
        try
        {
            return Process.GetProcessesByName(name).Length > 0;
        }
        catch
        {
            return false;
        }
    }

    private static (string? appName, bool isFullscreen) DetectFullscreenApp()
    {
        try
        {
            var hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return (null, false);
            if (!GetWindowRect(hwnd, out var rect)) return (null, false);

            int screenW = GetSystemMetrics(0);
            int screenH = GetSystemMetrics(1);
            int winW = rect.Right - rect.Left;
            int winH = rect.Bottom - rect.Top;

            if (winW >= screenW && winH >= screenH)
            {
                GetWindowThreadProcessId(hwnd, out var pid);
                using var proc = Process.GetProcessById((int)pid);
                var name = proc.ProcessName;
                if (name.Equals("explorer", StringComparison.OrdinalIgnoreCase) ||
                    name.Equals("ShellExperienceHost", StringComparison.OrdinalIgnoreCase))
                {
                    return (null, false);
                }
                return (name, true);
            }
        }
        catch { }
        return (null, false);
    }

    private static bool IsNightLightEnabled()
    {
        try
        {
            using var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate");
            if (key?.GetValue("Data") is byte[] data && data.Length > 24)
            {
                return data[18] == 0x15;
            }
        }
        catch { }
        return false;
    }
}
