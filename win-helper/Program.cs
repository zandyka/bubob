using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Nexo.WinHelper.Services;

namespace Nexo.WinHelper;

public static class Program
{
    private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new(-4);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public static async Task Main()
    {
        Console.InputEncoding = Encoding.UTF8;
        Console.OutputEncoding = Encoding.UTF8;
        try { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); } catch { }

        var windowTracker = new WindowTrackerService();
        var audio = new AudioService();
        var display = new DisplayService();
        var input = new InputService();
        var power = new PowerService();
        var screenshot = new ScreenshotService();
        var telemetry = new TelemetryService();
        var mediaSession = new MediaSessionService();
        var capture = new CaptureService();
        var systemCtrl = new SystemControlService();
        using var voicePlayback = new VoicePlaybackService();

        var writeLock = new object();

        void WriteResponse(string id, bool ok, object? result, string? error = null)
        {
            var payload = JsonSerializer.Serialize(new { id, ok, result, error }, JsonOptions);
            lock (writeLock)
            {
                Console.WriteLine(payload);
                Console.Out.Flush();
            }
        }

        async Task HandleSlowRequestAsync(string rawLine)
        {
            string id = string.Empty;
            try
            {
                using var doc = JsonDocument.Parse(rawLine);
                var root = doc.RootElement;
                id = root.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? string.Empty : string.Empty;
                var method = root.GetProperty("method").GetString() ?? string.Empty;
                var hasParams = root.TryGetProperty("params", out var p);

                object? result = method switch
                {
                    "window.active" => windowTracker.GetActiveWindow(),
                    "telemetry.get" => telemetry.GetTelemetry(),
                    "telemetry.processes" => telemetry.GetTopProcesses(GetInt(p, hasParams, "limit", 8)),
                    "audio.get" => audio.GetAudioState(GetBool(p, hasParams, "includeApps", true)),
                    "audio.peak" => audio.GetPeak(),
                    "audio.devices" => audio.GetDevices(),
                    "audio.device.set" => audio.SetDefaultDevice(GetString(p, hasParams, "deviceId", string.Empty)),
                    "audio.mic.get" => audio.GetMicState(),
                    "audio.mic.set" => audio.SetMicState(
                        GetNullableBool(p, hasParams, "muted"),
                        GetNullableInt(p, hasParams, "volume"),
                        GetBool(p, hasParams, "toggle", false)),
                    "audio.master" => audio.SetMasterVolume(
                        GetNullableInt(p, hasParams, "volume"),
                        GetNullableBool(p, hasParams, "muted")),
                    "audio.app" => audio.SetAppVolume(
                        GetInt(p, hasParams, "pid", 0),
                        GetNullableInt(p, hasParams, "volume"),
                        GetNullableBool(p, hasParams, "muted")),
                    "brightness.get" => display.GetBrightness(),
                    "brightness.set" => display.SetBrightness(GetInt(p, hasParams, "brightness", 70)),
                    "media.nowplaying" => await mediaSession.GetNowPlayingAsync(),
                    "media.control" => await mediaSession.ControlSessionAsync(GetString(p, hasParams, "action", "play_pause")),
                    "power.execute" => power.Execute(GetString(p, hasParams, "action", string.Empty)),
                    "screenshot.capture" => screenshot.Capture(
                        GetInt(p, hasParams, "maxWidth", 1280),
                        GetInt(p, hasParams, "quality", 70),
                        GetBool(p, hasParams, "allMonitors", false)),
                    "capture.color" => capture.PickColorAtCursor(),
                    "system.quick.get" => systemCtrl.GetQuickState(),
                    "system.powermode" => systemCtrl.SetPowerMode(GetString(p, hasParams, "mode", "balanced")),
                    "system.uri" => systemCtrl.OpenSettingsUri(GetString(p, hasParams, "uri", string.Empty)),
                    "voice.devices" => voicePlayback.ListWaveOutDevices(),
                    _ => throw new InvalidOperationException($"Unknown method: {method}")
                };

                WriteResponse(id, true, result);
            }
            catch (Exception ex)
            {
                WriteResponse(id, false, null, ex.Message);
            }
        }

