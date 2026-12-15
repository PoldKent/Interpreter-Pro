# Genera el audio de la prueba exigente (audio/prueba-exigente.wav) y su referencia (ref.json) a partir de script.py.
# Requisitos: sherpa-onnx < 2 (trae espeak-ng para piper), numpy, scipy, y las voces piper de los releases «tts-models»
# de k2-fsa/sherpa-onnx (vits-piper-<voz>.tar.bz2) descomprimidas en la carpeta VOICES.
# Uso: VOICES=/ruta/voces python3 gen.py carpeta-salida
# Piper no es determinista (ruido de la voz): cada ejecución da un audio algo distinto. El audio publicado y su
# referencia en js/bench-ref.js y en el programa de Windows son los de la versión 1.1.4; no se mezclen.
import os, sys, json, numpy as np, sherpa_onnx, wave
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from script import D, LANG, VOICE, BABBLE_EN, BABBLE_ES
VOICES = os.environ.get('VOICES', 'voces'); OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
from scipy.signal import resample_poly, butter, sosfilt
SR = 16000
tts = {}
def get(v):
    if v not in tts:
        d = f'{VOICES}/vits-piper-{v}'
        cfg = sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=f'{d}/{v}.onnx', tokens=f'{d}/tokens.txt', data_dir=f'{d}/espeak-ng-data'), num_threads=4))
        tts[v] = sherpa_onnx.OfflineTts(cfg)
    return tts[v]
def say(v, sid, speed, text):
    a = get(v).generate(text, sid=sid, speed=1.0/speed if False else speed)
    x = np.array(a.samples, dtype=np.float32)
    if a.sample_rate != SR:
        from math import gcd; g = gcd(int(a.sample_rate), SR); x = resample_poly(x, SR // g, a.sample_rate // g).astype(np.float32)
    # recorta silencios de los extremos
    th = 0.01 * np.max(np.abs(x)); idx = np.where(np.abs(x) > th)[0]
    x = x[max(0, idx[0] - 800): idx[-1] + 800]
    return x / (np.max(np.abs(x)) + 1e-9) * 0.5
rng = np.random.default_rng(7)
phone = butter(4, [300, 3400], btype='band', fs=SR, output='sos')
pieces, segs, t = [], [], 0.0
for role, text, sec, gap in D:
    v, sid, speed = VOICE[role]
    # speed en sherpa: >1 más rápido. VOICE guarda «length scale» (menos = más rápido)
    x = say(v, sid, 1.0 / speed, text)
    if role == 'HIJA':  # por altavoz del teléfono: banda telefónica, saturación leve, más bajo
        x = sosfilt(phone, x).astype(np.float32); x = np.tanh(3 * x) / 3; x = x / (np.max(np.abs(x)) + 1e-9) * 0.35
    g = np.zeros(int(gap * SR), np.float32)
    pieces += [g, x]; t += len(g) / SR
    segs.append({'lang': LANG[role], 'start': round(t, 2), 'end': round(t + len(x) / SR, 2), 'text': text, 'sec': sec, 'role': role}); t += len(x) / SR
pieces.append(np.zeros(SR, np.float32))
y = np.concatenate(pieces)
# Ruido: sección 2 = sala de espera (murmullo de otras voces + ventilación); sección 3 = ventilación más baja.
def rms(a): return float(np.sqrt(np.mean(a ** 2)) + 1e-12)
speech_rms = rms(y[y != 0]) if np.any(y) else 0.1
s2 = [s for s in segs if s['sec'] == 2]; a2, b2 = int((s2[0]['start'] - 0.3) * SR), int((s2[-1]['end'] + 0.2) * SR)
bab = np.zeros(b2 - a2, np.float32)
voices = [('en_US-joe-medium', 0, BABBLE_EN), ('es_ES-carlfm-x_low', 0, BABBLE_ES), ('es_ES-sharvard-medium', 1, BABBLE_ES[::-1]), ('en_US-joe-medium', 0, BABBLE_EN[::-1])]
for v, sid, sents in voices:
    pos = int(rng.uniform(0, SR))
    k = 0
    while pos < len(bab):
        z = say(v, sid, 1.0, sents[k % len(sents)]); k += 1
        n = min(len(z), len(bab) - pos); bab[pos:pos + n] += z[:n]; pos += n + int(rng.uniform(0.2, 1.0) * SR)
bab = bab / rms(bab) * speech_rms * 10 ** (-12 / 20)   # murmullo a 12 dB por debajo de la voz
pink = np.cumsum(rng.standard_normal(len(y))).astype(np.float32); pink -= np.convolve(pink, np.ones(400) / 400, 'same'); pink = pink / rms(pink)
noise = np.zeros_like(y)
noise += pink * speech_rms * 10 ** (-30 / 20)
noise[a2:b2] += bab + pink[a2:b2] * speech_rms * 10 ** (-24 / 20)
y = y + noise
y = y / np.max(np.abs(y)) * 0.89
pcm = (y * 32767).astype('<i2')
with wave.open(os.path.join(OUT, 'prueba-exigente.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
json.dump({'segundos': round(len(y) / SR, 1), 'segments': segs}, open(os.path.join(OUT, 'ref.json'), 'w'), ensure_ascii=False, indent=1)
print(len(y) / SR, 'seg', len(segs), 'palabras', sum(len(s['text'].split()) for s in segs))
