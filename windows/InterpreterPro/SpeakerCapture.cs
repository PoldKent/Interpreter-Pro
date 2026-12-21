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
    // (estado: running | stopped | error | recovered, nombre del dispositivo o detalle)
    // recovered (0.7): la salida dejó de funcionar o cambió la predeterminada, y el programa volvió a conectarse solo.
    public event Action<string, string>? Status;

    readonly object gate = new();
    // Se toma al entregar los trozos a la página: Stop y Dispose lo esperan, así que después de volver ya no sale
    // ningún trozo de la captura anterior. (Samples solo pone el mensaje en cola, no bloquea.)
    readonly object deliver = new();
    WasapiLoopbackCapture? capture;
    WasapiOut? keepAlive;
    // Salida que se captura: se libera al cerrar (cada MMDevice es un objeto COM).
    MMDevice? device;
    BufferedWaveProvider? buffer;
    ISampleProvider? mono16k;
    readonly float[] read = new float[Chunk * 8];
    readonly List<short> pending = new(Chunk * 4);
    bool disposed;
    // Salida pedida por la página ('' = la predeterminada de Windows) y número de petición: Stop lo cambia y así
    // se abandonan los reintentos pendientes.
    string? wanted;
    int ask;

    // Sigue la salida predeterminada de Windows: si cambia (por ejemplo, se conectan unos auriculares), se pasa a ella.
    public bool FollowsDefault { get { lock (gate) return capture != null && string.IsNullOrEmpty(wanted); } }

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
    // Si ya se está capturando (por ejemplo, se eligió otra salida en Ajustes), se cierra y se abre la pedida.
    public void Start(string? deviceId = null)
    {
        int me;
        lock (gate) { wanted = deviceId; me = ++ask; StopLocked(); }
        var ok = Open(deviceId, out var error, me);
        // Solo se avisa si nadie pidió otra cosa mientras se abría (un Detener que llegó justo después, por ejemplo):
        // si no, la página vería «running» después de «stopped».
        lock (gate) { if (me != ask || (ok && capture == null)) return; }
        if (ok) Status?.Invoke("running", DeviceName);
        else if (error != null) Status?.Invoke("error", error);
    }

    // Vuelve a abrir la captura sin que la página lo pida: otra salida predeterminada, o la anterior dejó de funcionar.
    public void Reconnect()
    {
        int me;
        string? id;
        lock (gate)
        {
            if (disposed || capture == null) return;
            me = ask; id = wanted;
            StopLocked();
        }
        if (Open(id, out _, me)) Status?.Invoke("recovered", DeviceName);
        else Retry(me, id, "no se pudo volver a abrir la salida de audio");
    }

    // Tres intentos más (1, 2 y 4 s después) con la salida pedida o, si ya no existe, la predeterminada.
    void Retry(int me, string? id, string why)
    {
        _ = Task.Run(async () =>
        {
            foreach (var wait in new[] { 1000, 2000, 4000 })
            {
                await Task.Delay(wait);
                lock (gate) { if (disposed || me != ask || capture != null) return; }
                if (Open(id, out _, me)) { Status?.Invoke("recovered", DeviceName); return; }
            }
            lock (gate) { if (me != ask) return; }
            Status?.Invoke("error", why);
        });
    }

    // Devuelve false (con error) si no se pudo; error null si se abandonó porque la página ya pidió otra cosa.
    bool Open(string? deviceId, out string? error, int? onlyIf = null)
    {
        error = null;
        lock (gate)
        {
            if (disposed || capture != null || (onlyIf is int a && a != ask)) return false;
            try
            {
                using var enumerator = new MMDeviceEnumerator();
                if (!string.IsNullOrEmpty(deviceId))
                {
                    MMDevice? d = null;
                    try
                    {
                        d = enumerator.GetDevice(deviceId);
                        if (d.DataFlow == DataFlow.Render && d.State == DeviceState.Active) { device = d; d = null; }
                    }
                    catch { /* ya no existe */ }
                    d?.Dispose(); // existe pero no sirve (desactivada o no es una salida)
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
                error = ex.Message;
                return false;
            }
        }
        return true;
    }

    public void Stop()
    {
        bool was;
        lock (gate) { was = capture != null; ask++; StopLocked(); }
        lock (deliver) { } // espera a que termine una entrega en curso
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
        try { device?.Dispose(); } catch { /* */ }
        device = null;
        buffer = null;
        mono16k = null;
    }

    void OnData(object? sender, WaveInEventArgs e)
    {
        List<short[]> ready = new();
        lock (deliver)
        {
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
    }

    void OnStopped(object? sender, StoppedEventArgs e)
    {
        int me;
        string? id;
        lock (gate)
        {
            if (sender != capture) return;
            StopLocked();
            me = ask; id = wanted;
        }
        // Por ejemplo, se desconectaron los auriculares que eran la salida predeterminada: se vuelve a intentar sola
        // (con la predeterminada si la elegida ya no existe) antes de avisar a la página.
        Retry(me, id, e.Exception?.Message ?? "la salida de audio dejó de estar disponible");
    }

    public void Dispose()
    {
        lock (gate) { disposed = true; StopLocked(); }
        lock (deliver) { }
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
