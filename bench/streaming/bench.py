import sys, os, json, time, glob, numpy as np, soundfile as sf, sherpa_onnx
M = '/tmp/models'
mode, name = sys.argv[1], sys.argv[2]
files = sys.argv[3].split(',') if len(sys.argv) > 3 else ['call85', 'rec1', 'rec2', 'rec3']
T = int(os.environ.get('T', '4')); LANG = os.environ.get('LANG_OPT', 'auto')
res = {}
if mode == 'parakeet':
    d = f'{M}/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8'
    rec = sherpa_onnx.OfflineRecognizer.from_transducer(tokens=f'{d}/tokens.txt', encoder=f'{d}/encoder.int8.onnx', decoder=f'{d}/decoder.int8.onnx', joiner=f'{d}/joiner.int8.onnx', num_threads=T, model_type='nemo_transducer', blank_penalty=float(os.environ.get('BP', '0')))
    for f in files:
        segs = sorted(glob.glob(f'/tmp/rc/seg-{f}/*.f32')); out = []; ms = 0; dur = 0
        for p in segs:
            a = np.fromfile(p, dtype=np.float32); dur += len(a) / 16000
            a = np.concatenate([np.zeros(4800, np.float32), a, np.zeros(9600, np.float32)])
            t0 = time.perf_counter(); s = rec.create_stream(); s.accept_waveform(16000, a); rec.decode_stream(s); ms += time.perf_counter() - t0
            out.append(s.result.text.strip())
        res[f] = {'text': '\n'.join(out), 'compute': ms, 'speech': dur}
        print(f, f'rtf {ms/dur:.3f}', flush=True)
else:
    d = glob.glob(f'{M}/{mode}')[0]
    rec = sherpa_onnx.OnlineRecognizer.from_transducer(tokens=f'{d}/tokens.txt', encoder=glob.glob(f'{d}/encoder*.onnx')[0], decoder=glob.glob(f'{d}/decoder*.onnx')[0], joiner=glob.glob(f'{d}/joiner*.onnx')[0], num_threads=T, enable_endpoint_detection=True, rule1_min_trailing_silence=2.4, rule2_min_trailing_silence=float(os.environ.get('R2', '1.0')), rule3_min_utterance_length=20)
    STEP = 1600
    for f in files:
        a, sr = sf.read(f'/tmp/rc/{f}.wav', dtype='float32')
        s = rec.create_stream()
        if LANG != 'none': s.set_option('language', LANG)
        lines = []; ms = 0; lat = []; seen = 0; pos = 0
        def flush_partial():
            global seen
            r = rec.get_result_all(s) if False else None
        for i in range(0, len(a), STEP):
            s.accept_waveform(16000, a[i:i + STEP]); pos = min(len(a), i + STEP) / 16000
            t0 = time.perf_counter()
            while rec.is_ready(s): rec.decode_stream(s)
            ms += time.perf_counter() - t0
            r = rec.get_result_all(s) if hasattr(rec, 'get_result_all') else None
            toks = list(r.timestamps) if r is not None else []
            for k in range(seen, len(toks)): lat.append(pos - (toks[k] + rec.start_time(s) if False else toks[k]))
            seen = max(seen, len(toks))
            if rec.is_endpoint(s):
                txt = rec.get_result(s).strip()
                if txt: lines.append(txt)
                rec.reset(s); seen = 0
        s.input_finished()
        while rec.is_ready(s): rec.decode_stream(s)
        txt = rec.get_result(s).strip()
        if txt: lines.append(txt)
        res[f] = {'text': '\n'.join(lines), 'compute': ms, 'speech': len(a) / 16000, 'lat': lat}
        print(f, f'rtf {ms/(len(a)/16000):.3f}', flush=True)
json.dump(res, open(f'/tmp/rc/out/{name}.json', 'w'), ensure_ascii=False, indent=0)
