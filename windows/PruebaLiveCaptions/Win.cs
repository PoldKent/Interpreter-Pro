using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace PruebaLiveCaptions;

// Llamadas de Windows para la investigación de la segunda instancia: procesos en otro escritorio o suspendidos,
// identidad de paquete y objetos con nombre que tiene abiertos Live Captions.
internal static class Win
{
    // ------------------------------------------------------------------ procesos

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct StartupInfo
    {
        public int cb;
        public string? lpReserved, lpDesktop, lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2;
        public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInformation { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcess(string? app, StringBuilder? cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags,
        IntPtr env, string? dir, ref StartupInfo si, out ProcessInformation pi);

    [DllImport("kernel32.dll", SetLastError = true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr h);

    const uint CREATE_SUSPENDED = 0x4;
    const uint CREATE_NO_WINDOW = 0x08000000;

    public sealed class Started
    {
        public int Pid;
        public IntPtr Process, Thread;
        public void Resume() { if (Thread != IntPtr.Zero) ResumeThread(Thread); }
        public void Close()
        {
            if (Process != IntPtr.Zero) CloseHandle(Process);
            if (Thread != IntPtr.Zero) CloseHandle(Thread);
            Process = Thread = IntPtr.Zero;
        }
    }

    // Abre un programa, opcionalmente en otro escritorio ("WinSta0\\Nombre") y/o suspendido.
    public static Started? Start(string exe, string? args, string? desktop, bool suspended, bool noWindow = false)
    {
        var si = new StartupInfo { cb = Marshal.SizeOf<StartupInfo>(), lpDesktop = desktop };
        var cmd = new StringBuilder($"\"{exe}\"{(string.IsNullOrEmpty(args) ? "" : " " + args)}");
        uint flags = (suspended ? CREATE_SUSPENDED : 0) | (noWindow ? CREATE_NO_WINDOW : 0);
        if (!CreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false, flags, IntPtr.Zero, Path.GetDirectoryName(exe), ref si, out var pi))
            return null;
        return new Started { Pid = pi.dwProcessId, Process = pi.hProcess, Thread = pi.hThread };
    }

    // ------------------------------------------------------------------ escritorios

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr devmode, int flags, uint access, IntPtr sa);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool CloseDesktop(IntPtr desk);

    const uint GENERIC_ALL = 0x10000000;

    public static IntPtr NewDesktop(string name) => CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, GENERIC_ALL, IntPtr.Zero);

