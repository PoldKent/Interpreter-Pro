import re, unicodedata, jiwer, sys, json
from num2words import num2words
FILL = set('uh um uhm umm mm mmm mhm hmm hm ah eh erm'.split())
# Audio con inglés y español (lang='mix'): el idioma de cada línea (para las cifras y el %) se decide por palabras vacías.
SW = {'en': set("the and you to is that it of i in we your what be are so have this my do for with was don't i'm it's".split()),
      'es': set('el la de que y en los las un una es se no por con para su lo usted del al como más pero muy está yo me'.split())}
def line_lang(l):
    w = re.findall(r"[a-záéíóúñü']+", l.lower())
    return 'es' if sum(x in SW['es'] for x in w) > sum(x in SW['en'] for x in w) else 'en'
def norm(t, lang='en'):
    if lang == 'mix':
        w = [x for l in t.split('\n') for x in norm(l, line_lang(l))]
        return [x for i, x in enumerate(w) if i == 0 or w[i - 1] != x]
    t = t.lower().replace('&', ' and ').replace('%', ' por ciento ' if lang == 'es' else ' percent ')
    t = re.sub(r'<\|[^|]*\|>', ' ', t)
    t = re.sub(r'(\d+):00', r'\1', t)
    t = re.sub(r'\d+', lambda m: ' ' + num2words(int(m.group()), lang=lang) + ' ', t)
    t = unicodedata.normalize('NFD', t); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    t = re.sub(r"mm-hmm|mm-hm|uh-huh", " ", t)
    t = re.sub(r"[^a-z' ]+", " ", t).replace("'", "")
    w = [x for x in t.split() if x not in FILL]
    out = []
    for x in w:
        if out and out[-1] == x: continue
        out.append(x)
    return out
def wer(ref, hyp, lang='en', trim=True):
    r = ' '.join(norm(ref, lang)); h = ' '.join(norm(hyp, lang)) or 'x'
    o = jiwer.process_words(r, h)
    S, D, I = o.substitutions, o.deletions, o.insertions
    if trim:  # ignore hypothesis words outside the span the reference covers (reference starts late / ends early)
        al = o.alignments[0]
        if al and al[0].type == 'insert': I -= al[0].hyp_end_idx - al[0].hyp_start_idx
        if len(al) > 1 and al[-1].type == 'insert': I -= al[-1].hyp_end_idx - al[-1].hyp_start_idx
    return S + D + I, len(r.split()), (S, D, I)
LANG = {'call85': 'en', 'rec1': 'es', 'rec2': 'en', 'rec3': 'en', 'medica': 'mix'}
if __name__ == '__main__':
    e, n, o = wer(open(sys.argv[1]).read(), open(sys.argv[2]).read(), sys.argv[3] if len(sys.argv) > 3 else 'en')
    print(f'{e/n*100:.1f}% ({e}/{n}) S/D/I {o}')
