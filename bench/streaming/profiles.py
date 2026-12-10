# Precisión de la versión final por perfil de equipo, con el mismo evaluador (score.py) para todo.
# Entradas: carpeta de kroko-phrases.mjs (frases, texto de Kroko y, si se calculó, Whisper con turbo-phrases.py o
# turbo-window.py) y carpeta de relang.mjs con VAR=split (partes por idioma de cada frase).
# Uso: python3 profiles.py carpeta-frases carpeta-split carpeta-referencias
#
# Versiones finales que se comparan:
#   kroko        Kroko, un idioma por frase (rc.14, ordenadores sin tarjeta gráfica)
#   kroko-split  Kroko, idioma por tramos dentro de la frase (propuesta)
#   +W           Kroko + corrección de Whisper large-v3-turbo si coincide (chooseFinal, rc.14 con tarjeta gráfica)
#   +W largo     igual, pero en una conversación bilingüe Whisper no sustituye a Kroko si tiene menos del 90 % de
#                sus palabras (rc.17)
#   clave de Whisper: whisper = ventana de 30 s (como Transformers.js en la GPU); w10 = ventana de 10 s
#   (codificador recortado, turbo-window.py)
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util
from score import wer
from langsplit import split as langsplit
spec = importlib.util.spec_from_file_location('sc', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'score-correction.py'))
sc = importlib.util.module_from_spec(spec); _argv = sys.argv; sys.argv = ['x', '.', '.']; spec.loader.exec_module(sc); sys.argv = _argv
D, S, R = sys.argv[1], sys.argv[2], sys.argv[3]
CALLS = [('call85', 'call.txt', 'en'), ('rec1', 'rec1.txt', 'es'), ('rec2', 'rec2.txt', 'en'), ('rec3', 'rec3.txt', 'en'), ('medica', 'medica.txt', 'mix')]

def whisper_of(name, key):
    ph = json.load(open(os.path.join(D, name + '.json')))['phrases']
    if key == 'whisper': return [(p.get('whisper'), p.get('wlang')) if 'whisper' in p else None for p in ph], ph
    f = os.path.join(D, f'{name}.{key}.json')
    if not os.path.exists(f): return None, ph
    w = json.load(open(f))
    return [(w[str(i)]['text'], w[str(i)]['lang']) if str(i) in w else None for i in range(len(ph))], ph

def final(name, variant, key='whisper'):
    W, ph = whisper_of(name, key)
    parts = json.load(open(os.path.join(S, name + '.parts.json')))
    split = variant != 'kroko' and not variant.startswith('kroko+')
    if variant in ('kroko', 'kroko-split'):
        return [p.get('kroko', '') for p in ph] if variant == 'kroko' else [' '.join(x['text'] for x in pa) for pa in parts]
    if W is None or any(w is None for w in W): return None
    ch = sc.Chooser(0.25, 0); out = []; hist = []
    for i, p in enumerate(ph):
        # Como bilingual() en js/main.js: la regla de longitud solo en una conversación con los dos idiomas
        # (al menos 3 tramos de cada idioma entre los 10 últimos de Kroko) o en una frase con los dos.
        hist = (hist + [x['lang'] for x in parts[i]])[-10:]
        mixed = len({x['lang'] for x in parts[i]}) > 1
        ch.shorter = 0.9 if variant.endswith('largo') and ((hist.count('en') >= 3 and hist.count('es') >= 3) or mixed) else 0
        base = ' '.join(x['text'] for x in parts[i]) if split else p.get('kroko', '')
        # Como chooseFinal: las frases en las que Kroko oyó dos idiomas no cuentan para desconfiar de Whisper (rc.17).
        t, _ = ch(base, W[i][0], i, count=not (mixed and variant.endswith('largo'))); out.append(t)
    return out

def table(variants):
    for label, v, key in variants:
        row = []; te = tn = 0; ok = True
        for name, ref, lang in CALLS:
            if not os.path.exists(os.path.join(D, name + '.json')): continue
            out = final(name, v, key)
            if out is None: row.append(f'{name} —'); ok = False; continue
            r = open(os.path.join(R, ref)).read(); h = '\n'.join(out)
            e, n, _ = wer(r, h, lang); te += e; tn += n
            cell = f'{name} {e / n * 100:.1f}'
            if lang == 'mix':
                s = langsplit(r, h); cell += ' (en %.1f, es %.1f)' % tuple(x[0] / x[1] * 100 for x in s.values())
            row.append(cell)
        print(f'{label:28s} | ' + ' | '.join(row) + (f' | TOTAL {te / tn * 100:.1f}' if ok else ' | TOTAL incompleto'))

if __name__ == '__main__':
    table([('Kroko (rc.14)', 'kroko', None), ('Kroko por tramos (rc.17)', 'kroko-split', None),
           ('Kroko + Whisper (rc.14)', 'kroko+W', 'whisper'), ('Kroko tramos + Whisper', 'split+W', 'whisper'),
           ('Kroko tramos + Whisper largo (rc.17)', 'split+W largo', 'whisper'),
           ('Igual, Whisper ventana 10 s', 'split+W largo', 'w10')])
