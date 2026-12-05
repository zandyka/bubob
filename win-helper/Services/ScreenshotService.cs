using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class ScreenshotService
{
    private const int SM_XVIRTUALSCREEN = 76;
    private const int SM_YVIRTUALSCREEN = 77;
    private const int SM_CXSCREEN = 0;
    private const int SM_CYSCREEN = 1;
    private const int SM_CXVIRTUALSCREEN = 78;
    private const int SM_CYVIRTUALSCREEN = 79;

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int nIndex);

    public object Capture(int maxWidth = 1280, int quality = 70, bool allMonitors = false)
    {
        var left = allMonitors ? GetSystemMetrics(SM_XVIRTUALSCREEN) : 0;
        var top = allMonitors ? GetSystemMetrics(SM_YVIRTUALSCREEN) : 0;
        var width = allMonitors ? GetSystemMetrics(SM_CXVIRTUALSCREEN) : GetSystemMetrics(SM_CXSCREEN);
        var height = allMonitors ? GetSystemMetrics(SM_CYVIRTUALSCREEN) : GetSystemMetrics(SM_CYSCREEN);

        if (width <= 0 || height <= 0)
        {
            throw new InvalidOperationException("Unable to determine screen dimensions.");
        }

        using var fullBitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb);
        using (var g = Graphics.FromImage(fullBitmap))
        {
            g.CopyFromScreen(left, top, 0, 0, new Size(width, height), CopyPixelOperation.SourceCopy);
        }

        var targetWidth = Math.Min(width, Math.Clamp(maxWidth, 320, 2560));
        var targetHeight = (int)Math.Round(height * ((double)targetWidth / width));

        using var outputBitmap = targetWidth < width
            ? ResizeBitmap(fullBitmap, targetWidth, targetHeight)
            : new Bitmap(fullBitmap);

        var jpegCodec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
        using var encoderParams = new EncoderParameters(1);
        encoderParams.Param[0] = new EncoderParameter(Encoder.Quality, Math.Clamp(quality, 20, 95));

        using var ms = new MemoryStream();
        outputBitmap.Save(ms, jpegCodec, encoderParams);

        return new
        {
            width = outputBitmap.Width,
            height = outputBitmap.Height,
            mimeType = "image/jpeg",
            dataBase64 = Convert.ToBase64String(ms.ToArray()),
            timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
    }

    private static Bitmap ResizeBitmap(Bitmap source, int width, int height)
    {
        var dest = new Bitmap(width, height, PixelFormat.Format24bppRgb);
        using var g = Graphics.FromImage(dest);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.CompositingQuality = CompositingQuality.HighSpeed;
        g.DrawImage(source, 0, 0, width, height);
        return dest;
    }
}
