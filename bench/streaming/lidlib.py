import json, sys, re, unicodedata
sys.path.insert(0, '/tmp/rc'); from score import wer, LANG

EN = set("the and you to i it that is a of for this on my your have what we me be can was with so do in not are but just okay ok yes yeah thank hello right he she they will would about there know if at all one get go no".split())
ES = set("el la de que y en los las un una por con para es no se le lo su al del me mi yo como pero si sí más esta este está eso usted ustedes entonces bueno gracias hola qué cómo porque también hay muy ya dónde puede tiene sale".split())
def strip(t):
    t = unicodedata.normalize('NFD', t.lower()); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return re.findall(r"[a-zñ']+", t)
ES2 = set(strip(' '.join(ES)))
def lid_text(row):
    we, ws = strip(row['en']['text']), strip(row['es']['text'])
    se = sum(w in EN for w in we) / max(1, len(we)); ss = sum(w in ES2 for w in ws) / max(1, len(ws))
    return se, ss
