# Banco de pruebas de precisión y velocidad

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

## Cómo reproducirlo

Requiere Node.js 18 o posterior, Python 3 con `numpy`, `scipy` y `jiwer`, y `espeak-ng` (voces en español).

1. `npm install` (Transformers.js, ONNX Runtime, Whisper tiny/base/small y Kokoro desde npm).
2. Modelos Moonshine: copie `encoder_model.onnx` y `decoder_model_merged.onnx` de `@usefulsensors/moonshine-js` a `models/moonshine/{en-tiny,en-base,es-base}/quantized/`.
3. `node gen.mjs` genera el audio de `sentences.json`; `python3 mkseg.py` y `python3 mkseg2.py` crean las condiciones (llamada, mezcla, voces de fondo y divisiones).
4. `node asr.mjs moonshine:en-base`, `moonshine:en-tiny`, `moonshine:es-base`, `whisper:tiny`, `whisper:base`, `whisper:small` (añada `clean wasm` para medir WebAssembly). Para las condiciones difíciles: `SEGS=data/segments2.json TAG=-x node asr.mjs <motor> hard,split`.
5. `python3 score.py`, `python3 score2.py` y `python3 score-pack.py` muestran las tablas. `node chk-split.mjs` comprueba que el código de la aplicación (`js/score.js`) corta las frases en el mismo punto que el banco de pruebas.
