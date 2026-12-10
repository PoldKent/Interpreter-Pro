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

Reproducir: `bench.py parakeet <nombre>` (frases de `real.mjs DUMP`), `cont.py '<modelo>' <nombre>` (streaming continuo con marcas de tiempo), `pick3.py <en> <es>` (elección de idioma), `table.py`, `portion.py`, `packscore.py`; velocidad WASM con `kroko-wasm.js`, `ortweb.mjs` y `both.js`. Modelos: releases `asr-models` de k2-fsa/sherpa-onnx.
