# Precisión del perfil con tarjeta gráfica (rc.14): Kroko escribe la frase y Whisper large-v3-turbo la corrige
# si coincide razonablemente (misma regla que chooseFinal en js/main.js). Lee las frases de kroko-phrases.mjs con
# el texto de Whisper añadido por turbo-phrases.py y puntúa con score.py contra las referencias del usuario.
# Uso: python3 score-correction.py carpeta-con-json carpeta-referencias
import sys, os, re, json, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from score import wer

D, R = sys.argv[1], sys.argv[2]
CALLS = [('call85', 'call.txt', 'en'), ('rec1', 'rec1.txt', 'es'), ('rec2', 'rec2.txt', 'en'), ('rec3', 'rec3.txt', 'en'), ('medica', 'medica.txt', 'mix')]

def words(t):
    t = unicodedata.normalize('NFD', (t or '').lower()); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return [w for w in re.sub(r'[^a-z0-9 ]+', ' ', t).split() if len(w) > 1]
def spoken_length(t):
    """spokenLength de js/main.js: palabras sin repeticiones seguidas; cada cifra cuenta como una palabra (máx. 4)."""
    t = unicodedata.normalize('NFD', (t or '').lower()); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    n, prev = 0, ''
    for x in re.sub(r'[^a-z0-9 ]', '', t).split():
        if x == prev: continue
        prev = x; d = sum(c.isdigit() for c in x)
        n += min(4, d) + (1 if re.search('[a-z]', x) else 0) if d else (1 if len(x) > 1 else 0)
    return n
def clean(t): return re.sub(r'\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+', ' ', t or '').strip()
def dice(a, b):
    A, B = set(words(a)), set(words(b))
    if not A or not B: return None
    return 2 * len(A & B) / (len(A) + len(B))

class Chooser:
    """chooseFinal de js/main.js, con su desconfianza por sesión (6 de las 10 últimas comparables no coinciden)."""
    # shorter: Whisper con menos de esa fracción de las palabras de Kroko (4 o más) no sustituye a Kroko (rc.17).
    def __init__(self, agree, shorter=0): self.agree, self.shorter, self.hist, self.trusted, self.off_at = agree, shorter, [], True, None
    # count=False: la comparación no cuenta para la desconfianza (texto en vivo, o frase de Kroko con dos idiomas; rc.17).
    def __call__(self, base, w, i, count=True):
        p, w = clean(base), clean(w)
        if not w: return base, False
        if not p: return (w, True) if self.trusted and len(words(w)) >= 3 else (base, False)
        if self.shorter and len(words(p)) >= 4 and spoken_length(w) < self.shorter * spoken_length(p): return base, False
        s = dice(p, w)
        pw = words(p); contained = len(pw) <= 2 and set(pw) <= set(words(w))
        if count and len(pw) >= 3 and len(words(w)) >= 3:
            self.hist.append(s >= self.agree); self.hist = self.hist[-10:]
            if self.trusted and len(self.hist) >= 6 and self.hist.count(False) / len(self.hist) >= 0.6: self.trusted, self.off_at = False, i
        ok = self.trusted and s is not None and (s >= self.agree or contained)
        return (w, True) if ok else (base, False)

def run(variant, agree=0.25, quiet=False):
    tot = [0, 0]; row = []; used_all = 0; n_all = 0; offs = []
    for name, ref, lang in CALLS:
        f = os.path.join(D, name + '.json')
        if not os.path.exists(f): continue
        ph = [p for p in json.load(open(f))['phrases'] if 'whisper' in p]
        if not ph: continue
        ch = Chooser(agree); out = []; used = 0
        for i, p in enumerate(ph):
            k, w = p.get('kroko', ''), p['whisper']
            if variant == 'kroko': t = k
            elif variant == 'whisper': t = w
            elif variant == 'final':  # se compara con la frase definitiva de Kroko
                t, u = ch(k, w, i); used += u
            elif variant == 'early':  # se compara antes con el texto en vivo; si no coincide, con la definitiva
                t, u = (ch(p['live'], w, i) if len(words(p['live'])) >= 3 else (k, False))
                if not u: t, u = ch(k, w, i)
                used += u
            out.append(t)
        e, n, _ = wer(open(os.path.join(R, ref)).read(), '\n'.join(out), lang)
        tot[0] += e; tot[1] += n; used_all += used; n_all += len(ph)
        row.append(f'{name} {e / n * 100:.1f}%')
        if ch.off_at is not None: offs.append(f'{name}@{ch.off_at}')
    line = f'{variant:8s} AGREE {agree:.2f} | ' + ' | '.join(row) + f' | TOTAL {tot[0] / max(1, tot[1]) * 100:.1f}%'
    if variant in ('final', 'early'): line += f' | Whisper usado {used_all}/{n_all}' + (f' | desconfía: {", ".join(offs)}' if offs else '')
    if not quiet: print(line)
    return tot[0] / max(1, tot[1])

if __name__ == '__main__':
    run('kroko'); run('whisper')
    for a in (0.15, 0.2, 0.25, 0.3, 0.34): run('final', a)
    for a in (0.15, 0.2, 0.25, 0.3): run('early', a)
