using System.Runtime.InteropServices;

namespace PruebaLiveCaptions;

internal static class Native
{
    public const int GWL_EXSTYLE = -20;
    public const int WS_EX_TOOLWINDOW = 0x80;
    public const int SW_MINIMIZE = 6;
    public const int SW_RESTORE = 9;

    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int x, int y, int w, int h, bool repaint);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int index);
    [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int index, int value);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out Rect r);

    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MemoryStatusEx
    {
        public uint dwLength, dwMemoryLoad;
        public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll")] public static extern bool GlobalMemoryStatusEx(ref MemoryStatusEx m);

    public static ulong TotalMemory()
    {
        var m = new MemoryStatusEx { dwLength = (uint)Marshal.SizeOf<MemoryStatusEx>() };
        return GlobalMemoryStatusEx(ref m) ? m.ullTotalPhys : 0;
    }

    // Igual que LiveCaptions-Translator: minimizada y fuera de la barra de tareas.
    public static void Hide(IntPtr hWnd)
    {
        var ex = GetWindowLong(hWnd, GWL_EXSTYLE);
        ShowWindow(hWnd, SW_MINIMIZE);
        SetWindowLong(hWnd, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW);
    }

    public static void Restore(IntPtr hWnd)
    {
        var ex = GetWindowLong(hWnd, GWL_EXSTYLE);
        SetWindowLong(hWnd, GWL_EXSTYLE, ex & ~WS_EX_TOOLWINDOW);
        ShowWindow(hWnd, SW_RESTORE);
    }
}
