import json, sys, io, contextlib, csv, jiwer, numpy as np
sys.path.insert(0, '/tmp/rc'); from score import norm
with contextlib.redirect_stdout(io.StringIO()):
    sys.argv = ['x', 'cen', 'ces']; import pick3 as P
rows = list(csv.DictReader(open('/mnt/project-files/benchmark/referencia.tsv'), delimiter='\t'))
R = []; C = []
for r in rows:
    w = norm(r['texto']); R += w; C += [r['condicion']] * len(w)
def score(hyp, label):
    H = norm(hyp); o = jiwer.process_words(' '.join(R), ' '.join(H))
    err = {c: 0 for c in set(C)}; last = 0
    for c in o.alignments[0]:
        if c.type in ('substitute', 'delete'):
            for i in range(c.ref_start_idx, c.ref_end_idx): err[C[i]] += 1
            if c.type == 'substitute' and (c.hyp_end_idx - c.hyp_start_idx) > (c.ref_end_idx - c.ref_start_idx): pass
        if c.type == 'insert': err[C[min(len(C) - 1, c.ref_start_idx)]] += c.hyp_end_idx - c.hyp_start_idx
    n = {c: C.count(c) for c in set(C)}
    print(f'{label:28s}', ' | '.join(f'{c} {err[c]/n[c]*100:.1f}' for c in sorted(n)), f'| TOTAL {sum(err.values())/len(R)*100:.1f}%')
A = json.load(open('/tmp/rc/out/pen.json'))['pack']; B = json.load(open('/tmp/rc/out/pes.json'))['pack']
wins = json.load(open('/tmp/rc/seg-pack/times.json'))
for method in ['oracle_none', 'mixsticky', 'short']:
    if method == 'oracle_none': continue
    prev = None; out = []; prev_out = None
    for e, s in zip(P.group(A['toks'], wins), P.group(B['toks'], wins)):
        L = P.choose(e, s, method, prev)
        seg = ''.join(x['tok'] for x in (e if L == 'en' else s)).replace('▁', ' ')
        if out and L != prev_out: out.append('\n')
        out.append(seg); prev_out = L; prev = L
    score(''.join(out), f'Kroko EN+ES {method}')
score(A['text'], 'Kroko EN solo'); score(B['text'], 'Kroko ES solo')
score(json.load(open('/tmp/rc/out/pkpack.json'))['pack']['text'], 'Parakeet (app)')
