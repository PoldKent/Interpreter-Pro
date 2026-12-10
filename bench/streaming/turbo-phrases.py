# Whisper large-v3-turbo (int8, export de sherpa-onnx, en CPU) sobre las frases que guardó kroko-phrases.mjs,
# con la misma pista de idioma que la aplicación: el idioma del texto en vivo de Kroko si tenía 3 palabras o más.
# Uso: TURBO_DIR=... MEL=.../mel_filters.npz python3 turbo-phrases.py salida/<llamada>.json
# Añade a cada frase: whisper (texto), wlang (idioma) y wms (milisegundos en esta CPU; en GPU es otra cosa).
import sys, os, json, time, importlib.util
import numpy as np
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('turbo', os.path.join(here, '..', 'turbo-real.py'))
turbo = importlib.util.module_from_spec(spec); spec.loader.exec_module(turbo)

f = sys.argv[1]
data = json.load(open(f))
audio = np.fromfile(f[:-5] + '.f32', np.float32)
for i, p in enumerate(data['phrases']):
    if 'whisper' in p: continue
    a = audio[p['offset']:p['offset'] + p['samples']]
    hint = p['liveLang'] if len(p['live'].split()) >= 3 else None
    t0 = time.time()
    text, lang = turbo.transcribe(a, hint)
    p.update(whisper=text, wlang=lang, wms=round((time.time() - t0) * 1000))
    print(data['name'], i, lang, text[:70], flush=True)
    if i % 20 == 0: json.dump(data, open(f, 'w'), indent=1)
json.dump(data, open(f, 'w'), indent=1)
