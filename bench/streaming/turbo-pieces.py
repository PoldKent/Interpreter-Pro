# Whisper large-v3-turbo (int8, sherpa-onnx, en CPU) sobre los tramos de split-pieces.mjs, cada uno con su idioma,
# como el proceso de Whisper de la aplicación con kind 'parts' (los tramos de menos de 0,3 s se quedan vacíos).
# Uso: TURBO_DIR=... MEL=.../mel_filters.npz python3 turbo-pieces.py carpeta/<llamada>.json
import sys, os, json, importlib.util, numpy as np
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('turbo', os.path.join(here, '..', 'turbo-real.py'))
turbo = importlib.util.module_from_spec(spec); spec.loader.exec_module(turbo)
f = sys.argv[1]
audio = np.fromfile(f[:-5] + '.f32', np.float32)
reqs = json.load(open(f[:-5] + '.pieces-req.json'))
out = f[:-5] + '.pieces.json'
res = json.load(open(out)) if os.path.exists(out) else {}
for r in reqs:
    k = f"{r['id']}:{r['offset']}:{r['samples']}:{r['lang']}"
    if k in res: continue
    a = audio[r['offset']:r['offset'] + r['samples']]
    res[k] = turbo.transcribe(a, r['lang'])[0] if r['samples'] >= 4800 else ''
    print(r['id'], r['lang'], res[k][:70], flush=True)
    json.dump(res, open(out, 'w'))
