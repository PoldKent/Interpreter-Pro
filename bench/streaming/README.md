# Texto en vivo en CPU antigua (Core i7-3517U / i5-3317U)

Comparación de modelos de reconocimiento en streaming con las cuatro llamadas reales del usuario (10 de diciembre de 2026).
Las referencias y los audios están en la carpeta privada del proyecto (`benchmark/llamadas-reales/`), no en el repositorio.

| Motor | Llamada 70 s | Español 13 min | Inglés 3 min | Inglés con acento | Total | Texto en vivo |
| --- | --- | --- | --- | --- | --- | --- |
| Parakeet v3 int8 por frases (motor actual, penalización 0,5) | 11,8 % | 19,0 % | 18,6 % | 33,0 % | 22,0 % | No en el Zenbook |
| **Kroko streaming EN + ES en paralelo, idioma elegido por frase** | 10,1 % | 17,6 % | 15,3 % | 31,4 % | **20,2 %** | Sí, ~0,9 s (p90 1,4 s) + cálculo |
| Nemotron 3.5 streaming multilingüe 0.6B, bloque 1,12 s | 12,9 % | 20,9 % | 18,8 % | 38,0 % | 24,3 % | Sí |
| Nemotron 3.5 streaming multilingüe 0.6B, bloque 0,56 s | 18,0 % | 21,2 % | 20,2 % | 39,9 % | 25,4 % | Sí |
| NeMo FastConformer streaming 480 ms (solo inglés) | 21,9 % | — | 18,3 % | 37,9 % | — | Sí |

- Tramo de la llamada de 70 s visible en Live Captions: Live Captions 7,2 %, Kroko 10,1 %, Parakeet 12,2 %, Nemotron 14,4 %.
- Audio de prueba (`prueba-interpreter-pro.wav`): Kroko EN+ES llamada 1,0 %, mezcla EN+ES 0,8 %, voces de fondo a 3 dB 41 % (Parakeet 2,0 / 0,4 / 59 %).
- Kroko decodificado frase por frase (reiniciando el contexto) empeora mucho (30 %): hay que dejar los dos modelos escuchando sin cortes y elegir el idioma por frase con las marcas de tiempo de cada palabra.
- Parakeet como segunda pasada en las frases dudosas no mejora el total (21,9–24 %).
- Velocidad en WebAssembly, 1 hilo, Xeon Sapphire Rapids: Kroko EN 0,098 y ES 0,149 s por segundo de audio (sherpa-onnx WASM y onnxruntime-web dan lo mismo). Memoria con los dos modelos: ~370 MB. Descarga: 70 + 155 MB.

**Código de la aplicación** (`bench/stream.mjs`: mismo detector de frases, `js/kroko.js` y elección de idioma que la aplicación, con onnxruntime-node): llamada 70 s 10,1–10,7 %, español 17,7 %, inglés 15,0 %, acento 30,7 %, **total 20,0 %**; audio de prueba: llamada 1,0 %, mezcla 0,8 %, voces 3 dB 43 %. Con onnxruntime-web (WebAssembly, 1 hilo por modelo): 0,104 s (inglés) y 0,160 s (español) por segundo de audio, llamada 70 s 10,1 %. Texto provisional 0,9 s (p90 1,4 s) después de cada palabra y frase definitiva 1,1–1,2 s (p90 1,6 s) después de su final, sin contar el tiempo de cálculo.

`KROKO=/ruta/modelos node ../stream.mjs salida.json llamada.wav` (añada `ORT=web` para WebAssembly).

Reproducir: `bench.py parakeet <nombre>` (frases de `real.mjs DUMP`), `cont.py '<modelo>' <nombre>` (streaming continuo con marcas de tiempo), `pick3.py <en> <es>` (elección de idioma), `table.py`, `portion.py`, `packscore.py`; velocidad WASM con `kroko-wasm.js`, `ortweb.mjs` y `both.js`. Modelos: releases `asr-models` de k2-fsa/sherpa-onnx.

## Perfil con tarjeta gráfica (rc.14): Kroko + corrección con Whisper large-v3-turbo

Desde la rc.14, Kroko escribe el texto en vivo también en los ordenadores con tarjeta gráfica, y Whisper large-v3-turbo vuelve a transcribir cada frase. La versión de Whisper solo sustituye a la de Kroko si comparten al menos una cuarta parte de las palabras (o todas, si Kroko escribió una o dos), igual que `chooseFinal` en `js/main.js`.

| Versión final | Llamada 70 s | Español 13 min | Inglés 3 min | Inglés con acento | Total |
| --- | --- | --- | --- | --- | --- |
| Solo Kroko | 11,2 % | 18,2 % | 15,5 % | 30,7 % | 20,4 % |
| Solo Whisper (pista de idioma de Kroko) | 7,3 % | 13,0 % | 8,7 % | 22,3 % | 14,2 % |
| **Kroko + Whisper si coinciden** (umbral 0,25) | 7,3 % | 13,2 % | 8,5 % | 24,3 % | **14,8 %** |
| Igual, decidiendo con el texto en vivo cuando Whisper llega antes | 7,3 % | 13,2 % | 8,5 % | 24,3 % | 14,8 % |
| Parakeet + Whisper (rc.3 a rc.13, medido en la rc.9) | 7,3 % | 12,9 % | 8,3 % | 22,0 % | 14,0 % |

- Umbral de coincidencia: 0,15 → 14,7 %, 0,25 → 14,8 %, 0,34 → 15,1 %. Se mantiene 0,25, que protege de las traducciones de Whisper (coincidencia ≈ 0).
- La referencia (transcripciones de Vibe) es Whisper large-v3-turbo: favorece a Whisper. «Solo Whisper» no se usa porque en algunas tarjetas gráficas Whisper traduce o escribe texto sin sentido.
- Decidir en cuanto llega Whisper, comparándolo con el texto en vivo, no cambia la precisión y adelanta la frase definitiva: con una tarjeta gráfica que corrige una frase en 0,5 s, la frase queda definitiva unos 0,6 s después de terminar, frente a 1,0–1,5 s con Kroko.

Reproducir: `KROKO=/ruta/modelos node kroko-phrases.mjs salida llamada.wav` (frases, texto de Kroko y pista de idioma), `TURBO_DIR=... MEL=.../mel_filters.npz python3 turbo-phrases.py salida/llamada.json` (Whisper turbo int8 de sherpa-onnx, release `asr-models`) y `python3 score-correction.py salida carpeta-de-referencias`.
