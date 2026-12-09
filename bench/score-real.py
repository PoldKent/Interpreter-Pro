# WER de una transcripción de pk.mjs (JSON) frente a una referencia de texto plano.
# Uso: python3 score-real.py referencia.txt resultado.json [resultado2.json ...]
import sys, json, re, jiwer
def norm(t):
    t = t.lower().replace("’", "'")
    t = re.sub(r"\bok\b", "okay", t); t = re.sub(r"\bum+\b|\buh+\b|\bmm+\b|\bhmm+\b", "", t)
    t = re.sub(r"[^\w' ]+", " ", t); return " ".join(t.split())
ref = norm(open(sys.argv[1], encoding='utf8').read())
for f in sys.argv[2:]:
    hyp = norm(' '.join(x[0] for x in json.load(open(f))))
    o = jiwer.process_words(ref, hyp)
    print(f"{f}: {o.wer*100:.1f}% (sustituciones {o.substitutions}, omisiones {o.deletions}, inserciones {o.insertions})")
