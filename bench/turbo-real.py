# Whisper large-v3-turbo (int8, export de sherpa-onnx) sobre las frases de la app; idioma por LID en/es como la app.
import sys, os, json, base64, time, numpy as np, onnxruntime as ort
D = os.environ.get('TURBO_DIR', '/tmp/turbo/sherpa-onnx-whisper-turbo/')
so = ort.SessionOptions(); so.intra_op_num_threads = 4
enc = ort.InferenceSession(D + 'turbo-encoder.int8.onnx', so, providers=['CPUExecutionProvider'])
dec = ort.InferenceSession(D + 'turbo-decoder.int8.onnx', so, providers=['CPUExecutionProvider'])
meta = enc.get_modelmeta().custom_metadata_map
SOT, EOT, TR, NOTS = int(meta['sot']), int(meta['eot']), int(meta['transcribe']), int(meta['no_timestamps'])
codes = meta['all_language_codes'].split(','); ltok = [int(x) for x in meta['all_language_tokens'].split(',')]
LANG = dict(zip(codes, ltok)); EN, ES = LANG['en'], LANG['es']
vocab = {}
for line in open(D + 'turbo-tokens.txt', encoding='utf-8'):
    p = line.split()
    if len(p) == 2: vocab[int(p[1])] = base64.b64decode(p[0])
    elif len(p) == 1: vocab[int(p[0])] = b''
MEL = np.load(os.environ.get('MEL', '/tmp/turbo/mel_filters.npz'))['mel_128']
win = np.hanning(401)[:-1].astype(np.float32)
def logmel(a):
    a = np.concatenate([a, np.zeros(max(0, 480000 - len(a)), np.float32)])[:480000]
    p = np.pad(a, (200, 200), mode='reflect')
    n = 1 + (len(p) - 400) // 160
    fr = np.lib.stride_tricks.as_strided(p, (n, 400), (p.strides[0] * 160, p.strides[0]))
    spec = np.abs(np.fft.rfft(fr * win, axis=1)) ** 2
    m = MEL @ spec[:-1].T
    l = np.log10(np.maximum(m, 1e-10)); l = np.maximum(l, l.max() - 8.0); l = (l + 4.0) / 4.0
    return l[None].astype(np.float32)[:, :, :3000]
def transcribe(a, hint=None):
    ck, cv = enc.run(None, {'mel': logmel(a)})
    kc = np.zeros((4, 1, 448, 1280), np.float32); vc = np.zeros_like(kc)
    lg, kc, vc = dec.run(None, {'tokens': np.array([[SOT]], np.int64), 'in_n_layer_self_k_cache': kc, 'in_n_layer_self_v_cache': vc, 'n_layer_cross_k': ck, 'n_layer_cross_v': cv, 'offset': np.array([0], np.int64)})
    lang = 'es' if lg[0, -1, ES] > lg[0, -1, EN] else 'en'
    if hint in ('en', 'es'): lang = hint
    kc = np.zeros_like(kc); vc = np.zeros_like(vc)
    toks = [SOT, LANG[lang], TR, NOTS]; out = []
    lg, kc, vc = dec.run(None, {'tokens': np.array([toks], np.int64), 'in_n_layer_self_k_cache': kc, 'in_n_layer_self_v_cache': vc, 'n_layer_cross_k': ck, 'n_layer_cross_v': cv, 'offset': np.array([0], np.int64)})
    off = len(toks); maxn = min(200, int(np.ceil(len(a) / 16000 * 7)) + 10)
    for _ in range(maxn):
        l = lg[0, -1].astype(np.float64).copy()
        for t in set(out): l[t] = l[t] * 1.1 if l[t] < 0 else l[t] / 1.1
        l[SOT:] = -1e9; l[EOT] = lg[0, -1, EOT]
        t = int(np.argmax(l))
        if t == EOT: break
        out.append(t)
        lg, kc, vc = dec.run(None, {'tokens': np.array([[t]], np.int64), 'in_n_layer_self_k_cache': kc, 'in_n_layer_self_v_cache': vc, 'n_layer_cross_k': ck, 'n_layer_cross_v': cv, 'offset': np.array([off], np.int64)})
        off += 1
    return b''.join(vocab.get(t, b'') for t in out).decode('utf-8', 'replace').strip(), lang
if __name__ == '__main__':
    name = sys.argv[1]; d = f'/tmp/real/sg-{name}-fast/'
    fs = sorted(f for f in os.listdir(d) if f.endswith('.f32'))
    res = []; t0 = time.time(); sec = 0
    for f in fs:
        a = np.fromfile(d + f, np.float32); sec += len(a) / 16000
        res.append(transcribe(a)); print(len(res), res[-1], flush=True)
    json.dump({'res': res, 'secs': sec, 'wall': time.time() - t0}, open(f'/tmp/turbo/t-{name}.json', 'w'))
