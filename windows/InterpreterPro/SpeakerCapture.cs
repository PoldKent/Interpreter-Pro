using NAudio.CoreAudioApi;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

// WasapiLoopbackCapture y WasapiOut siguen funcionando en NAudio 3; las clases nuevas se usarán para la captura por proceso.
#pragma warning disable CS0618

namespace InterpreterPro;

// Sonido de los altavoces sin compartir la pantalla: WASAPI en modo «loopback» sobre la salida predeterminada de
// Windows (o la que se elija en Ajustes), como hacen Vibe (cpal) y Live Captions. Funciona igual en Windows 10 y 11.
//
// Entrega a la página audio mono de 16 kHz en trozos de 20 ms (320 muestras, PCM de 16 bits). Windows no entrega
// nada mientras no suena ningún sonido, así que, mientras se captura, el programa reproduce silencio en esa misma
// salida: el flujo no se interrumpe y los tiempos del texto y de la grabación no se desplazan (Vibe rellena los
// huecos con el mismo fin).
internal sealed class SpeakerCapture : IDisposable
{
    public const int Rate = 16000;
    public const int Chunk = Rate / 50; // 20 ms

    // Trozo de audio listo para la página.
    public event Action<short[]>? Samples;
    // (estado: running | stopped | error, nombre del dispositivo o detalle)
    public event Action<string, string>? Status;

    readonly object gate = new();
    WasapiLoopbackCapture? capture;
    WasapiOut? keepAlive;
    BufferedWaveProvider? buffer;
    ISampleProvider? mono16k;
    readonly float[] read = new float[Chunk * 8];
    readonly List<short> pending = new(Chunk * 4);
    bool disposed;

    public bool Running { get { lock (gate) return capture != null; } }
    public string DeviceName { get; private set; } = "";

    // Salidas de audio activas, con el nombre que muestra Windows (por ejemplo, «Altavoces (Realtek(R) Audio)»).
    public record Output(string id, string name, bool def);

    public static List<Output> Outputs()
    {
        var list = new List<Output>();
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            string defId = "";
            try { defId = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia).ID; } catch { /* sin salida */ }
            foreach (var d in enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
            {
                string name;
                try { name = d.FriendlyName; } catch { name = "Salida de audio"; }
                list.Add(new Output(d.ID, name, d.ID == defId));
            }
        }
        catch { /* sin servicio de audio */ }
        return list;
    }

    // deviceId vacío: la salida predeterminada de Windows (la que se oye). Si la salida elegida ya no existe
    // (por ejemplo, se desconectaron los auriculares), se usa la predeterminada.
    public void Start(string? deviceId = null)
    {
        lock (gate)
        {
            if (disposed || capture != null) return;
            try
            {
                using var enumerator = new MMDeviceEnumerator();
                MMDevice? device = null;
                if (!string.IsNullOrEmpty(deviceId))
                {
                    try
                    {
                        var d = enumerator.GetDevice(deviceId);
                        if (d.DataFlow == DataFlow.Render && d.State == DeviceState.Active) device = d;
                    }
                    catch { /* ya no existe */ }
                }
                device ??= enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                DeviceName = device.FriendlyName;

                // Silencio en la salida que se captura: mantiene vivo el flujo «loopback» sin cambiar lo que se oye.
                // Si no se puede (salida ocupada en modo exclusivo), la captura sigue y la página rellena los huecos.
                try
                {
                    keepAlive = new WasapiOut(device, AudioClientShareMode.Shared, true, 100);
                    keepAlive.Init(new SilenceProvider(device.AudioClient.MixFormat));
                    keepAlive.Play();
                }
                catch
                {
                    keepAlive?.Dispose();
                    keepAlive = null;
                }

                capture = new WasapiLoopbackCapture(device);
                buffer = new BufferedWaveProvider(capture.WaveFormat, TimeSpan.FromSeconds(2))
                {
                    DiscardOnBufferOverflow = true,
                    ReadFully = false,
                };
                ISampleProvider src = buffer.ToSampleProvider();
                if (src.WaveFormat.Channels > 1) src = new DownmixProvider(src);
                mono16k = src.WaveFormat.SampleRate == Rate ? src : new WdlResamplingSampleProvider(src, Rate);
                pending.Clear();
                capture.DataAvailable += OnData;
                capture.RecordingStopped += OnStopped;
                capture.StartRecording();
            }
            catch (Exception ex)
            {
                StopLocked();
                Status?.Invoke("error", ex.Message);
                return;
            }
        }
        Status?.Invoke("running", DeviceName);
    }

    public void Stop()
    {
        bool was;
        lock (gate) { was = capture != null; StopLocked(); }
        if (was) Status?.Invoke("stopped", "");
    }

    void StopLocked()
    {
        var c = capture;
        capture = null;
        if (c != null)
        {
            c.DataAvailable -= OnData;
            c.RecordingStopped -= OnStopped;
            try { c.StopRecording(); } catch { /* ya detenido */ }
            c.Dispose();
        }
        try { keepAlive?.Stop(); } catch { /* */ }
        keepAlive?.Dispose();
        keepAlive = null;
        buffer = null;
        mono16k = null;
    }

    void OnData(object? sender, WaveInEventArgs e)
    {
        List<short[]> ready = new();
        lock (gate)
        {
            if (sender != capture || buffer == null || mono16k == null) return;
            buffer.AddSamples(e.Buffer, 0, e.BytesRecorded);
            int n;
            while ((n = mono16k.Read(read.AsSpan())) > 0)
            {
                for (int i = 0; i < n; i++)
                {
                    var v = Math.Clamp(read[i], -1f, 1f);
                    pending.Add((short)(v * 32767f));
                }
            }
            while (pending.Count >= Chunk)
            {
                var chunk = pending.GetRange(0, Chunk).ToArray();
                pending.RemoveRange(0, Chunk);
                ready.Add(chunk);
            }
        }
        foreach (var c in ready) Samples?.Invoke(c);
    }

    void OnStopped(object? sender, StoppedEventArgs e)
    {
        lock (gate)
        {
            if (sender != capture) return;
            StopLocked();
        }
        // Por ejemplo, se desconectaron los auriculares que eran la salida predeterminada.
        Status?.Invoke("error", e.Exception?.Message ?? "la salida de audio dejó de estar disponible");
    }

    public void Dispose()
    {
        lock (gate) { disposed = true; StopLocked(); }
    }

    // Promedio de todos los canales.
    sealed class DownmixProvider : ISampleProvider
    {
        readonly ISampleProvider src;
        readonly int channels;
        float[] tmp = Array.Empty<float>();
        public WaveFormat WaveFormat { get; }

        public DownmixProvider(ISampleProvider src)
        {
            this.src = src;
            channels = src.WaveFormat.Channels;
            WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(src.WaveFormat.SampleRate, 1);
        }

        public int Read(Span<float> buffer)
        {
            var need = buffer.Length * channels;
            if (tmp.Length < need) tmp = new float[need];
            var got = src.Read(tmp.AsSpan(0, need));
            var frames = got / channels;
            for (int f = 0; f < frames; f++)
            {
                float sum = 0;
                for (int c = 0; c < channels; c++) sum += tmp[f * channels + c];
                buffer[f] = sum / channels;
            }
            return frames;
        }
    }
}
