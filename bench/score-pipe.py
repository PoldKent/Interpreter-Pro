# WER de extremo a extremo sobre el audio de prueba completo (lo que vería el usuario).
import json, sys, numpy as np, jiwer
args = sys.argv[1:]; sys.argv = sys.argv[:1]
exec(open('score.py').read().split('strategies = {}')[0])
seg2 = {s['id']: s for s in json.load(open('data/segments2.json'))}
order = json.load(open('data/pack-order.json'))
spans = []; t = 2.5
for i in order:
    n = len(np.fromfile(f'data/seg/{i}.f32', dtype=np.float32)) / 16000
    spans.append((t, t + n, i)); t += n + 2.5
def ref(s):
    if s['lang'] != 'mix': return norm(s['ref'], s['lang'])
    return norm(s['ref_en'], 'en') + ' ' + norm(s['ref_es'], 'es') if s['ref'].startswith(s['ref_en']) else norm(s['ref_es'], 'es') + ' ' + norm(s['ref_en'], 'en')
def item_of(a, b):
    best, ov = None, 0
    for k, (x, y, i) in enumerate(spans):
        o = min(b, y + 0.3) - max(a, x - 0.3)
        if o > ov: best, ov = k, o
    return best
def run(tag, filt=None, quiet=False):
    d = json.load(open(f'results/pipe-{tag}.json'))
    hyp = {k: [] for k in range(len(spans))}; extra = []
    for o in d['out']:
        k = item_of(o['t0'], o['t1'])
        for p in o['parts']:
            if filt and not filt(p, o): continue
            h = norm(p['text'], p['lang'])
            if not h: continue
            (hyp[k] if k is not None else extra).append(h)
    refs, hyps, by = [], [], {}
    for k, (x, y, i) in enumerate(spans):
        s = seg.get(i) or seg2[i]; r = ref(s); h = ' '.join(hyp[k]) or 'x'
        refs.append(r); hyps.append(h); by.setdefault(s['cond'], ([], []))[0].append(r); by[s['cond']][1].append(h)
    if extra: hyps[-1] += ' ' + ' '.join(extra)
    tot = jiwer.wer(' '.join(refs), ' '.join(hyps))
    if not quiet: print(f"{tag:28s} total {100*tot:5.1f}%  " + '  '.join(f'{c} {100*jiwer.wer(*v):5.1f}%' for c, v in by.items()) + f"  RTF {d['ms']/1000/d['seconds']:.3f}  frases {len(d['out'])}")
    return tot, refs, hyps
if __name__ == '__main__':
    for tag in args: run(tag)
