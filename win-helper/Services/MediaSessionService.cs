using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using Windows.Media.Control;

namespace Nexo.WinHelper.Services;

public sealed class MediaSessionService
{
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private string _lastArtKey = string.Empty;
    private string? _cachedArtBase64;

    private async Task<GlobalSystemMediaTransportControlsSessionManager?> GetManagerAsync()
    {
        if (_manager != null) return _manager;
        try
        {
            _manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        }
        catch
        {
            _manager = null;
        }
        return _manager;
    }

    private GlobalSystemMediaTransportControlsSession? PickBestSession(
        GlobalSystemMediaTransportControlsSessionManager mgr)
    {
        var sessions = mgr.GetSessions();
        if (sessions == null || sessions.Count == 0)
        {
            return mgr.GetCurrentSession();
        }

        // Priority 1: Actively playing Spotify
        foreach (var s in sessions)
        {
            var appId = s.SourceAppUserModelId ?? string.Empty;
            var status = s.GetPlaybackInfo()?.PlaybackStatus;
            if (appId.Contains("spotify", StringComparison.OrdinalIgnoreCase) &&
                status == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
            {
                return s;
            }
        }

        // Priority 2: Any Spotify session (even paused)
        foreach (var s in sessions)
        {
            var appId = s.SourceAppUserModelId ?? string.Empty;
            if (appId.Contains("spotify", StringComparison.OrdinalIgnoreCase))
            {
                return s;
            }
        }

        // Priority 3: Any currently playing session
        foreach (var s in sessions)
        {
            if (s.GetPlaybackInfo()?.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
            {
                return s;
            }
        }

        return mgr.GetCurrentSession() ?? sessions[0];
    }

    public async Task<object> GetNowPlayingAsync()
    {
        try
        {
            var mgr = await GetManagerAsync();
            if (mgr == null) return EmptyMedia();

            var session = PickBestSession(mgr);
            if (session == null) return EmptyMedia();

            var props = await session.TryGetMediaPropertiesAsync();
            var playback = session.GetPlaybackInfo();
            var timeline = session.GetTimelineProperties();

            var title = props?.Title?.Trim() ?? string.Empty;
            var artist = props?.Artist?.Trim() ?? string.Empty;
            var album = props?.AlbumTitle?.Trim() ?? string.Empty;
            var genre = props?.Genres != null && props.Genres.Count > 0
                ? string.Join(", ", props.Genres.Where(g => !string.IsNullOrWhiteSpace(g)))
                : string.Empty;
            var sourceApp = session.SourceAppUserModelId ?? string.Empty;
            var isSpotify = sourceApp.Contains("spotify", StringComparison.OrdinalIgnoreCase);

            if (string.IsNullOrEmpty(title) && string.IsNullOrEmpty(artist))
            {
                return EmptyMedia();
            }

            var status = playback?.PlaybackStatus switch
            {
                GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing => "playing",
                GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused => "paused",
                _ => "stopped"
            };

            // Cache thumbnail per track so we don't re-encode every second
            var artKey = $"{sourceApp}|{title}|{artist}";
            if (artKey != _lastArtKey)
            {
                _lastArtKey = artKey;
                _cachedArtBase64 = await ExtractThumbnailBase64Async(props?.Thumbnail);
            }

            var durationSec = timeline != null ? Math.Max(0, (int)timeline.EndTime.TotalSeconds) : 0;
            var positionSec = timeline != null ? Math.Max(0, (int)timeline.Position.TotalSeconds) : 0;
            if (status == "playing" && timeline != null && timeline.LastUpdatedTime != DateTimeOffset.MinValue)
            {
                var elapsed = (DateTimeOffset.UtcNow - timeline.LastUpdatedTime).TotalSeconds;
                if (elapsed > 0 && elapsed < 3600)
                {
                    positionSec = Math.Min(durationSec > 0 ? durationSec : int.MaxValue, positionSec + (int)elapsed);
                }
            }

            return new
            {
                active = true,
                isSpotify,
                sourceApp = FormatSourceApp(sourceApp),
                title,
                artist,
                album,
                genre,
                status,
                positionSec,
                durationSec,
                thumbnailDataUrl = _cachedArtBase64,
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            };
        }
        catch
        {
            return EmptyMedia();
        }
    }

    public async Task<object> ControlSessionAsync(string action)
    {
        try
        {
            var mgr = await GetManagerAsync();
            var session = mgr != null ? PickBestSession(mgr) : null;
            if (session == null)
            {
                return new { ok = false, handledBySmtc = false };
            }

            var handled = action.ToLowerInvariant() switch
            {
                "play_pause" => await session.TryTogglePlayPauseAsync(),
                "play" => await session.TryPlayAsync(),
                "pause" => await session.TryPauseAsync(),
                "next" => await session.TrySkipNextAsync(),
                "prev" or "previous" => await session.TrySkipPreviousAsync(),
                "stop" => await session.TryStopAsync(),
                _ => false
            };

            return new { ok = handled, handledBySmtc = handled };
        }
        catch
        {
            return new { ok = false, handledBySmtc = false };
        }
    }

    private static object EmptyMedia() => new
    {
        active = false,
        isSpotify = false,
        sourceApp = string.Empty,
        title = string.Empty,
        artist = string.Empty,
        album = string.Empty,
        genre = string.Empty,
        status = "stopped",
        positionSec = 0,
        durationSec = 0,
        thumbnailDataUrl = (string?)null,
        timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
    };

    private static string FormatSourceApp(string aumid)
    {
        if (string.IsNullOrWhiteSpace(aumid)) return "Media";
        if (aumid.Contains("spotify", StringComparison.OrdinalIgnoreCase)) return "Spotify";
        if (aumid.Contains("chrome", StringComparison.OrdinalIgnoreCase)) return "Chrome";
        if (aumid.Contains("msedge", StringComparison.OrdinalIgnoreCase)) return "Edge";
        if (aumid.Contains("firefox", StringComparison.OrdinalIgnoreCase)) return "Firefox";
        var cleaned = aumid.Split('!').First().Split('.').Last();
        return cleaned.Replace(".exe", "", StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<string?> ExtractThumbnailBase64Async(Windows.Storage.Streams.IRandomAccessStreamReference? thumbRef)
    {
        if (thumbRef == null) return null;
        try
        {
            using var stream = await thumbRef.OpenReadAsync();
            using var netStream = stream.AsStreamForRead();
            using var src = Image.FromStream(netStream);
            const int size = 128;
            using var resized = new Bitmap(size, size, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(resized))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(src, 0, 0, size, size);
            }

            var jpegCodec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
            using var enc = new EncoderParameters(1);
            enc.Param[0] = new EncoderParameter(Encoder.Quality, 80L);
            using var ms = new MemoryStream();
            resized.Save(ms, jpegCodec, enc);
            return $"data:image/jpeg;base64,{Convert.ToBase64String(ms.ToArray())}";
        }
        catch
        {
            return null;
        }
    }
}
