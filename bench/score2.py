import json, sys, jiwer
sys.argv = sys.argv[:1]
exec(open('score.py').read().split('strategies = {}')[0])  # norm, letters, pick, L, seg
seg2 = {s['id']: s for s in json.load(open('data/segments2.json'))}
X = lambda n: L(n)
mb, mt, ms = X('moonshine-en-base-node-x'), X('moonshine-en-tiny-node-x'), X('moonshine-es-base-node-x')
wb, wsm = X('whisper-base-node-x'), X('whisper-small-node-x')
mb0, ms0, mt0 = L('moonshine-en-base-node'), L('moonshine-es-base-node'), L('moonshine-en-tiny-node')
f = lambda x: f'{100*x:.1f}%'
def wer_set(items):  # items: (ref, hyp)
    return jiwer.wer([r for r, _ in items], [h or 'x' for _, h in items])
print('== Ruido fuerte (voces de fondo a 3 dB, banda telefónica), 40 frases')
rows = []
def dual(E, S, i): return pick((E[i]['text'], E[i]['score'], 'en'), (S[i]['text'], S[i]['score'], 'es'))
ids = [i for i in seg2 if seg2[i]['cond'] == 'hard']
def evalh(name, fn, tfn):
    items, ok, t, sec = [], 0, 0, 0
    for i in ids:
        text, lang = fn(i); s = seg2[i]
        items.append((norm(s['ref'], s['lang']), norm(text, lang))); ok += lang == s['lang']; t += tfn(i); sec += s['seconds']
    en = [x for x, i in zip(items, ids) if seg2[i]['lang'] == 'en']; es = [x for x, i in zip(items, ids) if seg2[i]['lang'] == 'es']
    print(f'{name:42s} WER {f(wer_set(items)):>6s}  EN {f(wer_set(en)):>6s}  ES {f(wer_set(es)):>6s}  idioma {f(ok/len(ids)):>6s}  RTF {t/1000/sec:.2f}')
evalh('Moonshine 2 motores (EN base + ES base)', lambda i: dual(mb, ms, i)[::2], lambda i: mb[i]['ms'] + ms[i]['ms'])
evalh('Moonshine 2 motores (EN tiny + ES base)', lambda i: dual(mt, ms, i)[::2], lambda i: mt[i]['ms'] + ms[i]['ms'])
for k, w in (('base', wb), ('small', wsm)):
    if not w: continue
    evalh(f'Whisper {k} 2 motores', lambda i, w=w: pick((w[i]['en']['text'], w[i]['en']['score'], 'en'), (w[i]['es']['text'], w[i]['es']['score'], 'es'))[::2], lambda i, w=w: w[i]['encMs'] + sum(w[i][l]['decMs'] + w[i][l]['scoreMs'] for l in ('en', 'es')))
    evalh(f'Whisper {k} + detector', lambda i, w=w: (w[i][w[i]['lid']]['text'], w[i]['lid']), lambda i, w=w: w[i]['encMs'] + w[i]['lidMs'] + w[i][w[i]['lid']]['decMs'])
print('\n== Cambio de idioma dentro de una frase (10 mezcladas) y daño en frases de un solo idioma (40 llamadas)')
def ref_of(s):
    if s['lang'] != 'mix': return norm(s['ref'], s['lang'])
    return norm(s['ref_en'], 'en') + ' ' + norm(s['ref_es'], 'es') if s['ref'].startswith(s['ref_en']) else norm(s['ref_es'], 'es') + ' ' + norm(s['ref_en'], 'en')
def strat(E0, S0, E, S, mode, margin=0.0):
    def run(pid):
        whole = pick((E0[pid]['text'], E0[pid]['score'], 'en'), (S0[pid]['text'], S0[pid]['score'], 'es'))
        a, b = f'split-{pid}-a', f'split-{pid}-b'
        pa, pb = dual(E, S, a), dual(E, S, b)
        if mode == 'whole': return norm(whole[0], whole[2]), 0
        if mode == 'always': return (norm(pa[0], pa[2]) + ' ' + norm(pb[0], pb[2])).strip(), 1
        # dividir solo si las mitades eligen idiomas distintos y cada mitad gana con margen
        def marg(x):
            sc = {'en': E[x]['score'] if letters(E[x]['text']) else -9, 'es': S[x]['score'] if letters(S[x]['text']) else -9}
            return abs(sc['en'] - sc['es'])
        if pa[2] != pb[2] and min(marg(a), marg(b)) >= margin: return (norm(pa[0], pa[2]) + ' ' + norm(pb[0], pb[2])).strip(), 1
        return norm(whole[0], whole[2]), 0
    return run
for label, E0, E in (('EN base', mb0, mb), ('EN tiny', mt0, mt)):
    for mode, m in (('whole', 0), ('always', 0), ('auto', 0.0), ('auto', 0.3)):
        res = {}
        for cond in ('mixed', 'phone'):
            pids = [s['id'] for s in seg.values() if s['cond'] == cond]
            items = []; nsplit = 0
            for pid in pids:
                h, sp = strat(E0, ms0, E, ms, mode, m)(pid); nsplit += sp
                items.append((ref_of(seg[pid]), h))
            res[cond] = (wer_set(items), nsplit, len(pids))
        name = {'whole': 'frase entera (actual)', 'always': 'dividir siempre', 'auto': f'dividir si cambia el idioma (margen {m})'}[mode]
        print(f'Moonshine {label}+ES base, {name:38s} mezcla {f(res["mixed"][0]):>6s} ({res["mixed"][1]}/{res["mixed"][2]} divididas)   llamadas {f(res["phone"][0]):>6s} ({res["phone"][1]}/{res["phone"][2]} divididas)')
