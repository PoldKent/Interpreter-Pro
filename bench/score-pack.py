# WER del paquete de prueba (el mismo audio que se puede reproducir con Live Captions).
import json, sys, jiwer, re
sys_argv = sys.argv; sys.argv = sys.argv[:1]
exec(open('score.py').read().split('strategies = {}')[0])
seg2 = {s['id']: s for s in json.load(open('data/segments2.json'))}
order = json.load(open('data/pack-order.json'))
R = lambda n: {r['id']: r for r in json.load(open(f'results/{n}.json'))}
mb, ms, mb2, ms2 = R('moonshine-en-base-node'), R('moonshine-es-base-node'), R('moonshine-en-base-node-x'), R('moonshine-es-base-node-x')
def best(E, S, i):
    en = (E[i]['score'] if letters(E[i]['text']) else -1e9, E[i]['text'], 'en'); es = (S[i]['score'] if letters(S[i]['text']) else -1e9, S[i]['text'], 'es')
    return (en, es) if en[0] >= es[0] else (es, en)
def ref(s):
    if s['lang'] != 'mix': return norm(s['ref'], s['lang'])
    return norm(s['ref_en'], 'en') + ' ' + norm(s['ref_es'], 'es') if s['ref'].startswith(s['ref_en']) else norm(s['ref_es'], 'es') + ' ' + norm(s['ref_en'], 'en')
refs, hyps, by = [], [], {}
for i in order:
    s = seg.get(i) or seg2[i]; E, S = (mb, ms) if i in seg else (mb2, ms2)
    b, o = best(E, S, i); h = norm(b[1], b[2])
    secs = s['seconds']; cps = len(b[1]) / secs; margin = b[0] - o[0]
    if i in seg and secs >= 3 and letters(b[1]) and (cps < 11 or margin < 0.6):
        a, c = best(mb2, ms2, f'split-{i}-a')[0], best(mb2, ms2, f'split-{i}-b')[0]
        if a[2] != c[2] and letters(a[1]) and letters(c[1]): h = norm(a[1], a[2]) + ' ' + norm(c[1], c[2])
    refs.append(ref(s)); hyps.append(h or 'x'); by.setdefault(s['cond'], ([], []))[0].append(refs[-1]); by[s['cond']][1].append(hyps[-1])
print('Total', f'{100*jiwer.wer(refs, hyps):.1f}%', {k: f'{100*jiwer.wer(*v):.1f}%' for k, v in by.items()})
