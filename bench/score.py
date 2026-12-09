import json, re, unicodedata, sys, statistics
import jiwer
seg = {s['id']: s for s in json.load(open('data/segments.json'))}
def L(name):
    try: return {r['id']: r for r in json.load(open(f'results/{name}.json'))}
    except FileNotFoundError: return None
backend = sys.argv[1] if len(sys.argv) > 1 else 'node'
mt, mb, ms = L(f'moonshine-en-tiny-{backend}'), L(f'moonshine-en-base-{backend}'), L(f'moonshine-es-base-{backend}')
W = {k: L(f'whisper-{k}-{backend}') for k in ('tiny', 'base', 'small')}
NUM = {'en': 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(),
       'es': 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'.split()}
TENS = {'en': {30: 'thirty'}, 'es': {30: 'treinta'}}
def norm(t, lang):
    t = t.lower().replace('#', ' number ' if lang == 'en' else ' numero ')
    def num(m):
        n = int(m.group(0))
        return NUM[lang][n] if n <= 20 else TENS[lang].get(n, m.group(0))
    t = re.sub(r'(\d+):(\d+)', r'\1 \2', t)
    t = re.sub(r'\d+', num, t)
    t = unicodedata.normalize('NFD', t); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    t = t.replace("'", '').replace('-', ' ')
    t = re.sub(r'[^a-z0-9ñ ]', ' ', t)
    return re.sub(r'\s+', ' ', t).strip()
def letters(t): return re.search(r'[A-Za-zÀ-ÿ]', t or '') is not None
def pick(a, b):  # a=(text,score,lang)
    sa = a[1] if letters(a[0]) else -1e9; sb = b[1] if letters(b[0]) else -1e9
    return a if sa >= sb else b
strategies = {}
def add(name, fn): strategies[name] = fn
if mt and ms: add('Moonshine 2 motores (EN tiny + ES base)', lambda i: (lambda p: (p[0], p[2], mt[i]['ms'] + ms[i]['ms']))(pick((mt[i]['text'], mt[i]['score'], 'en'), (ms[i]['text'], ms[i]['score'], 'es'))))
if mb and ms: add('Moonshine 2 motores (EN base + ES base)', lambda i: (lambda p: (p[0], p[2], mb[i]['ms'] + ms[i]['ms']))(pick((mb[i]['text'], mb[i]['score'], 'en'), (ms[i]['text'], ms[i]['score'], 'es'))))
if mb and ms and W['tiny']: add('Moonshine base + detector Whisper tiny', lambda i: (lambda l: ((mb if l == 'en' else ms)[i]['text'], l, W['tiny'][i]['encMs'] + W['tiny'][i]['lidMs'] + (mb if l == 'en' else ms)[i]['ms']))(W['tiny'][i]['lid']))
for k, w in W.items():
    if not w: continue
    add(f'Whisper {k} + detector', lambda i, w=w: (w[i][w[i]['lid']]['text'], w[i]['lid'], w[i]['encMs'] + w[i]['lidMs'] + w[i][w[i]['lid']]['decMs']))
    add(f'Whisper {k} 2 motores', lambda i, w=w: (lambda p: (p[0], p[2], w[i]['encMs'] + sum(w[i][l]['decMs'] + w[i][l]['scoreMs'] for l in ('en', 'es'))))(pick((w[i]['en']['text'], w[i]['en']['score'], 'en'), (w[i]['es']['text'], w[i]['es']['score'], 'es'))))
    add(f'Whisper {k} idioma conocido (techo)', lambda i, w=w: (w[i][seg[i]['lang']]['text'] if seg[i]['lang'] != 'mix' else w[i][w[i]['lid']]['text'], seg[i]['lang'], w[i]['encMs'] + w[i][seg[i]['lang'] if seg[i]['lang'] != 'mix' else 'en']['decMs']))
if mb and ms: add('Moonshine base idioma conocido (techo)', lambda i: ((mb if seg[i]['lang'] != 'es' else ms)[i]['text'], seg[i]['lang'], (mb if seg[i]['lang'] != 'es' else ms)[i]['ms']))
rows = []
for name, fn in strategies.items():
    out = {}
    for cond in ('clean', 'phone', 'mixed'):
        ids = [i for i in seg if seg[i]['cond'] == cond]
        refs, hyps, ok, t, sec = [], [], 0, 0, 0
        per = {'en': ([], []), 'es': ([], [])}
        for i in ids:
            text, lang, ms_ = fn(i)
            s = seg[i]; lng = s['lang'] if s['lang'] != 'mix' else 'en'
            r = norm(s['ref'], s['lang'] if s['lang'] != 'mix' else 'en'); h = norm(text, lang if lang in ('en', 'es') else 'en')
            if s['lang'] == 'mix':
                r = norm(s['ref_en'], 'en') + ' ' + norm(s['ref_es'], 'es') if s['ref'].startswith(s['ref_en']) else norm(s['ref_es'], 'es') + ' ' + norm(s['ref_en'], 'en')
            refs.append(r); hyps.append(h or 'x')
            if s['lang'] in per: per[s['lang']][0].append(r); per[s['lang']][1].append(h or 'x')
            ok += (lang == s['lang']); t += ms_; sec += s['seconds']
        out[cond] = dict(wer=jiwer.wer(refs, hyps), en=jiwer.wer(*per['en']) if per['en'][0] else None, es=jiwer.wer(*per['es']) if per['es'][0] else None, lang=ok / len(ids), rtf=t / 1000 / sec)
    rows.append((name, out))
json.dump(rows, open(f'results/summary-{backend}.json', 'w'), indent=1, ensure_ascii=False)
f = lambda x: '—' if x is None else f'{100*x:.1f}%'
print(f"{'Estrategia':48s} {'Limpio':>7s} {'EN':>6s} {'ES':>6s} {'Llamada':>8s} {'EN':>6s} {'ES':>6s} {'Mezcla':>7s} {'Idioma ok':>9s} {'RTF':>5s}")
for name, o in sorted(rows, key=lambda r: r[1]['phone']['wer']):
    print(f"{name:48s} {f(o['clean']['wer']):>7s} {f(o['clean']['en']):>6s} {f(o['clean']['es']):>6s} {f(o['phone']['wer']):>8s} {f(o['phone']['en']):>6s} {f(o['phone']['es']):>6s} {f(o['mixed']['wer']):>7s} {f((o['clean']['lang']+o['phone']['lang'])/2):>9s} {o['phone']['rtf']:5.2f}")
