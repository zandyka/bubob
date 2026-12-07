using System.Runtime.InteropServices;

namespace Nexo.WinHelper.Services;

public sealed class InputService
{
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;

    private const uint MOUSEEVENTF_MOVE = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;
    private const uint MOUSEEVENTF_HWHEEL = 0x1000;

    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_UNICODE = 0x0004;

    private const ushort VK_BACK = 0x08;
    private const ushort VK_TAB = 0x09;
    private const ushort VK_RETURN = 0x0D;
    private const ushort VK_SHIFT = 0x10;
    private const ushort VK_CONTROL = 0x11;
    private const ushort VK_MENU = 0x12; // Alt
    private const ushort VK_CAPITAL = 0x14;
    private const ushort VK_ESCAPE = 0x1B;
    private const ushort VK_SPACE = 0x20;
    private const ushort VK_PRIOR = 0x21; // Page Up
    private const ushort VK_NEXT = 0x22;  // Page Down
    private const ushort VK_END = 0x23;
    private const ushort VK_HOME = 0x24;
    private const ushort VK_LEFT = 0x25;
    private const ushort VK_UP = 0x26;
    private const ushort VK_RIGHT = 0x27;
    private const ushort VK_DOWN = 0x28;
    private const ushort VK_SNAPSHOT = 0x2C; // Print Screen
    private const ushort VK_INSERT = 0x2D;
    private const ushort VK_DELETE = 0x2E;
    private const ushort VK_LWIN = 0x5B;
    private const ushort VK_F1 = 0x70;
    private const ushort VK_F2 = 0x71;
    private const ushort VK_F3 = 0x72;
    private const ushort VK_F4 = 0x73;
    private const ushort VK_F5 = 0x74;
    private const ushort VK_F6 = 0x75;
    private const ushort VK_F7 = 0x76;
    private const ushort VK_F8 = 0x77;
    private const ushort VK_F9 = 0x78;
    private const ushort VK_F10 = 0x79;
    private const ushort VK_F11 = 0x7A;
    private const ushort VK_F12 = 0x7B;
    private const ushort VK_VOLUME_MUTE = 0xAD;
    private const ushort VK_VOLUME_DOWN = 0xAE;
    private const ushort VK_VOLUME_UP = 0xAF;
    private const ushort VK_MEDIA_NEXT_TRACK = 0xB0;
    private const ushort VK_MEDIA_PREV_TRACK = 0xB1;
    private const ushort VK_MEDIA_STOP = 0xB2;
    private const ushort VK_MEDIA_PLAY_PAUSE = 0xB3;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, [In] INPUT[] pInputs, int cbSize);

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct HARDWAREINPUT
    {
        public uint uMsg;
        public ushort wParamL;
        public ushort wParamH;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetCursorPos(int x, int y);

    [DllImport("user32.dll")]
    private static extern short GetKeyState(int nVirtKey);

    [DllImport("user32.dll")]
    private static extern uint GetClipboardSequenceNumber();

    /// <summary>Toggle-key state and clipboard sequence counter (low-cost Win32 reads).</summary>
    public object GetLockKeys()
    {
        return new
        {
            capsLock = (GetKeyState(0x14) & 1) != 0,
            numLock = (GetKeyState(0x90) & 1) != 0,
            clipboardSeq = GetClipboardSequenceNumber(),
        };
    }

    /// <summary>Absolute cursor placement in physical pixels (process is per-monitor DPI aware).</summary>
    public object SetCursorPosition(int x, int y)
    {
        var ok = SetCursorPos(x, y);
        return new { ok };
    }

    public object MoveMouse(int dx, int dy)
    {
        var input = new INPUT
        {
            type = INPUT_MOUSE,
            U = new InputUnion
            {
                mi = new MOUSEINPUT { dx = dx, dy = dy, dwFlags = MOUSEEVENTF_MOVE }
            }
        };
        SendInput(1, new[] { input }, Marshal.SizeOf<INPUT>());
        return new { ok = true };
    }

    public object ClickMouse(string button, string action)
    {
        var flags = new List<uint>();
        switch (button.ToLowerInvariant())
        {
            case "right":
                if (action is "down" or "click") flags.Add(MOUSEEVENTF_RIGHTDOWN);
                if (action is "up" or "click") flags.Add(MOUSEEVENTF_RIGHTUP);
                break;
            case "middle":
                if (action is "down" or "click") flags.Add(MOUSEEVENTF_MIDDLEDOWN);
                if (action is "up" or "click") flags.Add(MOUSEEVENTF_MIDDLEUP);
                break;
            default:
                if (action is "down" or "click" or "double") flags.Add(MOUSEEVENTF_LEFTDOWN);
                if (action is "up" or "click" or "double") flags.Add(MOUSEEVENTF_LEFTUP);
                if (action == "double")
                {
                    flags.Add(MOUSEEVENTF_LEFTDOWN);
                    flags.Add(MOUSEEVENTF_LEFTUP);
                }
                break;
        }

        var inputs = flags.Select(f => new INPUT
        {
            type = INPUT_MOUSE,
            U = new InputUnion { mi = new MOUSEINPUT { dwFlags = f } }
        }).ToArray();

        if (inputs.Length > 0)
        {
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());
        }

        return new { ok = true };
    }

    public object ScrollMouse(int deltaY, int deltaX = 0)
    {
        var inputs = new List<INPUT>();
        if (deltaY != 0)
        {
            inputs.Add(new INPUT
            {
                type = INPUT_MOUSE,
                U = new InputUnion
                {
                    mi = new MOUSEINPUT
                    {
                        dwFlags = MOUSEEVENTF_WHEEL,
                        mouseData = unchecked((uint)deltaY)
                    }
                }
            });
        }

        if (deltaX != 0)
        {
            inputs.Add(new INPUT
            {
                type = INPUT_MOUSE,
                U = new InputUnion
                {
                    mi = new MOUSEINPUT
                    {
                        dwFlags = MOUSEEVENTF_HWHEEL,
                        mouseData = unchecked((uint)deltaX)
                    }
                }
            });
        }

        if (inputs.Count > 0)
        {
            SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());
        }

        return new { ok = true };
    }

    public object MediaAction(string action)
    {
        ushort? vk = action.ToLowerInvariant() switch
        {
            "play_pause" => VK_MEDIA_PLAY_PAUSE,
            "next" => VK_MEDIA_NEXT_TRACK,
            "prev" or "previous" => VK_MEDIA_PREV_TRACK,
            "stop" => VK_MEDIA_STOP,
            _ => null
        };

        if (!vk.HasValue)
        {
            throw new ArgumentException($"Unsupported media action: {action}");
        }

        TapKey(vk.Value, extended: true);
        return new { ok = true, action };
    }

    public object TypeText(string text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return new { ok = true };
        }

        var inputs = new List<INPUT>(text.Length * 2);
        foreach (var ch in text)
        {
            if (ch == '\r') continue;
            if (ch == '\n')
            {
                inputs.Add(MakeVkInput(VK_RETURN, false));
                inputs.Add(MakeVkInput(VK_RETURN, true));
                continue;
            }

            inputs.Add(new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion
                {
                    ki = new KEYBDINPUT
                    {
                        wVk = 0,
                        wScan = ch,
                        dwFlags = KEYEVENTF_UNICODE
                    }
                }
            });
            inputs.Add(new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion
                {
                    ki = new KEYBDINPUT
                    {
                        wVk = 0,
                        wScan = ch,
                        dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP
                    }
                }
            });
        }

        if (inputs.Count > 0)
        {
            SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());
        }

        return new { ok = true, length = text.Length };
    }

    public object SendKeyCombo(string combo)
    {
        var parts = combo.ToLowerInvariant().Split('+', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var vks = new List<ushort>();

        foreach (var part in parts)
        {
            var vk = MapKey(part);
            if (!vk.HasValue)
            {
                throw new ArgumentException($"Unsupported key token: {part}");
            }
            vks.Add(vk.Value);
        }

        if (vks.Count == 0)
        {
            return new { ok = false };
        }

        var inputs = new List<INPUT>(vks.Count * 2);
        foreach (var vk in vks)
        {
            inputs.Add(MakeVkInput(vk, false));
        }
        for (int i = vks.Count - 1; i >= 0; i--)
        {
            inputs.Add(MakeVkInput(vks[i], true));
        }

        SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());
        return new { ok = true, combo };
    }

    private static void TapKey(ushort vk, bool extended = false)
    {
        var flags = extended ? KEYEVENTF_EXTENDEDKEY : 0u;
        var inputs = new[]
        {
            new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = flags } }
            },
            new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = flags | KEYEVENTF_KEYUP } }
            }
        };
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());
    }

    private static INPUT MakeVkInput(ushort vk, bool keyUp)
    {
        return new INPUT
        {
            type = INPUT_KEYBOARD,
            U = new InputUnion
            {
                ki = new KEYBDINPUT
                {
                    wVk = vk,
                    dwFlags = keyUp ? KEYEVENTF_KEYUP : 0u
                }
            }
        };
    }

    private static ushort? MapKey(string token)
    {
        if (token.Length == 1)
        {
            var c = char.ToUpperInvariant(token[0]);
            if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))
            {
                return c;
            }
        }

        return token switch
        {
            "ctrl" or "control" => VK_CONTROL,
            "alt" => VK_MENU,
            "shift" => VK_SHIFT,
            "win" or "meta" => VK_LWIN,
            "enter" or "return" => VK_RETURN,
            "backspace" or "back" => VK_BACK,
            "tab" => VK_TAB,
            "capslock" or "caps" => VK_CAPITAL,
            "esc" or "escape" => VK_ESCAPE,
            "space" => VK_SPACE,
            "pageup" or "pgup" => VK_PRIOR,
            "pagedown" or "pgdn" => VK_NEXT,
            "home" => VK_HOME,
            "end" => VK_END,
            "insert" or "ins" => VK_INSERT,
            "delete" or "del" => VK_DELETE,
            "printscreen" or "prtsc" => VK_SNAPSHOT,
            "left" => VK_LEFT,
            "up" => VK_UP,
            "right" => VK_RIGHT,
            "down" => VK_DOWN,
            "f1" => VK_F1,
            "f2" => VK_F2,
            "f3" => VK_F3,
            "f4" => VK_F4,
            "f5" => VK_F5,
            "f6" => VK_F6,
            "f7" => VK_F7,
            "f8" => VK_F8,
            "f9" => VK_F9,
            "f10" => VK_F10,
            "f11" => VK_F11,
            "f12" => VK_F12,
            "volumemute" or "mute" => VK_VOLUME_MUTE,
            "volumeup" or "volup" => VK_VOLUME_UP,
            "volumedown" or "voldown" => VK_VOLUME_DOWN,
            _ => null
        };
    }
}