    // ------------------------------------------------------------------ identidad de paquete

    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetPackageFullName(IntPtr proc, ref int len, StringBuilder? name);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr proc, ref int len, StringBuilder? id);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr proc, out uint code);

    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    const uint PROCESS_DUP_HANDLE = 0x40;

    public static string Identity(int pid)
    {
        var h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (h == IntPtr.Zero) return $"no se pudo abrir el proceso (error {Marshal.GetLastWin32Error()})";
        try
        {
            int len = 0;
            var rc = GetPackageFullName(h, ref len, null);
            string pkg = "sin identidad de paquete";
            if (rc == 122 /* ERROR_INSUFFICIENT_BUFFER */)
            {
                var sb = new StringBuilder(len);
                if (GetPackageFullName(h, ref len, sb) == 0) pkg = "paquete " + sb;
            }
            len = 0;
            string aumid = "";
            if (GetApplicationUserModelId(h, ref len, null) == 122)
            {
                var sb = new StringBuilder(len);
                if (GetApplicationUserModelId(h, ref len, sb) == 0) aumid = "; AUMID " + sb;
            }
            return pkg + aumid;
        }
        finally { CloseHandle(h); }
    }

    public static uint? ExitCode(Started s) => GetExitCodeProcess(s.Process, out var c) ? c : null;

    // ------------------------------------------------------------------ objetos con nombre

    [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int cls, IntPtr buf, int len, out int ret);
    [DllImport("ntdll.dll")] static extern int NtQueryObject(IntPtr h, int cls, IntPtr buf, int len, out int ret);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DuplicateHandle(IntPtr srcProc, IntPtr src, IntPtr dstProc, out IntPtr dst, uint access, bool inherit, uint options);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();

    const int SystemExtendedHandleInformation = 64;
    const int ObjectNameInformation = 1;
    const int ObjectTypeInformation = 2;
    const uint DUPLICATE_CLOSE_SOURCE = 1;
    const uint DUPLICATE_SAME_ACCESS = 2;
    const int STATUS_INFO_LENGTH_MISMATCH = unchecked((int)0xC0000004);

    public sealed record Handle(IntPtr Value, string Type, string Name);

    // Tipos cuyo nombre se puede consultar sin riesgo de bloqueo (los archivos y tuberías pueden colgar la consulta).
    static readonly HashSet<string> NamedTypes = new() { "Mutant", "Event", "Semaphore", "Section", "Key", "Directory", "SymbolicLink", "Timer", "Job" };

    // Objetos con nombre abiertos por un proceso del mismo usuario.
    public static List<Handle>? NamedHandles(int pid, out string error)
    {
        error = "";
        var proc = OpenProcess(PROCESS_DUP_HANDLE, false, pid);
        if (proc == IntPtr.Zero) { error = $"no se pudo abrir el proceso para leer sus objetos (error {Marshal.GetLastWin32Error()})"; return null; }
        var list = new List<Handle>();
        IntPtr buf = IntPtr.Zero;
        try
        {
            int size = 1 << 20;
            int status;
            while (true)
            {
                buf = Marshal.AllocHGlobal(size);
                status = NtQuerySystemInformation(SystemExtendedHandleInformation, buf, size, out var needed);
                if (status != STATUS_INFO_LENGTH_MISMATCH) break;
                Marshal.FreeHGlobal(buf); buf = IntPtr.Zero;
                size = Math.Max(size * 2, needed + (1 << 16));
                if (size > 1 << 28) { error = "lista de objetos demasiado grande"; return null; }
            }
            if (status != 0) { error = $"NtQuerySystemInformation devolvió 0x{status:X8}"; return null; }

            long count = Marshal.ReadInt64(buf);
            const int entry = 40;   // SYSTEM_HANDLE_TABLE_ENTRY_INFO_EX en 64 bits
            var self = GetCurrentProcess();
            for (long i = 0; i < count; i++)
            {
                var p = buf + 16 + (int)(i * entry);
                if (Marshal.ReadInt64(p, 8) != pid) continue;
                var value = Marshal.ReadIntPtr(p, 16);
                if (!DuplicateHandle(proc, value, self, out var dup, 0, false, DUPLICATE_SAME_ACCESS)) continue;
                try
                {
                    var type = QueryString(dup, ObjectTypeInformation);
                    if (type == null || !NamedTypes.Contains(type)) continue;
                    var name = QueryString(dup, ObjectNameInformation);
                    if (!string.IsNullOrEmpty(name)) list.Add(new Handle(value, type, name));
                }
                finally { CloseHandle(dup); }
            }
        }
        finally
        {
            if (buf != IntPtr.Zero) Marshal.FreeHGlobal(buf);
            CloseHandle(proc);
        }
        return list;
    }

    static string? QueryString(IntPtr h, int cls)
    {
        int size = 1024;
        var buf = Marshal.AllocHGlobal(size);
        try
        {
            var st = NtQueryObject(h, cls, buf, size, out var need);
            if (st != 0 && need > size && need < 1 << 16)
            {
                Marshal.FreeHGlobal(buf);
                size = need;
                buf = Marshal.AllocHGlobal(size);
                st = NtQueryObject(h, cls, buf, size, out _);
            }
            if (st != 0) return null;
            int len = Marshal.ReadInt16(buf) & 0xFFFF;   // UNICODE_STRING.Length (bytes)
            var ptr = Marshal.ReadIntPtr(buf, 8);
            return len == 0 || ptr == IntPtr.Zero ? "" : Marshal.PtrToStringUni(ptr, len / 2);
        }
        finally { Marshal.FreeHGlobal(buf); }
    }

    // Cierra un objeto dentro de otro proceso (como «Cerrar identificador» de Process Explorer).
    public static bool CloseRemote(int pid, IntPtr value)
    {
        var proc = OpenProcess(PROCESS_DUP_HANDLE, false, pid);
        if (proc == IntPtr.Zero) return false;
        try { return DuplicateHandle(proc, value, IntPtr.Zero, out _, 0, false, DUPLICATE_CLOSE_SOURCE); }
        finally { CloseHandle(proc); }
    }

    // Quita del informe el identificador de usuario (SID) y el nombre de la cuenta.
    public static string Redact(string s)
    {
        s = Regex.Replace(s, @"S-1-5-21-[\d-]+", "S-1-5-21-…");
        s = Regex.Replace(s, @"S-1-15-[\d-]+", "S-1-15-…");
        var user = Environment.UserName;
        if (!string.IsNullOrEmpty(user)) s = s.Replace(user, "<usuario>", StringComparison.OrdinalIgnoreCase);
        return s;
    }
}
