# Errores por idioma en un audio con inglés y español: cada palabra de la referencia toma el idioma de su línea
# (line_lang de score.py); las sustituciones y omisiones cuentan para ese idioma y las inserciones para la palabra
# de referencia anterior. Uso: python3 langsplit.py referencia.txt hipotesis.txt
import sys, os, jiwer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from score import norm, line_lang

def split(ref, hyp):
    rw, rl = [], []
    for l in ref.split('\n'):
        lg = line_lang(l)
        for x in norm(l, lg):
            if rw and rw[-1] == x: continue
            rw.append(x); rl.append(lg)
    hw = norm(hyp, 'mix') or ['x']
    o = jiwer.process_words(' '.join(rw), ' '.join(hw))
    err = {'en': [0, 0], 'es': [0, 0]}
    for lg in rl: err[lg][1] += 1
    for c in o.alignments[0]:
        if c.type in ('substitute', 'delete'):
            for i in range(c.ref_start_idx, c.ref_end_idx): err[rl[i]][0] += 1
        elif c.type == 'insert':
            err[rl[max(0, c.ref_start_idx - 1)]][0] += c.hyp_end_idx - c.hyp_start_idx
    return err

if __name__ == '__main__':
    e = split(open(sys.argv[1]).read(), open(sys.argv[2]).read())
    print(' | '.join(f'{k} {v[0] / v[1] * 100:.1f}% ({v[0]}/{v[1]})' for k, v in e.items()))
