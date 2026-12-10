# Banco de pruebas de precisión y velocidad

> Desde la v1.0.0-rc.9, los ordenadores sin tarjeta gráfica usan Kroko en streaming. Comparación con llamadas reales en [`streaming/README.md`](streaming/README.md); simulación de la aplicación en `stream.mjs`.

Mide la tasa de error por palabra (WER) y el factor de tiempo real (RTF: segundos de cálculo por segundo de audio) de los motores de Interpreter Pro con frases de atención telefónica en inglés y en español.

## Resultados (9 de diciembre de 2026)

CPU de un solo hilo (Intel Xeon 2,3 GHz), modelos cuantizados q8, los mismos que usa la aplicación. Audio sintético (voces Kokoro), 20 frases por idioma.

| Estrategia | Llamada (12 dB) | Mezcla EN+ES | Voces de fondo (3 dB) | RTF | RTF estimado en Zenbook (navegador) |
|---|---|---|---|---|---|
| **Moonshine 2 motores (EN base + ES base)**, modo «Máxima velocidad» | **0,8 %** | 44 % → **2,4 %** con la división por idioma | 52 % | 0,15 | ≈ 0,5–0,65 (tiempo real) |
| Moonshine 2 motores (EN tiny + ES base) | 2,0 % | 44 % | 79 % | 0,11 | ≈ 0,4–0,5 |
| Whisper base, 2 motores | 1,6 % | 50 % | 69 % | 0,90 | ≈ 3–4 (más lento que el habla) |
| Whisper small, 2 motores | 0,6 % | 49 % | 41 % | 2,14 | ≈ 7–9 |
| Whisper tiny, 2 motores | 5,3 % | 44 % | — | 0,53 | ≈ 2 |

- El navegador (WebAssembly) resultó 1,7 veces más lento que la ejecución nativa con el mismo modelo; para el Zenbook (Core i5/i7 de 3.ª generación) se aplica además un factor de 2 a 2,5.
- «Mezcla EN+ES»: una frase en un idioma seguida de otra en el otro idioma sin pausa suficiente. Antes se perdía casi la mitad del texto; ahora la aplicación divide la frase en la pausa interna más larga cuando detecta los dos idiomas.
- Con voces de fondo casi tan fuertes como la voz principal, ningún modelo que funcione en tiempo real en una CPU antigua es fiable.
- Windows Live Captions no publica su tasa de error. Para compararlo, reproduzca el mismo archivo de prueba con Live Captions y con Interpreter Pro y compare los textos con `score-pack.py`.

## Llamada real (9 de diciembre de 2026)

Grabación de una llamada de atención al cliente en inglés (audio telefónico, 70 s de voz). Referencia: transcripción de Vibe (Whisper large-v3-turbo) de la misma grabación. Las frases se cortan con el mismo detector de la aplicación.

| Motor | Modo de frases | Error | RTF (CPU, 1 hilo) |
| --- | --- | --- | --- |
| **Parakeet TDT 0.6B v3 int8** con margen de silencio y división por idioma | Frases completas | **10,6 %** | 0,24 nativo · 0,62 WebAssembly |
| Parakeet v3 | Respuesta inmediata | 27 % (omite frases cortas enteras) | — |
| Moonshine base (inglés) | Respuesta inmediata / Frases completas | 19 % / 29 % | 0,10 |
| Whisper small | Respuesta inmediata / frases largas | 22 % / 19,6 % | 1,0 / 0,6 |
| Whisper base | Respuesta inmediata / frases largas | 27 % / 25 % | 0,37 / 0,21 |
| Windows Live Captions (solo el tramo visible en su ventana) | — | 7,1 % | — |

- En el mismo tramo que muestra Live Captions, Parakeet obtiene 11,4 %. Parte de la diferencia son muletillas y repeticiones que la referencia omite.
- La grabación que hizo la propia aplicación de esa llamada (micrófono y sistema por separado) da 11,7 % con Parakeet: el audio del sistema llegó bien.
- Velocidad de Parakeet en WebAssembly: 0,62 con 1 hilo y 0,28 con 4 hilos (Xeon 2,3 GHz). En Chromium con 3 hilos, 0,3–0,45 por frase. Para el Zenbook (i5-3317U, 2 núcleos y 4 hilos) se estima 0,8–1,2: cada frase aparece aproximadamente lo que dura después de terminar.
- Memoria: la pestaña ocupa unos 2,2 GB con el modelo cargado (ONNX Runtime necesita unas dos veces el tamaño del modelo).
- Con el audio sintético de `sentences.json`: llamada 1,4 %, mezcla de idiomas 1,2 %, voces de fondo a 3 dB 68 %.

