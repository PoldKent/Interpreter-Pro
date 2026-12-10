import json, re, sys, unicodedata, jiwer, os
EMPTY_W = bool(int(__import__('os').environ.get('EMPTY_W','1')))
exec(open('/tmp/real/score5.py').read().split('sets=')[0])
refs = {'call': ('en', '/tmp/real/ref.txt'), 'rec1': ('es', '/tmp/real/ref-rec1.txt'), 'rec2': ('en', '/tmp/real/ref-rec2.txt'), 'rec3': ('en', '/tmp/real/ref-rec3.txt')}
def words(t):
    t = unicodedata.normalize('NFD', t.lower()); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return [w for w in re.sub(r"[^a-z0-9 ]+", " ", t).split() if len(w) > 1]
def dice(a, b):
    A, B = set(words(a)), set(words(b))
    if not A or not B: return None
    return 2 * len(A & B) / (len(A) + len(B))
def hybrid(pk, wh):
    out = []; agree = []; trusted = True; used = 0
    for p, w in zip(pk, wh):
        if not w.strip(): out.append(p); continue
        wc = re.sub(r'\*[^*]*\*|\[[^\]]*\]|\([^)]*\)', ' ', w)
        if not p.strip(): out.append(wc if (trusted and len(words(wc)) >= 3) else p); continue
        s = dice(p, w)
        if len(words(p)) >= 3 and len(words(w)) >= 3:
            agree.append(s >= 0.25); agree = agree[-10:]
            if trusted and len(agree) >= 6 and agree.count(False) / len(agree) >= 0.6: trusted = False
        short = len(words(p)) <= 2 and set(words(p)) <= set(words(w))
        ok = trusted and s is not None and (s >= 0.25 or short)
        out.append(w if ok else p); used += ok
    return out, used
tot = {'pk': [0, 0], 'wh': [0, 0], 'hy': [0, 0]}
for k, (lang, ref) in refs.items():
    f = f'/tmp/turbo/t-{k}.json'
    if not os.path.exists(f): continue
    R = clean(norm(open(ref).read(), lang))
    pk = [x[0] for x in json.load(open(f'/tmp/real/r-sg-{k}-fast.json'))]
    wh = [x[0] for x in json.load(open(f)) ['res']]
    n = min(len(pk), len(wh)); pk, wh = pk[:n], wh[:n]
    hy, used = hybrid(pk, wh)
    row = [k, f'{n} frases']
    for name, h in [('pk', pk), ('wh', wh), ('hy', hy)]:
        o = jiwer.process_words(R, clean(norm(' '.join(h), lang)))
        e = o.substitutions + o.deletions + o.insertions; tot[name][0] += e; tot[name][1] += len(R.split())
        row.append(f'{name} {o.wer*100:.1f}%')
    print(' | '.join(row), f'| whisper usado {used}/{n}')
print('TOTAL', ' | '.join(f'{k} {e/N*100:.1f}%' for k, (e, N) in tot.items() if N))
