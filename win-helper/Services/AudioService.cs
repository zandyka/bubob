using System.Diagnostics;
using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;

namespace Nexo.WinHelper.Services;

[ComImport]
[Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
internal class PolicyConfigClientCom { }

[Guid("F8679F50-850A-41CF-9C72-430F290290C8")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IPolicyConfig
{
    int GetMixFormat(string pszDeviceName, IntPtr ppFormat);
    int GetDeviceFormat(string pszDeviceName, bool bDefault, IntPtr ppFormat);
    int ResetDeviceFormat(string pszDeviceName);
    int SetDeviceFormat(string pszDeviceName, IntPtr pEndpointFormat, IntPtr mixFormat);
    int GetProcessingPeriod(string pszDeviceName, bool bDefault, IntPtr pmftDefaultPeriod, IntPtr pmftMinimumPeriod);
    int SetProcessingPeriod(string pszDeviceName, IntPtr pmftPeriod);
    int GetShareMode(string pszDeviceName, IntPtr pMode);
    int SetShareMode(string pszDeviceName, IntPtr mode);
    int GetPropertyValue(string pszDeviceName, bool bFxStore, IntPtr key, IntPtr pv);
    int SetPropertyValue(string pszDeviceName, bool bFxStore, IntPtr key, IntPtr pv);
    int SetDefaultEndpoint(string pszDeviceName, Role role);
    int SetEndpointVisibility(string pszDeviceName, bool bVisible);
}

public sealed class AudioService
{
    // Peak meter for the notch equalizer: polled ~10x/s while music plays, so the
    // device is cached and refreshed every few seconds (or when it fails) instead of
    // creating a COM enumerator on every call.
    private readonly object _peakLock = new();
    private MMDeviceEnumerator? _peakEnumerator;
    private MMDevice? _peakDevice;
    private long _peakDeviceAt;

    public object GetPeak()
    {
        lock (_peakLock)
        {
            try
            {
                var now = Environment.TickCount64;
                if (_peakDevice == null || now - _peakDeviceAt > 5000)
                {
                    _peakDevice?.Dispose();
                    _peakEnumerator ??= new MMDeviceEnumerator();
                    _peakDevice = _peakEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                    _peakDeviceAt = now;
                }
                var meter = _peakDevice.AudioMeterInformation;
                var master = meter.MasterPeakValue;
                var left = master;
                var right = master;
                var channels = meter.PeakValues.Count;
                if (channels >= 2)
                {
                    left = meter.PeakValues[0];
                    right = meter.PeakValues[1];
                }
                return new { ok = true, peak = master, left, right };
            }
            catch
            {
                _peakDevice?.Dispose();
                _peakDevice = null;
                return new { ok = false, peak = 0f, left = 0f, right = 0f };
            }
        }
    }

    public object GetAudioState(bool includeApps = true)
    {
        using var enumerator = new MMDeviceEnumerator();
        MMDevice? device = null;
        try
        {
            device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
        }
        catch
        {
            return new
            {
                available = false,
                masterVolume = 0,
                masterMuted = false,
                deviceName = "No Audio Device",
                apps = Array.Empty<object>()
            };
        }

        using (device)
        {
            var masterVol = (int)Math.Round(device.AudioEndpointVolume.MasterVolumeLevelScalar * 100f);
            var masterMuted = device.AudioEndpointVolume.Mute;
            var sessions = new List<object>();
            var seenPids = new HashSet<int>();

            if (includeApps)
            try
            {
                var sessionManager = device.AudioSessionManager;
                var sessionList = sessionManager.Sessions;
                for (int i = 0; i < sessionList.Count; i++)
                {
                    var session = sessionList[i];
                    if (session.State == AudioSessionState.AudioSessionStateExpired)
                    {
                        continue;
                    }

                    var pid = (int)session.GetProcessID;
                    if (pid <= 0 || !seenPids.Add(pid))
                    {
                        continue;
                    }

                    var processName = "App";
                    var displayName = session.DisplayName ?? string.Empty;
                    try
                    {
                        using var proc = Process.GetProcessById(pid);
                        processName = proc.ProcessName;
                        if (string.IsNullOrWhiteSpace(displayName) || displayName.StartsWith("@"))
                        {
                            displayName = string.IsNullOrWhiteSpace(proc.MainWindowTitle)
                                ? FormatProcessName(processName)
                                : proc.MainWindowTitle;
                        }
                    }
                    catch
                    {
                        if (string.IsNullOrWhiteSpace(displayName))
                        {
                            displayName = $"PID {pid}";
                        }
                    }

                    var appVol = (int)Math.Round(session.SimpleAudioVolume.Volume * 100f);
                    var appMuted = session.SimpleAudioVolume.Mute;

                    sessions.Add(new
                    {
                        pid,
                        processName,
                        displayName,
                        volume = Math.Clamp(appVol, 0, 100),
                        muted = appMuted,
                        active = session.State == AudioSessionState.AudioSessionStateActive
                    });
                }
            }
            catch
            {
                // Return master audio even if session enumeration fails.
            }

            return new
            {
                available = true,
                masterVolume = Math.Clamp(masterVol, 0, 100),
                masterMuted,
                deviceName = device.FriendlyName,
                apps = sessions
            };
        }
    }

    public object GetDevices()
    {
        using var enumerator = new MMDeviceEnumerator();
        string? defaultRenderId = null;
        string? defaultCaptureId = null;

        try { using var d = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia); defaultRenderId = d.ID; } catch { }
        try { using var d = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Communications); defaultCaptureId = d.ID; } catch { }
        if (defaultCaptureId is null)
        {
            try { using var d = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia); defaultCaptureId = d.ID; } catch { }
        }

        var outputs = new List<object>();
        var inputs = new List<object>();

        try
        {
            foreach (var dev in enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
            {
                using (dev)
                {
                    outputs.Add(new
                    {
                        id = dev.ID,
                        name = dev.FriendlyName,
                        isDefault = dev.ID == defaultRenderId,
                        flow = "output"
                    });
                }
            }
        }
        catch { }

        try
        {
            foreach (var dev in enumerator.EnumerateAudioEndPoints(DataFlow.Capture, DeviceState.Active))
            {
                using (dev)
                {
                    inputs.Add(new
                    {
                        id = dev.ID,
                        name = dev.FriendlyName,
                        isDefault = dev.ID == defaultCaptureId,
                        flow = "input"
                    });
                }
            }
        }
        catch { }

        return new { outputs, inputs };
    }

    public object SetDefaultDevice(string deviceId)
    {
        if (string.IsNullOrWhiteSpace(deviceId))
        {
            throw new ArgumentException("Device ID is required");
        }

        var policy = (IPolicyConfig)new PolicyConfigClientCom();
        policy.SetDefaultEndpoint(deviceId, Role.Console);
        policy.SetDefaultEndpoint(deviceId, Role.Multimedia);
        policy.SetDefaultEndpoint(deviceId, Role.Communications);

        return new
        {
            ok = true,
            devices = GetDevices(),
            audio = GetAudioState()
        };
    }

    public object GetMicState()
    {
        using var enumerator = new MMDeviceEnumerator();
        MMDevice? mic = null;
        try
        {
            mic = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Communications);
        }
        catch
        {
            try { mic = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia); } catch { }
        }

        if (mic is null)
        {
            return new
            {
                available = false,
                muted = false,
                volume = 0,
                deviceName = "No Microphone",
                inUse = false,
                activeApps = Array.Empty<string>()
            };
        }

        using (mic)
        {
            var muted = mic.AudioEndpointVolume.Mute;
            var vol = (int)Math.Round(mic.AudioEndpointVolume.MasterVolumeLevelScalar * 100f);
            var activeApps = new List<string>();
            try
            {
                var sessions = mic.AudioSessionManager.Sessions;
                for (int i = 0; i < sessions.Count; i++)
                {
                    var s = sessions[i];
                    if (s.State != AudioSessionState.AudioSessionStateActive) continue;
                    var pid = (int)s.GetProcessID;
                    if (pid <= 0) continue;
                    try
                    {
                        using var p = Process.GetProcessById(pid);
                        var friendly = FormatProcessName(p.ProcessName);
                        if (!activeApps.Contains(friendly)) activeApps.Add(friendly);
                    }
                    catch { }
                }
            }
            catch { }

            return new
            {
                available = true,
                muted,
                volume = Math.Clamp(vol, 0, 100),
                deviceName = mic.FriendlyName,
                inUse = activeApps.Count > 0,
                activeApps
            };
        }
    }

    public object SetMicState(bool? muted, int? volume, bool toggle = false)
    {
        using var enumerator = new MMDeviceEnumerator();
        MMDevice? mic = null;
        try { mic = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Communications); }
        catch { mic = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia); }

        using (mic)
        {
            if (toggle)
            {
                mic.AudioEndpointVolume.Mute = !mic.AudioEndpointVolume.Mute;
            }
            else if (muted.HasValue)
            {
                mic.AudioEndpointVolume.Mute = muted.Value;
            }

            if (volume.HasValue)
            {
                mic.AudioEndpointVolume.MasterVolumeLevelScalar = Math.Clamp(volume.Value, 0, 100) / 100f;
            }
        }

        return GetMicState();
    }

    public object SetMasterVolume(int? volume, bool? muted)
    {
        using var enumerator = new MMDeviceEnumerator();
        using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);

        if (volume.HasValue)
        {
            var clamped = Math.Clamp(volume.Value, 0, 100);
            device.AudioEndpointVolume.MasterVolumeLevelScalar = clamped / 100f;
            if (clamped > 0 && muted is null && device.AudioEndpointVolume.Mute)
            {
                device.AudioEndpointVolume.Mute = false;
            }
        }

        if (muted.HasValue)
        {
            device.AudioEndpointVolume.Mute = muted.Value;
        }

        return GetAudioState();
    }

    public object SetAppVolume(int pid, int? volume, bool? muted)
    {
        using var enumerator = new MMDeviceEnumerator();
        using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);

        var sessions = device.AudioSessionManager.Sessions;
        var updated = false;

        for (int i = 0; i < sessions.Count; i++)
        {
            var session = sessions[i];
            if ((int)session.GetProcessID != pid)
            {
                continue;
            }

            if (volume.HasValue)
            {
                session.SimpleAudioVolume.Volume = Math.Clamp(volume.Value, 0, 100) / 100f;
            }

            if (muted.HasValue)
            {
                session.SimpleAudioVolume.Mute = muted.Value;
            }

            updated = true;
        }

        return new
        {
            updated,
            state = GetAudioState()
        };
    }

    private static string FormatProcessName(string name)
    {
        if (string.IsNullOrWhiteSpace(name)) return "App";
        return char.ToUpperInvariant(name[0]) + name[1..];
    }
}
