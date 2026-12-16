using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;

namespace InterpreterPro;

// Ruta del audio en este equipo, para el informe de la prueba y para Información técnica (programa 0.8):
// salidas y entradas de Windows con cuáles son las predeterminadas (multimedia y comunicaciones), cuánto suena cada
// una ahora (pico durante un momento) y qué oye Live Captions. Live Captions solo escucha la salida predeterminada
// de Windows (y, si se lo pide, el micrófono predeterminado): si la llamada suena en otra salida (por ejemplo, unos
// auriculares que no son la predeterminada), Live Captions no la oye.
internal static class AudioRoute
{
    public sealed record Device(string id, string name, bool def, bool com, double peak);

    // sampleMs: tiempo durante el que se mide el volumen de cada dispositivo (se guarda el pico más alto).
    public static object Info(int sampleMs = 1500)
    {
        var outputs = new List<Device>();
        var inputs = new List<Device>();
        try
        {
            using var en = new MMDeviceEnumerator();
            outputs = List(en, DataFlow.Render, sampleMs);
            inputs = List(en, DataFlow.Capture, 0);
        }
        catch { /* sin servicio de audio */ }
        return new
        {
            type = "audio-info",
            lcMode = Lc.Exists ? Lc.ReadCaptureMode() : null,
            outputs,
            inputs,
        };
    }

    static List<Device> List(MMDeviceEnumerator en, DataFlow flow, int sampleMs)
    {
        string Def(Role role) { try { return en.GetDefaultAudioEndpoint(flow, role).ID; } catch { return ""; } }
        string def = Def(Role.Multimedia), com = Def(Role.Communications);
        var devices = new List<MMDevice>();
        foreach (var d in en.EnumerateAudioEndPoints(flow, DeviceState.Active)) devices.Add(d);
        var peaks = new double[devices.Count];
        // Pico de cada dispositivo cada 100 ms durante sampleMs (en una salida, lo que suena por ella).
        var until = Environment.TickCount64 + sampleMs;
        do
        {
            for (int i = 0; i < devices.Count; i++)
            {
                try { peaks[i] = Math.Max(peaks[i], devices[i].AudioMeterInformation.MasterPeakValue); } catch { /* sin medidor */ }
            }
            if (sampleMs > 0) Thread.Sleep(100);
        } while (Environment.TickCount64 < until);
        var list = new List<Device>();
        for (int i = 0; i < devices.Count; i++)
        {
            var d = devices[i];
            string name;
            try { name = d.FriendlyName; } catch { name = flow == DataFlow.Render ? "Salida de audio" : "Entrada de audio"; }
            list.Add(new Device(d.ID, name, d.ID == def, d.ID == com, Math.Round(peaks[i], 3)));
        }
        return list;
    }

    // Hace de una salida la predeterminada de Windows (multimedia, consola y comunicaciones), como al elegirla en la
    // configuración de sonido. Usa IPolicyConfig, la interfaz que usa el propio panel de sonido de Windows (no está
    // documentada, pero es la misma desde Windows 7; la usan programas como SoundSwitch o EarTrumpet).
    public static string? SetDefaultOutput(string id)
    {
        try
        {
            var type = Type.GetTypeFromCLSID(new Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9"))!;
            var pc = (IPolicyConfig)Activator.CreateInstance(type)!;
            foreach (var role in new[] { 0, 1, 2 }) Marshal.ThrowExceptionForHR(pc.SetDefaultEndpoint(id, role));
            return null;
        }
        catch (Exception e) { return e.Message; }
    }

    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig
    {
        [PreserveSig] int GetMixFormat(string id, IntPtr format);
        [PreserveSig] int GetDeviceFormat(string id, int def, IntPtr format);
        [PreserveSig] int ResetDeviceFormat(string id);
        [PreserveSig] int SetDeviceFormat(string id, IntPtr endpointFormat, IntPtr mixFormat);
        [PreserveSig] int GetProcessingPeriod(string id, int def, IntPtr defaultPeriod, IntPtr minPeriod);
        [PreserveSig] int SetProcessingPeriod(string id, IntPtr period);
        [PreserveSig] int GetShareMode(string id, IntPtr mode);
        [PreserveSig] int SetShareMode(string id, IntPtr mode);
        [PreserveSig] int GetPropertyValue(string id, IntPtr key, IntPtr value);
        [PreserveSig] int SetPropertyValue(string id, IntPtr key, IntPtr value);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
        [PreserveSig] int SetEndpointVisibility(string id, int visible);
    }
}
