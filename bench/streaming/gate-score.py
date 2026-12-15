# Puntúa las salidas de gate-sim.mjs (pausa en silencios largos) con y sin pausa.
#   Llamadas reales: score.py (lang según LANG; la consulta médica con 'mix' y langsplit.py para inglés/español).
#   Casos sintéticos de gate-cases.py: WER global ('mix'), inglés y español estrictos (cada parte con el idioma que
#   eligió la app, como el informe de prueba.html) y primeras palabras perdidas (la primera palabra de cada
#   intervención, omitida en la alineación).
# Uso: python3 gate-score.py carpeta-referencias-reales carpeta-casos salida-off salida-on [salida-reset ...]
import json, os, sys, jiwer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
_argv = sys.argv; sys.argv = ['x']
from score import wer, norm, LANG
from langsplit import split
sys.argv = _argv

REAL, CASES, *OUTS = sys.argv[1:]
REFNAME = {'call85': 'call.txt', 'rec1': 'rec1.txt', 'rec2': 'rec2.txt', 'rec3': 'rec3.txt', 'medica': 'medica.txt'}

def first_words_lost(ref_segs, hyp):
    rw, firsts = [], []
    for s in ref_segs:
        w = norm(s['text'], s['lang'])
        firsts.append(len(rw)); rw.extend(w)
    hw = norm(hyp, 'mix') or ['x']
    o = jiwer.process_words(' '.join(rw), ' '.join(hw))
    deleted = set()
    for c in o.alignments[0]:
        if c.type == 'delete': deleted.update(range(c.ref_start_idx, c.ref_end_idx))
    return sum(1 for i in firsts if i in deleted)

def row(name, vals):
    print(f'{name:<10}' + ''.join(f'{v:>22}' for v in vals))

print('Llamadas reales (WER; médica: global | inglés | español)')
row('', [os.path.basename(o.rstrip('/')) for o in OUTS])
tot = {o: [0, 0] for o in OUTS}
for name in ['call85', 'rec2', 'rec3', 'rec1', 'medica']:
    if not all(os.path.exists(os.path.join(o, name + '.txt')) for o in OUTS): continue
    ref = open(os.path.join(REAL, REFNAME[name])).read()
    vals = []
    for o in OUTS:
        hyp = open(os.path.join(o, name + '.txt')).read()
        e, n, _ = wer(ref, hyp, LANG[name]); tot[o][0] += e; tot[o][1] += n
        info = json.load(open(os.path.join(o, name + '.json')))
        txt = f'{e / n * 100:.1f}%'
        if name == 'medica':
            sp = split(ref, hyp); txt += f" ({sp['en'][0] / sp['en'][1] * 100:.1f}/{sp['es'][0] / sp['es'][1] * 100:.1f})"
        txt += f" s{info['saved'] * 100:.0f}%"
        vals.append(txt)
    row(name, vals)
row('total', [f'{t[0] / max(1, t[1]) * 100:.2f}%' for t in tot.values()])

syn = {}
print('\nCasos sintéticos (global | inglés | español, primeras palabras perdidas, audio sin enviar, frase final p50/p90)')
row('', [os.path.basename(o.rstrip('/')) for o in OUTS])
for name in sorted(f[:-9] for f in os.listdir(CASES) if f.endswith('.ref.json')):
    if not all(os.path.exists(os.path.join(o, name + '.json')) for o in OUTS): continue
    segs = json.load(open(os.path.join(CASES, name + '.ref.json')))
    vals = []
    for o in OUTS:
        info = json.load(open(os.path.join(o, name + '.json')))
        parts = info['parts']
        T = syn.setdefault(o, dict(g=[0, 0], en=[0, 0], es=[0, 0], lost=0, saved=[0, 0]))
        hyp = '\n'.join(p['text'] for p in parts)
        g = wer('\n'.join(s['text'] for s in segs), hyp, 'mix')
        by = {}
        for lg in ['en', 'es']:
            by[lg] = wer('\n'.join(s['text'] for s in segs if s['lang'] == lg), '\n'.join(p['text'] for p in parts if p['lang'] == lg) or 'x', lg, trim=False)
        lost = first_words_lost(segs, hyp)
        T['g'][0] += g[0]; T['g'][1] += g[1]; T['lost'] += lost
        for lg in ['en', 'es']: T[lg][0] += by[lg][0]; T[lg][1] += by[lg][1]
        T['saved'][0] += info['saved'] * info['seconds']; T['saved'][1] += info['seconds']
        vals.append(f"{g[0] / g[1] * 100:.1f}|{by['en'][0] / by['en'][1] * 100:.1f}|{by['es'][0] / by['es'][1] * 100:.1f} p{lost} s{info['saved'] * 100:.0f}%")
    row(name, vals)
    row('', [f"final {json.load(open(os.path.join(o, name + '.json')))['finalLat']}" for o in OUTS])

if syn:
    row('TOTAL', [f"{T['g'][0] / T['g'][1] * 100:.2f}|{T['en'][0] / T['en'][1] * 100:.2f}|{T['es'][0] / T['es'][1] * 100:.2f} p{T['lost']} s{T['saved'][0] / T['saved'][1] * 100:.0f}%" for T in syn.values()])
