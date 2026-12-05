using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class CaptureService
{
    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern IntPtr GetDC(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

    [DllImport("gdi32.dll")]
    private static extern uint GetPixel(IntPtr hdc, int nXPos, int nYPos);

    public object PickColorAtCursor()
    {
        GetCursorPos(out var pt);
        var hdc = GetDC(IntPtr.Zero);
        uint pixel = 0;
        try
        {
            pixel = GetPixel(hdc, pt.X, pt.Y);
        }
        finally
        {
            if (hdc != IntPtr.Zero)
            {
                ReleaseDC(IntPtr.Zero, hdc);
            }
        }

        int r = (int)(pixel & 0x000000FF);
        int g = (int)((pixel & 0x0000FF00) >> 8);
        int b = (int)((pixel & 0x00FF0000) >> 16);
        string hex = $"#{r:X2}{g:X2}{b:X2}";
        string rgb = $"rgb({r}, {g}, {b})";

        double rf = r / 255.0;
        double gf = g / 255.0;
        double bf = b / 255.0;
        double max = Math.Max(rf, Math.Max(gf, bf));
        double min = Math.Min(rf, Math.Min(gf, bf));
        double l = (max + min) / 2.0;
        double h = 0, s = 0;
        if (Math.Abs(max - min) > 0.0001)
        {
            double d = max - min;
            s = l > 0.5 ? d / (2.0 - max - min) : d / (max + min);
            if (Math.Abs(max - rf) < 0.0001) h = (gf - bf) / d + (gf < bf ? 6 : 0);
            else if (Math.Abs(max - gf) < 0.0001) h = (bf - rf) / d + 2;
            else h = (rf - gf) / d + 4;
            h *= 60.0;
        }

        string hsl = $"hsl({Math.Round(h)}, {Math.Round(s * 100)}%, {Math.Round(l * 100)}%)";

        return new
        {
            x = pt.X,
            y = pt.Y,
            r,
            g,
            b,
            hex,
            rgb,
            hsl,
            timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
    }
}