Tres llamadas más (referencia: transcripciones de Vibe; sin contar muletillas ni palabras repetidas). Parakeet con penalización de 0,5 al símbolo «blank»:

| Llamada | Parakeet (sin penalización) | Parakeet 0,5 | Moonshine base |
| --- | --- | --- | --- |
| Español, 13 min | 19,4 % | 18,4 % | 20,3 % |
| Inglés, 3 min | 20,9 % | 16,6 % | 19,9 % |
| Inglés con acento, 5 min | 32,3 % | 32,3 % | 35,9 % |
| Primera llamada (70 s) | 10,1 % | 10,7 % | 17,4 % |

La mayoría de los errores restantes son turnos cortos omitidos cuando hablan dos personas casi a la vez, nombres propios y palabras de una persona con acento. Whisper large-v3-turbo, que es la referencia, no se puede medir en este banco (requiere GPU).

Reproducir: copie los archivos de [sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8) en `models/parakeet/`, corte las frases con `WAV=llamada.wav DUMP=data/seg-llamada node real.mjs conversation x`, transcriba con `PHRASE=1 THREADS=4 node pk.mjs data/seg-llamada resultado.json` (añada `WASM=1` para WebAssembly) y puntúe con `python3 score-real.py referencia.txt resultado.json`.

## Prueba de extremo a extremo con los ajustes predeterminados

`pipeline.mjs` pasa el archivo de prueba completo (8 minutos, 60 frases) por el mismo detector de frases de la aplicación y por los dos motores Moonshine, como lo haría la aplicación. «Máxima velocidad» + «Respuesta inmediata»:

| Versión | Total | Llamada | Mezcla EN+ES | Voces de fondo 3 dB | RTF |
|---|---|---|---|---|---|
| Inicial | 8,7 % | 2,6 % | 0,8 % | 48 % | 0,10 |
| Sin recortar el final de la frase | 7,2 % | 0,6 % | 0,8 % | 46 % | 0,12 |
| + segunda pasada (búsqueda en haz) en frases dudosas | **6,4 %** | 0,6 % | 0,8 % | 40 % | 0,15 |

Error según el volumen de las voces de fondo (40 frases, banda telefónica; voraz → con segunda pasada):

| Voces de fondo | 3 dB | 6 dB | 10 dB | 15 dB |
|---|---|---|---|---|
| Error | 52 % → 51 % | 27 % → 26 % | 9,9 % → 6,1 % | 2,2 % → 2,2 % |

- Sin las frases con voces de fondo a 3 dB (casi tan fuertes como la voz principal), el error del resto es inferior al 1 %. Ese caso extremo es el límite de los modelos que funcionan en tiempo real en una CPU antigua.
- Probado y descartado: el reductor de ruido RNNoise empeora el reconocimiento con voces de fondo (52 % → 63 %), porque trata las voces como voz y deforma la principal.

## Zenbook UX32 (Core i5-3317U, GeForce GT 620M, 4 GB)

- **Velocidad:** la misma prueba completa en WebAssembly de un solo hilo, como en el navegador, tardó 0,23 s por cada segundo de audio en el equipo de pruebas (Xeon 2,3 GHz). El i5-3317U (Ivy Bridge, 2 núcleos a 1,7–2,6 GHz, AVX sin AVX2) es unas 2–2,5 veces más lento por núcleo, así que se estima 0,46–0,58: tiempo real con margen. El texto es idéntico al de la ejecución nativa (6,4 %).
- **Instrucciones:** ONNX Runtime Web utiliza WebAssembly SIMD de 128 bits, que solo requiere SSE4.1 (Ivy Bridge lo tiene). No usa AVX2. Funciona en Chrome 109 (Windows 7).
- **Tarjeta gráfica:** la GT 620M (Fermi) no admite WebGPU, y Chrome 109 en Windows 7 tampoco. La configuración calibrada no usa la GPU. En el modo de pruebas, la GPU solo se usa con un adaptador WebGPU real que responda en menos de 3 s y con más de 4 GB de memoria.
- **Memoria:** el proceso con los dos motores alcanzó 0,9 GB como máximo (modelos q8 de 61 y 62 MB, memoria de WebAssembly y 8 minutos de audio). Hay que sumar el navegador (≈0,3–0,5 GB) y Windows 7 (≈1–1,5 GB). La grabación del modo Manual añade unos pocos MB, porque se guarda en bloques de 10 s. El total queda en torno a 2,5–3 GB, por debajo de 4 GB.

