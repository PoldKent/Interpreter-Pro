# Casos de prueba para la pausa en silencios largos (js/silence-gate.js), a partir del audio de la prueba de precisión
# (audio/referencia-prueba.wav: 12 intervenciones que alternan español e inglés, así que cada pausa va seguida de un
# cambio de idioma). Cada caso une las intervenciones con pausas y escribe <caso>.wav y <caso>.ref.json.
#   pausas:  pausas de 2, 4, 10 y 60 s, por turnos, con un fondo muy suave (-65 dBFS);
#   suave:   las mismas pausas, y cada intervención empieza en voz baja (de -30 dB a 0 dB en 1,2 s);
#   bajo:    las mismas pausas, intervenciones enteras a -14 dB (voz lejana);
#   ruido:   las mismas pausas, con ruido de fondo continuo (ruido rosa a 15 dB por debajo de la voz).
# Uso: python3 gate-cases.py carpeta-salida  (desde la raíz del repositorio o con REPO=/ruta)
import json, os, re, sys, wave
import numpy as np

REPO = os.environ.get('REPO', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SR = 16000
out = sys.argv[1]
os.makedirs(out, exist_ok=True)

def read_wav(p):
    with wave.open(p) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768

def write_wav(p, x):
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())

src = open(os.path.join(REPO, 'js/bench-ref.js'), encoding='utf8').read()
segs = [dict(lang=m[0], start=float(m[1]), end=float(m[2]), text=m[3]) for m in
        re.findall(r"\{ lang: '(\w+)', start: ([\d.]+), end: ([\d.]+), text: '((?:[^'\\]|\\.)*)' \}", src)]
assert len(segs) == 12, len(segs)
audio = read_wav(os.path.join(REPO, 'audio/referencia-prueba.wav'))
PAUSES = [2, 4, 10, 60]
rng = np.random.default_rng(7)

def pink(n):
    # Ruido rosa (1/f) por filtrado en frecuencia, normalizado a RMS 1.
    f = np.fft.rfftfreq(n, 1 / SR); f[0] = f[1]
    x = np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) / np.sqrt(f), n)
    return x / np.sqrt(np.mean(x ** 2))

def build(kind, rot=0):
    parts, ref, t = [], [], 0.0
    for i, s in enumerate(segs):
        a = audio[int(s['start'] * SR):int(s['end'] * SR)].copy()
        if kind == 'suave':
            n = int(1.2 * SR); g = 10 ** (np.linspace(-30, 0, n) / 20); a[:n] *= g[:len(a[:n])]
        if kind == 'bajo':
            a *= 10 ** (-14 / 20)
        ref.append(dict(lang=s['lang'], start=t, end=t + len(a) / SR, text=s['text']))
        parts.append(a); t += len(a) / SR
        if i < len(segs) - 1:
            p = PAUSES[(i + rot) % len(PAUSES)]
            parts.append(np.zeros(int(p * SR), np.float32)); t += p
    x = np.concatenate(parts + [np.zeros(int(1.0 * SR), np.float32)])
    x += rng.standard_normal(len(x)).astype(np.float32) * 10 ** (-65 / 20)
    if kind == 'ruido':
        speech_rms = np.sqrt(np.mean(np.concatenate([audio[int(s['start'] * SR):int(s['end'] * SR)] for s in segs]) ** 2))
        x += (pink(len(x)) * speech_rms * 10 ** (-15 / 20)).astype(np.float32)
    return x, ref

# Cuatro órdenes de las pausas por caso (r0..r3): cada intervención va precedida de cada duración de pausa una vez.
# El texto de los modelos tras una pausa varía con detalles mínimos del estado (contexto del decodificador, piezas
# sueltas en el silencio): para comparar con y sin pausa hacen falta varios casos, no uno.
for kind in ['pausas', 'suave', 'bajo', 'ruido']:
    for rot in range(4 if kind != 'ruido' else 1):
        x, ref = build(kind, rot)
        name = f'{kind}-r{rot}'
        write_wav(os.path.join(out, name + '.wav'), x)
        json.dump(ref, open(os.path.join(out, name + '.ref.json'), 'w'), ensure_ascii=False, indent=1)
        print(name, f'{len(x) / SR:.0f} s')