        while (true)
        {
            var line = await Console.In.ReadLineAsync();
            if (line is null)
            {
                break;
            }

            if (string.IsNullOrWhiteSpace(line))
            {
                continue;
            }

            string id = string.Empty;
            try
            {
                using var doc = JsonDocument.Parse(line);
                var root = doc.RootElement;
                id = root.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? string.Empty : string.Empty;
                var method = root.GetProperty("method").GetString() ?? string.Empty;
                var hasParams = root.TryGetProperty("params", out var p);

                // Run real-time ordered input & live voice audio chunks immediately inline so they
                // NEVER stall behind slow WMI/powercfg/telemetry/screenshot polling.
                var isRealtime = method == "ping" ||
                    method.StartsWith("input.", StringComparison.Ordinal) ||
                    (method.StartsWith("voice.", StringComparison.Ordinal) && method != "voice.devices");

                if (!isRealtime)
                {
                    var capturedLine = line;
                    _ = Task.Run(() => HandleSlowRequestAsync(capturedLine));
                    continue;
                }

                object? result = method switch
                {
                    "ping" => new { pong = true, timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() },
                    "input.mouse.move" => input.MoveMouse(
                        GetInt(p, hasParams, "dx", 0),
                        GetInt(p, hasParams, "dy", 0)),
                    "input.locks" => input.GetLockKeys(),
                    "input.mouse.setpos" => input.SetCursorPosition(
                        GetInt(p, hasParams, "x", 0),
                        GetInt(p, hasParams, "y", 0)),
                    "input.mouse.click" => input.ClickMouse(
                        GetString(p, hasParams, "button", "left"),
                        GetString(p, hasParams, "action", "click")),
                    "input.mouse.scroll" => input.ScrollMouse(
                        GetInt(p, hasParams, "deltaY", 0),
                        GetInt(p, hasParams, "deltaX", 0)),
                    "input.media" => input.MediaAction(GetString(p, hasParams, "action", "play_pause")),
                    "input.text" => input.TypeText(GetString(p, hasParams, "text", string.Empty)),
                    "input.combo" => input.SendKeyCombo(GetString(p, hasParams, "combo", string.Empty)),
                    "voice.start" => voicePlayback.Start(
                        GetInt(p, hasParams, "sampleRate", 16000),
                        GetInt(p, hasParams, "deviceIndex", -1),
                        GetFloat(p, hasParams, "gain", 1.0f)),
                    "voice.chunk" => voicePlayback.FeedChunk(
                        GetString(p, hasParams, "pcmBase64", string.Empty),
                        GetNullableFloat(p, hasParams, "gain")),
                    "voice.gain" => voicePlayback.SetGain(GetFloat(p, hasParams, "gain", 1.0f)),
                    "voice.stop" => voicePlayback.Stop(),
                    "voice.status" => voicePlayback.GetStatus(),
                    _ => throw new InvalidOperationException($"Unknown method: {method}")
                };

                WriteResponse(id, true, result);
            }
            catch (Exception ex)
            {
                WriteResponse(id, false, null, ex.Message);
            }
        }
    }

    private static int GetInt(JsonElement p, bool hasParams, string name, int fallback)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return fallback;
        return p.TryGetProperty(name, out var el) && el.TryGetInt32(out var v) ? v : fallback;
    }

    private static int? GetNullableInt(JsonElement p, bool hasParams, string name)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return null;
        return p.TryGetProperty(name, out var el) && el.TryGetInt32(out var v) ? v : null;
    }

    private static float GetFloat(JsonElement p, bool hasParams, string name, float fallback)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return fallback;
        return p.TryGetProperty(name, out var el) && el.TryGetSingle(out var v) ? v : fallback;
    }

    private static float? GetNullableFloat(JsonElement p, bool hasParams, string name)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return null;
        return p.TryGetProperty(name, out var el) && el.TryGetSingle(out var v) ? v : null;
    }

    private static bool GetBool(JsonElement p, bool hasParams, string name, bool fallback)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return fallback;
        if (!p.TryGetProperty(name, out var el)) return fallback;
        return el.ValueKind == JsonValueKind.True || (el.ValueKind != JsonValueKind.False && fallback);
    }

    private static bool? GetNullableBool(JsonElement p, bool hasParams, string name)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return null;
        if (!p.TryGetProperty(name, out var el)) return null;
        return el.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => null
        };
    }

    private static string GetString(JsonElement p, bool hasParams, string name, string fallback)
    {
        if (!hasParams || p.ValueKind != JsonValueKind.Object) return fallback;
        return p.TryGetProperty(name, out var el) && el.ValueKind == JsonValueKind.String
            ? el.GetString() ?? fallback
            : fallback;
    }
}
