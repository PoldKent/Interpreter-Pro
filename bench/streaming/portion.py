import json, sys, jiwer, numpy as np, io, contextlib
sys.path.insert(0, '/tmp/rc'); from score import norm, wer
def portion_hyp(hyp):
    R = norm(open('/tmp/rc/ref/call.txt').read()); H = norm(hyp)
    P = norm(open('/tmp/rc/ref/lc-part.txt').read())
    start = len(R) - len(P); assert R[start:] == P
    o = jiwer.process_words(' '.join(R), ' '.join(H))
    hs = None
    for c in o.alignments[0]:
        if c.ref_end_idx > start and c.type != 'insert':
            hs = c.hyp_start_idx + (max(0, start - c.ref_start_idx) if c.type in ('equal', 'substitute') else 0); break
    return ' '.join(H[hs:])
if __name__ == '__main__':
    with contextlib.redirect_stdout(io.StringIO()):
        sys.argv = ['x', 'cen', 'ces']; import pick3 as pick2
    from pick3 import group, text, choose
    A = json.load(open('/tmp/rc/out/cen.json')); B = json.load(open('/tmp/rc/out/ces.json'))
    wins = json.load(open('/tmp/rc/seg-call85/times.json')); prev = 'en'; out = []
    for e, s in zip(group(A['call85']['toks'], wins), group(B['call85']['toks'], wins)):
        L = choose(e, s, 'mixsticky', prev); prev = L; out.append(text(e if L == 'en' else s))
    cands = {'Live Captions': open('/tmp/rc/ref/lc-hyp.txt').read(), 'Kroko EN+ES (eleccion por frase)': '\n'.join(out), 'Kroko EN continuo': A['call85']['text'],
             'Parakeet (app)': json.load(open('/tmp/rc/out/pk05.json'))['call85']['text'], 'Nemotron 3.5 560ms': json.load(open('/tmp/rc/out/nm560.json'))['call85']['text']}
    ref = open('/tmp/rc/ref/lc-part.txt').read()
    for k, h in cands.items():
        hp = h if k == 'Live Captions' else portion_hyp(h)
        e, n, o = wer(ref, hp, trim=False); print(f'{k:34s} {e/n*100:.1f}%  S/D/I {o}')