## Comparación con Live Captions (10 de diciembre de 2026, v1.0.0-rc.8)

Cuatro llamadas reales del usuario, segmentadas con «Respuesta inmediata» (318 frases). Referencia: transcripción de Vibe (Whisper large-v3-turbo), sin muletillas ni repeticiones. **Atención:** la referencia la escribió el mismo modelo Whisper large-v3-turbo que usa el perfil con tarjeta gráfica, así que ese perfil sale favorecido.

| Perfil | Llamada 70 s | Español 13 min | Inglés 3 min | Inglés con acento | Total |
| --- | --- | --- | --- | --- | --- |
| Tarjeta gráfica: Parakeet + Whisper turbo (elección por coincidencia) | 7,3 % | 15,4 % | 7,9 % | 22,6 % | 15,4 % |
| Whisper turbo solo | 10,1 % | 14,9 % | 7,9 % | 20,7 % | 14,8 % |
| CPU (ordenador sin GPU y Zenbook): Parakeet | 12,4 % | 20,2 % | 17,2 % | 37,1 % | 23,4 % |

Parte de la llamada de 70 s que Live Captions mostró (único texto de Live Captions disponible): Live Captions 7,1 %, Parakeet + Whisper turbo 7,9 %, Parakeet 15,7 %.

Whisper turbo se ejecutó en la CPU con el export int8 de sherpa-onnx (`turbo-real.py`); la aplicación usa fp16/q4 en la GPU, con el mismo modelo. `score-hybrid.py` aplica la misma elección que `chooseFinal` en `js/main.js`.

Tiempo desde el final de una frase hasta el texto final, con Parakeet en Chromium (Xeon de 4 núcleos, 3 hilos, 2,5 min de la llamada en español): mediana 1,5 s, p90 2,9 s. En ese equipo Parakeet tarda 0,3–0,45 s por segundo de audio, así que no hay texto provisional (se reserva la CPU para las frases finales).

## Cómo reproducirlo

Requiere Node.js 18 o posterior, Python 3 con `numpy`, `scipy` y `jiwer`, y `espeak-ng` (voces en español).

1. `npm install` (Transformers.js, ONNX Runtime, Whisper tiny/base/small y Kokoro desde npm).
2. Modelos Moonshine: copie `encoder_model.onnx` y `decoder_model_merged.onnx` de `@usefulsensors/moonshine-js` a `models/moonshine/{en-tiny,en-base,es-base}/quantized/`.
3. `node gen.mjs` genera el audio de `sentences.json`; `python3 mkseg.py` y `python3 mkseg2.py` crean las condiciones (llamada, mezcla, voces de fondo y divisiones).
4. `node asr.mjs moonshine:en-base`, `moonshine:en-tiny`, `moonshine:es-base`, `whisper:tiny`, `whisper:base`, `whisper:small` (añada `clean wasm` para medir WebAssembly). Para las condiciones difíciles: `SEGS=data/segments2.json TAG=-x node asr.mjs <motor> hard,split`.
5. `python3 score.py`, `python3 score2.py` y `python3 score-pack.py` muestran las tablas. Extremo a extremo: `TAIL=20 SEL=-0.15 node pipeline.mjs fast final` y `python3 score-pipe.py final`; voces de fondo: `python3 mkbabble.py 3 6 10 15`, `node hardeval.mjs data/seg-b10 b10` y `python3 hardscore.py b10`. `node chk-split.mjs` comprueba que el código de la aplicación (`js/score.js`) corta las frases en el mismo punto que el banco de pruebas.
