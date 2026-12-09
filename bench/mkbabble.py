# Voces de fondo (4 personas) a distintas relaciones señal/ruido, en banda telefónica: python3 mkbabble.py 6 10 15
import json, sys, os, numpy as np
from scipy.signal import butter, sosfilt
S = json.load(open('data/set.json'))
load = lambda i: np.fromfile(f'data/{i}.f32', dtype=np.float32)
pad = lambda a: np.concatenate([np.zeros(4800, np.float32), a, np.zeros(4800, np.float32)])
band = butter(4, [300, 3400], btype='band', fs=16000, output='sos')
def rms(x): v = x[np.abs(x) > 1e-3]; return np.sqrt(np.mean(v ** 2)) if len(v) else 1e-6
for snr in map(float, sys.argv[1:]):
    rng = np.random.default_rng(11)  # mismas voces de fondo que la prueba de 3 dB
    d = f'data/seg-b{int(snr)}'; os.makedirs(d, exist_ok=True)
    for s in S:
        a = pad(load(s['id'])); n = len(a)
        others = [x['id'] for x in S if x['id'] != s['id']]; b = np.zeros(n, np.float32)
        for k in rng.choice(len(others), 4, replace=False):
            o = load(others[k]); o = np.tile(o, n // len(o) + 1)[:n]; b += np.roll(o, rng.integers(n))
        y = sosfilt(band, a + b * rms(a) / rms(b) / (10 ** (snr / 20))).astype(np.float32)
        y.tofile(f"{d}/hard-{s['id']}.f32")
    print(d)
