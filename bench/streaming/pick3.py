import json, sys, re, unicodedata, numpy as np
sys.path.insert(0, '/tmp/rc'); from score import wer, LANG
from lidlib import lid_text, strip, EN, ES2
A = json.load(open(f'/tmp/rc/out/{sys.argv[1]}.json')); B = json.load(open(f'/tmp/rc/out/{sys.argv[2]}.json'))
def group(toks, wins):
    out = [[] for _ in wins]
    for x in toks:
        t = x['t']; k = min(range(len(wins)), key=lambda i: 0 if wins[i][0] - 0.3 <= t <= wins[i][1] + 0.3 else min(abs(t - wins[i][0]), abs(t - wins[i][1])))
        out[k].append(x)
    return out
def text(ts): return ''.join(x['tok'] for x in ts).replace('▁', ' ').strip()
def choose(e, s, method, prev):
    te, tsx = text(e), text(s)
    if method == 'short' and prev and max(len(te.split()), len(tsx.split())) < 3: return prev
    if method == 'short': method = 'mixsticky'
    if not tsx: return 'en'
    if not te: return 'es'
    me = np.mean([x['lp'] for x in e]); ms = np.mean([x['lp'] for x in s])
    se, ss = lid_text({'en': {'text': te}, 'es': {'text': tsx}})
    sc = {'prob': me - ms, 'text': se - ss, 'mix': (se - ss) * 2 + (me - ms)}[method.replace('sticky', '')]
    if 'sticky' in method: sc += 0.3 if prev == 'en' else -0.3
    return 'en' if sc >= 0 else 'es'
for method in ['oracle', 'mix', 'mixsticky', 'short']:
    E = N = 0; row_s = []; wrong = 0; tot = 0
    for f in ['call85', 'rec1', 'rec2', 'rec3']:
        wins = json.load(open(f'/tmp/rc/seg-{f}/times.json'))
        ge, gs = group(A[f]['toks'], wins), group(B[f]['toks'], wins)
        prev = LANG[f]; out = []; prev_out = None
        for e, s in zip(ge, gs):
            L = LANG[f] if method == 'oracle' else choose(e, s, method, prev)
            seg = ''.join(x['tok'] for x in (e if L == 'en' else s)).replace('▁', ' ')
            if out and L != prev_out: out.append('\n')
            out.append(seg); prev_out = L; prev = L; tot += 1; wrong += L != LANG[f]
        ref = open(f'/tmp/rc/ref/{"call" if f=="call85" else f}.txt').read()
        e_, n, o = wer(ref, ''.join(out), LANG[f]); E += e_; N += n; row_s.append(f'{f} {e_/n*100:.1f}')
    print(f'{method:10s}', ' | '.join(row_s), f'| TOTAL {E/N*100:.1f}% | other-lang picks {wrong}/{tot}')
