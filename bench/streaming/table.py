import sys, json
sys.path.insert(0, '/tmp/rc'); from score import wer, LANG
for name in sys.argv[1:]:
    r = json.load(open(f'/tmp/rc/out/{name}.json')); E = N = 0; row = []; C = S = 0
    for f in ['call85', 'rec1', 'rec2', 'rec3']:
        if f not in r: continue
        ref = open(f'/tmp/rc/ref/{"call" if f=="call85" else f}.txt').read()
        e, n, o = wer(ref, r[f]['text'], LANG[f]); E += e; N += n; row.append(f'{f} {e/n*100:.1f}'); C += r[f]['compute']; S += r[f]['speech']
    print(f'{name:28s}', ' | '.join(row), f'| TOTAL {E/N*100:.1f}% | rtf {C/S:.3f}')
