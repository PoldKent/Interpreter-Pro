# Continuous streaming of one model over a whole file; records every token with absolute time, logprob, and the fed position when it first appeared (latency).
import sys, os, json, time, glob, numpy as np, soundfile as sf, sherpa_onnx
pat, name = sys.argv[1], sys.argv[2]
files = sys.argv[3].split(',') if len(sys.argv) > 3 else ['call85', 'rec1', 'rec2', 'rec3']
T = int(os.environ.get('T', '1')); LANG = os.environ.get('LANG_OPT', 'none'); STEP = int(os.environ.get('STEP', '1600'))
d = glob.glob(f'/tmp/models/{pat}')[0]; g = lambda n: glob.glob(f'{d}/{n}*.onnx')[0]
rec = sherpa_onnx.OnlineRecognizer.from_transducer(tokens=f'{d}/tokens.txt', encoder=g('encoder'), decoder=g('decoder'), joiner=g('joiner'), num_threads=T, enable_endpoint_detection=True, rule1_min_trailing_silence=2.4, rule2_min_trailing_silence=float(os.environ.get('R2', '0.8')), rule3_min_utterance_length=20, decoding_method=os.environ.get('DEC','greedy_search'), max_active_paths=int(os.environ.get('MAP','4')))
res = {}
for f in files:
    a, sr = sf.read(f'/tmp/rc/{f}.wav', dtype='float32')
    s = rec.create_stream()
    if LANG != 'none': s.set_option('language', LANG)
    toks = []; cur = []; ms = 0; seg_off = 0.0; lines = []
    def harvest(pos, final=False):
        global cur
        r = rec.get_result_all(s)
        tk, ts, yp = list(r.tokens), list(r.timestamps), list(r.ys_probs) if r.ys_probs else [0.0] * len(r.tokens)
        # tokens can be revised only at the tail in greedy search? keep first-seen position per index
        for k in range(len(tk)):
            if k < len(cur):
                if cur[k]['tok'] != tk[k]: cur[k].update(tok=tk[k], seen=pos)
                cur[k]['lp'] = yp[k] if k < len(yp) else 0
            else:
                cur.append({'tok': tk[k], 't': (r.start_time if hasattr(r, 'start_time') else 0) + ts[k] if k < len(ts) else pos, 'lp': yp[k] if k < len(yp) else 0, 'seen': pos})
        del cur[len(tk):]
        return r.text
    for i in range(0, len(a), STEP):
        s.accept_waveform(16000, a[i:i + STEP]); pos = min(len(a), i + STEP) / 16000
        t0 = time.perf_counter()
        while rec.is_ready(s): rec.decode_stream(s)
        ms += time.perf_counter() - t0
        txt = harvest(pos)
        if rec.is_endpoint(s):
            if txt.strip(): lines.append(txt.strip())
            toks += cur; cur = []; rec.reset(s)
    s.input_finished()
    while rec.is_ready(s): rec.decode_stream(s)
    txt = harvest(len(a) / 16000)
    if txt.strip(): lines.append(txt.strip())
    toks += cur
    res[f] = {'text': '\n'.join(lines), 'toks': toks, 'compute': ms, 'speech': len(a) / 16000}
    lat = [x['seen'] - x['t'] for x in toks]
    print(f, f'rtf {ms/(len(a)/16000):.3f}', 'lat p50/p90', np.percentile(lat, 50).round(2), np.percentile(lat, 90).round(2), flush=True)
json.dump(res, open(f'/tmp/rc/out/{name}.json', 'w'), ensure_ascii=False)
