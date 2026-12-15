using System.Runtime.InteropServices;

namespace InterpreterPro;

// Objetos con nombre de otro proceso: para abrir una segunda Live Captions se cierran en la primera los objetos con
// los que comprueba que ya hay una abierta (copiado del programa de prueba, windows/PruebaLiveCaptions/Win.cs).
internal static class Win
{
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
    const uint PROCESS_DUP_HANDLE = 0x40;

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
}
