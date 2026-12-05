using NAudio.Wave;

namespace Nexo.WinHelper.Services;

public sealed class VoicePlaybackService : IDisposable
{
    private readonly object _lock = new();
    private WaveOutEvent? _waveOut;
    private BufferedWaveProvider? _buffer;
    private bool _active;
    private int _sampleRate = 16000;
    private int _deviceIndex = -1;
    private float _gain = 1.0f;
    private double _lastLevel;
    private long _chunksReceived;
    private long _startedAtMs;

    public object Start(int sampleRate = 16000, int deviceIndex = -1, float gain = 1.0f)
    {
        lock (_lock)
        {
            StopInternal();
            _sampleRate = Math.Clamp(sampleRate, 8000, 48000);
            _deviceIndex = (deviceIndex >= -1 && deviceIndex < WaveOut.DeviceCount) ? deviceIndex : -1;
            _gain = Math.Clamp(gain, 0.1f, 2.5f);

            var format = new WaveFormat(_sampleRate, 16, 1);
            _buffer = new BufferedWaveProvider(format)
            {
                BufferDuration = TimeSpan.FromMilliseconds(900),
                DiscardOnBufferOverflow = true
            };

            _waveOut = new WaveOutEvent
            {
                DesiredLatency = 75,
                DeviceNumber = _deviceIndex
            };
            _waveOut.Init(_buffer);
            _waveOut.Play();

            _active = true;
            _chunksReceived = 0;
            _lastLevel = 0;
            _startedAtMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

            return GetStatusInternal();
        }
    }

    public object FeedChunk(string base64Pcm, float? gainOverride = null)
    {
        if (string.IsNullOrEmpty(base64Pcm))
        {
            return new { ok = false, level = 0.0 };
        }

        byte[] raw;
        try
        {
            raw = Convert.FromBase64String(base64Pcm);
        }
        catch
        {
            return new { ok = false, level = 0.0 };
        }

        lock (_lock)
        {
            if (!_active || _buffer is null || _waveOut is null)
            {
                // Ignore late/stray chunks after Stop() instead of resurrecting playback.
                return new { ok = false, level = 0.0, bufferedMs = 0.0 };
            }

            // Prevent runaway latency buildup on Wi-Fi jitter bursts
            if (_buffer.BufferedDuration.TotalMilliseconds > 280)
            {
                _buffer.ClearBuffer();
            }

            var gain = gainOverride.HasValue ? Math.Clamp(gainOverride.Value, 0.1f, 2.5f) : _gain;
            _gain = gain;

            // Compute RMS level and apply software gain cleanly with int16 clamping
            double sumSq = 0;
            int sampleCount = raw.Length / 2;
            for (int i = 0; i + 1 < raw.Length; i += 2)
            {
                short sample = (short)(raw[i] | (raw[i + 1] << 8));
                float scaled = sample * gain;
                short clamped = (short)Math.Clamp((int)Math.Round(scaled), short.MinValue, short.MaxValue);
                raw[i] = (byte)(clamped & 0xFF);
                raw[i + 1] = (byte)((clamped >> 8) & 0xFF);
                double norm = clamped / 32768.0;
                sumSq += norm * norm;
            }

            _lastLevel = sampleCount > 0 ? Math.Min(1.0, Math.Sqrt(sumSq / sampleCount) * 2.8) : 0.0;
            _buffer!.AddSamples(raw, 0, raw.Length);
            _chunksReceived++;

            if (_waveOut!.PlaybackState != PlaybackState.Playing)
            {
                _waveOut.Play();
            }

            return new
            {
                ok = true,
                level = Math.Round(_lastLevel, 3),
                bufferedMs = Math.Round(_buffer.BufferedDuration.TotalMilliseconds, 1)
            };
        }
    }

    public object SetGain(float gain)
    {
        lock (_lock)
        {
            _gain = Math.Clamp(gain, 0.1f, 2.5f);
            return GetStatusInternal();
        }
    }

    public object Stop()
    {
        lock (_lock)
        {
            StopInternal();
            return GetStatusInternal();
        }
    }

    public object GetStatus()
    {
        lock (_lock)
        {
            return GetStatusInternal();
        }
    }

    public object ListWaveOutDevices()
    {
        var devices = new List<object>
        {
            new { index = -1, name = "System Default Output", channels = 2 }
        };
        for (int i = 0; i < WaveOut.DeviceCount; i++)
        {
            try
            {
                var caps = WaveOut.GetCapabilities(i);
                devices.Add(new
                {
                    index = i,
                    name = caps.ProductName,
                    channels = caps.Channels
                });
            }
            catch
            {
                // Ignore transient device enumeration error
            }
        }
        return devices;
    }

    private object GetStatusInternal()
    {
        return new
        {
            active = _active,
            sampleRate = _sampleRate,
            deviceIndex = _deviceIndex,
            gain = Math.Round(_gain, 2),
            level = Math.Round(_lastLevel, 3),
            chunksReceived = _chunksReceived,
            startedAtMs = _startedAtMs
        };
    }

    private void StopInternal()
    {
        _active = false;
        _lastLevel = 0;
        try
        {
            _waveOut?.Stop();
            _waveOut?.Dispose();
        }
        catch { }
        _waveOut = null;
        _buffer = null;
    }

    public void Dispose()
    {
        lock (_lock)
        {
            StopInternal();
        }
    }
}
