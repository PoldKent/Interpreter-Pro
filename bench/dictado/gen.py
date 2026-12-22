# Audio de prueba con correos, teléfonos y direcciones dictados (inglés y español), con voces sintéticas Piper y
# sonido telefónico. Los datos son inventados y al azar: cada semilla da un grupo distinto (uno para ajustar, otro
# para comprobar). Uso: python3 gen.py carpeta-voces carpeta-salida semilla [casos-por-tipo] [parte/partes]
import json, os, random, sys
import numpy as np

VOICES, OUT, SEED = sys.argv[1], sys.argv[2], int(sys.argv[3])
N = int(sys.argv[4]) if len(sys.argv) > 4 else 12
PART, PARTS = map(int, (sys.argv[5] if len(sys.argv) > 5 else '0/1').split('/'))
R = random.Random(SEED)
EN_D = 'zero one two three four five six seven eight nine'.split()
ES_D = 'cero uno dos tres cuatro cinco seis siete ocho nueve'.split()
EN_T = ['', 'ten', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
ES_T = ['', 'diez', 'veinte', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
EN_10 = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
ES_10 = 'diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve'.split()
ES_20 = 'veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split()
NATO = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey x-ray yankee zulu'.split()
ES_L = dict(a='a', b='be', c='ce', d='de', e='e', f='efe', g='ge', h='hache', i='i', j='jota', k='ka', l='ele', m='eme', n='ene', o='o', p='pe', q='cu', r='erre', s='ese', t='te', u='u', v='uve', w='doble u', x='equis', y='i griega', z='zeta')

ES_V = ['es_MX-claude-high', 'es_MX-ald-medium', 'es_ES-davefx-medium', 'es_AR-daniela-high']

# Cómo se pronuncian en español los servicios de correo (la voz sintética los leería con las reglas del español).
ES_SAY = {'gmail': 'yimeil', 'yahoo': 'yajú', 'hotmail': 'jotmeil', 'outlook': 'áutluc'}

def two(n, es):  # 10-99 leído como un número
    t, u = divmod(n, 10)
    if n < 20: return (ES_10 if es else EN_10)[n - 10]
    if es: return ES_20[u] if t == 2 else ES_T[t] + (f' y {ES_D[u]}' if u else '')
    return EN_T[t] + (f' {EN_D[u]}' if u else '')
def digits(s, es, oh=False): return ' '.join('oh' if oh and c == '0' and not es else (ES_D if es else EN_D)[int(c)] for c in s)
def rnd(k): return ''.join(R.choice('0123456789') for _ in range(k))

def email(es):
    first = R.choice(['maria', 'carlos', 'laura', 'pedro', 'ana', 'luis'] if es else ['john', 'sarah', 'kevin', 'linda', 'brian', 'nancy'])
    last = R.choice(['lopez', 'garcia', 'torres', 'ramirez', 'castro'] if es else ['miller', 'parker', 'johnson', 'cooper', 'walker'])
    dom = R.choice(['gmail', 'yahoo', 'hotmail', 'outlook'])
    at, dot = ('arroba', 'punto') if es else ('at', 'dot')
    n = rnd(2) if R.random() < .5 else str(R.randint(21, 99))
    say_n = digits(n, es) if n[0] == '0' or R.random() < .5 else two(int(n), es) if int(n) >= 10 else digits(n, es)
    k = R.randrange(5)
    if k == 0: loc, say = f'{first}.{last}', f'{first} {dot} {last}'
    elif k == 1: loc, say = f'{first}{n}', f'{first} {say_n}'
    elif k == 2: loc, say = f'{first}_{last}{n}', f'{first} {"guion bajo" if es else "underscore"} {last} {say_n}'
    elif k == 3:
        l = ''.join(R.choice('abcdefghjklmnprstv') for _ in range(3)); loc = l + n
        say = ', '.join(ES_L[c] for c in l) + ', ' + digits(n, es) if es else ', '.join(c.upper() for c in l) + ', ' + digits(n, es)
    else:
        l = ''.join(R.choice('abcdefghijklmnoprstvyz') for _ in range(4)); loc = l + n
        say = (', '.join(ES_L[c] for c in l) if es else ' '.join(NATO[ord(c) - 97] for c in l)) + ', ' + digits(n, es)
    pre = R.choice(['Mi correo es', 'Mi correo electrónico es', 'Sí, el correo es'] if es else ['My email is', 'The email address is', "Yes, it's"])
    return f'{pre} {say} {at} {dom} {dot} com.', f'{loc}@{dom}.com'

def phone(es):
    a, b, c = R.choice(['305', '786', '954', '212', '832', '407', '619']), R.choice('23456789') + rnd(2), rnd(4)
    k = R.randrange(3)
    if k == 0: say = f'{digits(a, es, 1)}, {digits(b, es, 1)}, {digits(c, es, 1)}'
    elif k == 1: say = f'{digits(a, es)}. {digits(b, es)}. {digits(c, es)}'
    else:
        p = [c[:2], c[2:]]; say = f'{digits(a, es, 1)}, {digits(b, es, 1)}, ' + ' '.join(two(int(x), es) if x[0] != '0' else digits(x, es, 1) for x in p)
    pre = R.choice(['Mi número de teléfono es el', 'Me puede llamar al', 'Mi teléfono es'] if es else ['My phone number is', 'You can call me at', 'The best number is'])
    return f'{pre} {say}.', a + b + c

def address(es):
    z = R.choice(['33125', '77002', '90011', '10452', '60629']); num = R.choice([rnd(0) + str(R.randint(101, 999)), str(R.randint(1101, 9899))])
    if es:
        n = int(num); pre = R.choice(['Mi dirección es', 'Vivo en', 'La dirección es'])
        if len(num) == 4: sn = f'{two(n // 100, 1)} {two(n % 100, 1) if n % 100 > 9 else digits(num[2:], 1)}'
        else: sn = digits(num, 1)
        st = R.choice(['calle Flores', 'avenida Central', 'calle Juárez', 'avenida Bolívar']); apt = str(R.randint(2, 9))
        return f'{pre} {st}, número {sn}, apartamento {digits(apt, 1)}, código postal {digits(z, 1)}.', [num, apt, z]
    n = int(num); pre = R.choice(['My address is', 'I live at', 'The address is'])
    if len(num) == 4: sn = f'{two(n // 100, 0)} {two(n % 100, 0) if n % 100 > 9 else digits(num[2:], 0, 1)}'
    else: sn = f'{EN_D[n // 100]} {two(n % 100, 0) if n % 100 > 9 else digits(num[1:], 0, 1)}'
    st = R.choice(['Main Street', 'Oak Avenue', 'Maple Drive', 'Washington Boulevard', 'Park Road']); apt = str(R.randint(2, 9))
    return f'{pre} {sn} {st}, apartment {digits(apt, 0)}, zip code {digits(z, 0)}.', [num, apt, z]

cases = []
for es in (0, 1):
    for kind, fn in (('email', email), ('phone', phone), ('address', address)):
        for _ in range(N):
            say, want = fn(es)
            cases.append({'lang': 'es' if es else 'en', 'kind': kind, 'say': say, 'want': want,
                          'voice': R.choice(ES_V) if es else f'en_US-libritts_r-medium:{R.randrange(904)}', 'speed': round(R.uniform(.9, 1.15), 2)})
for i, c in enumerate(cases): c['id'] = i
os.makedirs(OUT, exist_ok=True)
json.dump(cases, open(f'{OUT}/cases.json', 'w'), ensure_ascii=False, indent=1)

import sherpa_onnx, soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt
def tts(name):
    d = f'{VOICES}/vits-piper-{name}'
    return sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(num_threads=1,
        vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=f'{d}/{name}.onnx', tokens=f'{d}/tokens.txt', data_dir=f'{d}/espeak-ng-data'))))
T = {}
sos = butter(4, [300, 3400], 'bandpass', fs=16000, output='sos')
for c in cases:
    if c['id'] % PARTS != PART: continue
    name, _, sid = c['voice'].partition(':')
    if name not in T: T[name] = tts(name)
    say = c['say']
    if c['lang'] == 'es':
        for k, v in ES_SAY.items(): say = say.replace(k, v)
    a = T[name].generate(say, sid=int(sid or 0), speed=c['speed'])
    x = resample_poly(np.array(a.samples), 16000, a.sample_rate); x = sosfilt(sos, x)
    x *= .08 / max(1e-6, np.sqrt(np.mean(x[np.abs(x) > .01] ** 2)))
    x = np.concatenate([np.zeros(8000), x, np.zeros(24000)])
    x += np.random.default_rng(c['id']).normal(0, .004, len(x))
    sf.write(f'{OUT}/{c["id"]:03d}.wav', np.clip(x, -1, 1), 16000, subtype='PCM_16')
