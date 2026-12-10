# Whisper large-v3-turbo con la ventana del codificador recortada a la frase (en lugar de 30 s fijos).
# El codificador de la exportación de sherpa-onnx acepta cualquier longitud (las posiciones se recortan), así que una
# frase de 4 s puede codificarse con una ventana de 6-10 s: mucho menos cálculo, útil para corregir en la CPU.
# Uso: TURBO_DIR=... MEL=... WIN=10 [PAD=1] python3 turbo-window.py salida/<llamada>.json
#   WIN: ventana mínima en segundos (0 = longitud de la frase + PAD); la frase nunca se recorta.
# Guarda en salida/<llamada>.<clave>.json, por frase: texto y milisegundos en esta CPU (clave w<WIN>, p. ej. w10).
import sys, os, json, time, importlib.util
import numpy as np
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('turbo', os.path.join(here, '..', 'turbo-real.py'))
turbo = importlib.util.module_from_spec(spec); spec.loader.exec_module(turbo)
WIN = float(os.environ.get('WIN', '10')); PAD = float(os.environ.get('PAD', '1'))
KEY = os.environ.get('KEY', f'w{WIN:g}' + (f'p{PAD:g}' if WIN == 0 else ''))

def logmel(a, secs):
    n = int(round(secs * 100)) // 2 * 2  # tramas de 10 ms, número par (el codificador reduce a la mitad)
    a = np.concatenate([a, np.zeros(max(0, n * 160 - len(a)), np.float32)])[:n * 160]
    p = np.pad(a, (200, 200), mode='reflect')
    k = 1 + (len(p) - 400) // 160
    fr = np.lib.stride_tricks.as_strided(p, (k, 400), (p.strides[0] * 160, p.strides[0]))
    spec = np.abs(np.fft.rfft(fr * turbo.win, axis=1)) ** 2
    m = turbo.MEL @ spec[:-1].T
    l = np.log10(np.maximum(m, 1e-10)); l = np.maximum(l, l.max() - 8.0); l = (l + 4.0) / 4.0
    return l[None].astype(np.float32)[:, :, :n]

turbo.logmel = lambda a: logmel(a, min(30.0, max(WIN, len(a) / 16000 + PAD)))
f = sys.argv[1]
data = json.load(open(f))
audio = np.fromfile(f[:-5] + '.f32', np.float32)
out_f = f[:-5] + f'.{KEY}.json'
out = json.load(open(out_f)) if os.path.exists(out_f) else {}
for i, p in enumerate(data['phrases']):
    if str(i) in out: continue
    a = audio[p['offset']:p['offset'] + p['samples']]
    hint = p['liveLang'] if len(p['live'].split()) >= 3 else None
    t0 = time.time()
    text, lang = turbo.transcribe(a, hint)
    out[str(i)] = {'text': text, 'lang': lang, 'ms': round((time.time() - t0) * 1000)}
    print(data['name'], i, KEY, out[str(i)]['ms'], text[:70], flush=True)
    if i % 20 == 0: json.dump(out, open(out_f, 'w'), indent=1)
json.dump(out, open(out_f, 'w'), indent=1)
