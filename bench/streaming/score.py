import re, unicodedata, jiwer, sys, json
from num2words import num2words
FILL = set('uh um uhm umm mm mmm mhm hmm hm ah eh erm'.split())
def norm(t, lang='en'):
    t = t.lower().replace('&', ' and ')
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
LANG = {'call85': 'en', 'rec1': 'es', 'rec2': 'en', 'rec3': 'en'}
if __name__ == '__main__':
    e, n, o = wer(open(sys.argv[1]).read(), open(sys.argv[2]).read())
    print(f'{e/n*100:.1f}% ({e}/{n}) S/D/I {o}')
