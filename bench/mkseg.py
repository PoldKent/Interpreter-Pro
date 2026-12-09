# Arma los segmentos de prueba: limpio, telefónico con ruido, y mezclados (inglés + español en un mismo segmento).
import json, numpy as np, os
from scipy.signal import butter, sosfilt
rng = np.random.default_rng(7)
S = json.load(open('data/set.json'))
os.makedirs('data/seg', exist_ok=True)
load = lambda i: np.fromfile(f'data/{i}.f32', dtype=np.float32)
pad = lambda a: np.concatenate([np.zeros(4800, np.float32), a, np.zeros(4800, np.float32)])  # 0,3 s como el pre-roll de la app
band = butter(4, [300, 3400], btype='band', fs=16000, output='sos')
def phone(a):
    y = sosfilt(band, a).astype(np.float32)
    # ruido rosa aproximado a 12 dB de SNR (oficina / línea)
    w = rng.standard_normal(len(y)); p = np.cumsum(w); p = p - np.convolve(p, np.ones(200)/200, 'same'); p /= np.std(p) + 1e-9
    sp = np.sqrt(np.mean(y[np.abs(y) > 1e-3] ** 2)); noise = p * sp / (10 ** (12 / 20))
    return (y + noise).astype(np.float32)
segs = []
for s in S:
    a = pad(load(s['id']))
    for cond, x in (('clean', a), ('phone', phone(a))):
        sid = f"{cond}-{s['id']}"; x.astype(np.float32).tofile(f'data/seg/{sid}.f32')
        segs.append(dict(id=sid, cond=cond, lang=s['lang'], ref=s['text'], seconds=round(len(x)/16000, 2)))
for i in range(10):
    en, es = S[i], S[20 + (i * 3) % 20]
    a = np.concatenate([load(en['id']), np.zeros(8000, np.float32), load(es['id'])]) if i % 2 == 0 else np.concatenate([load(es['id']), np.zeros(8000, np.float32), load(en['id'])])
    ref = f"{en['text']} {es['text']}" if i % 2 == 0 else f"{es['text']} {en['text']}"
    sid = f'mixed-{i:02d}'; pad(a).tofile(f'data/seg/{sid}.f32')
    segs.append(dict(id=sid, cond='mixed', lang='mix', ref=ref, ref_en=en['text'], ref_es=es['text'], seconds=round(len(pad(a))/16000, 2)))
json.dump(segs, open('data/segments.json', 'w'), ensure_ascii=False, indent=1)
print(len(segs), sum(s['seconds'] for s in segs))
