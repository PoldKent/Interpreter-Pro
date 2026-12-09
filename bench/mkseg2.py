# Segmentos difíciles: llamada con voces de fondo (babble) a 3 dB, y división de frases en la pausa interna más larga.
import json, numpy as np
from scipy.signal import butter, sosfilt
rng = np.random.default_rng(11)
S = json.load(open('data/set.json')); seg = json.load(open('data/segments.json'))
load = lambda i: np.fromfile(f'data/{i}.f32', dtype=np.float32)
pad = lambda a: np.concatenate([np.zeros(4800, np.float32), a, np.zeros(4800, np.float32)])
band = butter(4, [300, 3400], btype='band', fs=16000, output='sos')
def babble(n, exclude):
    others = [s['id'] for s in S if s['id'] != exclude]
    out = np.zeros(n, np.float32)
    for k in rng.choice(len(others), 4, replace=False):
        b = load(others[k]); b = np.tile(b, n // len(b) + 1)[:n]; out += np.roll(b, rng.integers(n))
    return out
def rms(x): v = x[np.abs(x) > 1e-3]; return np.sqrt(np.mean(v ** 2)) if len(v) else 1e-6
out = []
for s in S:
    a = pad(load(s['id'])); b = babble(len(a), s['id'])
    y = a + b * rms(a) / rms(b) / (10 ** (3 / 20))
    y = sosfilt(band, y).astype(np.float32)
    sid = f"hard-{s['id']}"; y.tofile(f'data/seg/{sid}.f32')
    out.append(dict(id=sid, cond='hard', lang=s['lang'], ref=s['text'], seconds=round(len(y) / 16000, 2)))
# División en la pausa interna más larga (marcos de 30 ms, umbral relativo), como podría hacerlo la app.
def split_point(x):
    f = 480; n = len(x) // f; e = np.array([np.sqrt(np.mean(x[i*f:(i+1)*f] ** 2)) for i in range(n)])
    thr = max(np.percentile(e, 20) * 2.5, e.max() * 0.03)
    lo, hi = int(n * 0.2), int(n * 0.8); best = (0, None); run = 0
    for i in range(lo, hi):
        run = run + 1 if e[i] < thr else 0
        if run > best[0]: best = (run, i - run // 2)
    return best[0] * 30, (best[1] or n // 2) * f
for s in seg:
    if s['cond'] not in ('mixed', 'phone'): continue
    x = np.fromfile(f"data/seg/{s['id']}.f32", dtype=np.float32)
    gap, p = split_point(x)
    for part, y in (('a', x[:p]), ('b', x[p:])):
        sid = f"split-{s['id']}-{part}"; y.tofile(f'data/seg/{sid}.f32')
        out.append(dict(id=sid, cond='split', parent=s['id'], part=part, gap_ms=gap, lang=s['lang'], ref='', seconds=round(len(y) / 16000, 2)))
json.dump(out, open('data/segments2.json', 'w'), ensure_ascii=False, indent=1)
print(len(out), [ (o['parent'], o['gap_ms']) for o in out if o['cond']=='split' and o['part']=='a'][:50:4])
