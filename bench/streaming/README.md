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

Los scripts de esta primera comparación (`bench.py`, `cont.py`, `pick3.py`, `table.py`, `portion.py`, `packscore.py`, `kroko-wasm.js`, `ortweb.mjs`, `both.js`) se retiraron en la versión 1.2.8; siguen en el historial de git (commit `a07ed08`). Modelos: releases `asr-models` de k2-fsa/sherpa-onnx.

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

## Cuatro tipos de equipo frente a Live Captions (rc.17)

Audio nuevo: **consulta médica con intérprete** (inglés y español alternándose cada pocos segundos, 10:52, 139 frases, 2 025 palabras de referencia: 1 163 en inglés y 862 en español). La referencia es la transcripción que envió el usuario; como las demás, no está en el repositorio. `score.py` la puntúa con `lang='mix'` (cifras en inglés o en español según la línea) y `langsplit.py` reparte los errores por idioma.

Qué usa la aplicación en cada tipo de equipo (lo decide sola al empezar):

| Equipo | Motor |
| --- | --- |
| 1. CPU potente sin tarjeta gráfica | Kroko inglés + español en la CPU |
| 2. CPU modesta con tarjeta gráfica modesta | Kroko; Whisper large-v3-turbo solo si la tarjeta gráfica transcribe la frase de prueba de 3 s en menos de 1,5 s (si no, como el 4) |
| 3. CPU y tarjeta gráfica potentes | Kroko + corrección con Whisper large-v3-turbo en la GPU |
| 4. CPU modesta sin tarjeta gráfica (Zenbook, Core i7-3517U) | Kroko inglés + español en la CPU |

### Precisión (error por palabra, mismo evaluador)

| Versión final | Llamada 70 s | Español 13 min | Inglés 3 min | Inglés con acento | 4 llamadas | Consulta con intérprete (inglés / español) | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Kroko, un idioma por frase (rc.14 a rc.16; equipos 1, 2 y 4) | 11,2 % | 18,2 % | 15,5 % | 30,7 % | 20,4 % | 23,4 % (19,5 / 28,7) | 21,6 % |
| **Kroko, idioma por tramos (rc.17; equipos 1, 2 y 4)** | 11,2 % | 18,2 % | 15,5 % | 31,0 % | 20,5 % | **20,2 %** (16,9 / 24,7) | **20,4 %** |
| Kroko + Whisper (rc.14 a rc.16; equipo 3) | 7,3 % | 13,2 % | 8,5 % | 24,3 % | 14,8 % | 25,9 % (22,0 / 31,1) | 19,2 % |
| **Kroko por tramos + Whisper; en conversación bilingüe, solo si no es más corto (rc.17; equipo 3)** | 7,3 % | 13,3 % | 8,5 % | 24,2 % | 14,8 % | **17,5 %** (14,1 / 22,2) | **15,9 %** |

- En la consulta, Whisper solo (30,0 %) es peor que Kroko: transcribe cada frase en un solo idioma y omite o traduce la parte del otro idioma (por ejemplo, «Your weight was good when the nurse checked it. La enfermera checó su peso» → «¿Tu peso fue bueno cuando la enfermera lo probó? La enfermera probó su peso»). Por eso, desde la rc.17, en una conversación bilingüe (al menos 3 tramos de cada idioma entre los 10 últimos de Kroko, o una frase en la que Kroko oyó los dos idiomas) la versión de Whisper no sustituye a la de Kroko si tiene menos del 90 % de sus palabras (`spokenLength` en `js/main.js`: sin repeticiones seguidas y cada cifra como una palabra). En la consulta: umbral 0,8 → 18,3 %, 0,85 → 18,1 %, 0,9 → 17,5 %. Aplicada siempre, también en las llamadas en un solo idioma, costaba 1,3 puntos en la llamada en español (13,2 → 14,5 %): allí Whisper acorta con razón las repeticiones de Kroko.
- Con una tarjeta gráfica rápida, Whisper suele llegar antes que la frase definitiva de Kroko y se decide con el texto en vivo: consulta 18,6 % en la rc.17, frente a 24,0 % en la rc.16, donde además la corrección se desactivaba sola en la frase 33 (las frases con dos idiomas contaban como «Whisper no coincide»). Desde la rc.17 no cuentan esas frases ni las comparaciones con el texto en vivo.
- Idioma por tramos (`splitLang` en `js/kroko.js`): la frase se parte donde ninguno de los dos modelos escribe nada durante 0,3 s. Pausa de 0,15 s → 24,1 % (tramos demasiado cortos para decidir), 0,2 s → 20,5 %, 0,3 s → 20,2 %, 0,5 s → 21,1 %, 1 s → 22,4 %.
- Tramo de la llamada de 70 s que mostró Live Captions (139 palabras, en inglés): **Live Captions 7,2 %**, Kroko 9,4 %, Kroko + Whisper 7,9 % (igual en rc.14 y rc.17). En inglés de una sola persona, Live Captions sigue por delante de Kroko y empata con la corrección de Whisper (1 palabra de diferencia).
- Live Captions transcribe un solo idioma a la vez; en la consulta, el 43 % de las palabras son en español. Falta su texto de la consulta para medirlo.

### Velocidad del texto en vivo (tiempo real, `realtime.mjs`)

Tres minutos de la consulta (60–240 s) reproducidos en tiempo real; cada modelo en su propio hilo con ONNX Runtime Web (WebAssembly, 1 hilo), como en el navegador. La CPU modesta se emula limitando el proceso con un grupo de control (`cpu.cfs_quota_us`): 0,8 núcleos del servidor de pruebas equivalen aproximadamente a los dos núcleos del Zenbook (cada uno, unas 2,5 veces más lento); 0,5 núcleos, al Zenbook ocupado con la llamada.

| Equipo emulado | Texto en vivo (mediana / p90) | Frase definitiva (mediana / p90) | Tiempo de cálculo por segundo de audio (inglés / español) |
| --- | --- | --- | --- |
| CPU completa (Xeon, 4 hilos) | 1,08 / 1,57 s | 1,36 / 1,70 s | 0,10 / 0,15 s |
| 0,8 núcleos (≈ Zenbook) | 1,19 / 1,69 s | 1,49 / 1,83 s | 0,17 / 0,26 s |
| 0,5 núcleos (Zenbook ocupado) | 1,41 / 1,90 s | 1,70 / 2,03 s | 0,31 / 0,43 s |

- El mínimo lo marca Kroko, que procesa bloques de 1,28 s: aun con una CPU muy rápida, cada palabra tarda alrededor de 1 s en aparecer. Con tarjeta gráfica, el texto en vivo es el mismo; la corrección de Whisper llega después (no se puede medir aquí, no hay GPU).
- La latencia de Live Captions no se ha medido.

### Whisper en la CPU (para el equipo 1): descartado

- El codificador de Whisper large-v3-turbo de sherpa-onnx acepta cualquier longitud: con una ventana de 10 s en lugar de 30 s, la consulta queda en 17,9 % (frente a 17,5 %) con unas 7 veces menos cálculo (`turbo-window.py`, `WIN=10`). Con la ventana ajustada a la frase (+1 s), Whisper inventa texto (45 %).
- Pero en WebAssembly (ONNX Runtime Web, int8) el codificador con ventana de 10 s tarda 9,3 s con 4 hilos y 14,1 s con 1 hilo en el servidor de pruebas (0,8 s en nativo): más que la propia frase. No sirve para corregir en vivo en el navegador.

Reproducir: `TOKENS=1 KROKO=... node kroko-phrases.mjs salida llamada.wav ...` (frases y piezas de los dos modelos), `VAR=split GAP=0.3 node relang.mjs salida salida-split`, `python3 turbo-phrases.py salida/<llamada>.json`, `python3 profiles.py salida salida-split carpeta-de-referencias`; velocidad: `KROKO=... ORT_PATH=... node realtime.mjs consulta.wav 60 180` (dentro de un grupo de control para emular la CPU modesta).

## Pausa de los modelos en silencios largos (v1.2.0)

`js/silence-gate.js`, común a la aplicación, a `prueba.html` y a estos bancos de pruebas. Tras 3 s sin voz, sin ninguna frase abierta ni pendiente, deja de enviar audio a los dos modelos y guarda el último 1,5 s (hasta 2,8 s, para respetar la cuadrícula de bloques de 1,28 s). Al volver la voz (umbral la mitad del del detector de frases), los modelos empiezan una secuencia nueva con ese audio guardado. Se desactiva en Opciones avanzadas («Pausar el reconocimiento en los silencios largos») y en `prueba.html`.

Casos nuevos (`gate-cases.py`): las 12 intervenciones del audio de la prueba (español e inglés alternados, así que cada pausa va seguida de un cambio de idioma) unidas con pausas de 2, 4, 10 y 60 s, en cuatro órdenes distintos; en cuatro versiones: normal, inicio de frase suave (de −30 dB a 0 dB en 1,2 s), voz baja (−14 dB) y ruido rosa de fondo a 15 dB por debajo de la voz.

| Error por palabra (global / inglés / español) | Sin pausa | Pausa, los modelos siguen con su estado | **Pausa, los modelos se reinician (elegida)** |
| --- | --- | --- | --- |
| 13 casos con pausas | 4,65 / 5,00 / 7,01 % | 4,72 / 4,90 / 6,69 % | **3,63 / 4,41 / 4,85 %** |
| Primeras palabras de cada intervención perdidas (de 156) | 38 | 44 | **31** |
| Audio que no se procesa | 0 % | 50 % | 50 % |
| Consulta médica con intérprete | 18,7 % (16,4 / 21,8) | 19,7 % (sin alinear la cuadrícula) | **18,6 %** (16,2 / 21,9) |
| Llamada 70 s, español 13 min, inglés 3 min, inglés con acento | 9,6 / 17,9 / 15,3 / 31,8 % | igual | igual (no hay silencios de más de 3 s) |

- El texto de Kroko cambia algo según dónde cae cada palabra dentro del bloque de 1,28 s: la consulta médica sin pausa, desplazada 0,32 o 0,64 s, da 19,0 y 19,1 %. Por eso el audio guardado se recorta respetando la cuadrícula de bloques de la sesión; sin esto, cada reanudación movía la cuadrícula y la consulta variaba entre 17,7 y 19,7 % según el ajuste, sin relación con la pausa.
- Seguir con el estado de antes de la pausa pierde más primeras palabras: el modelo del otro idioma «recuerda» lo anterior y deja de escribir; si el tramo tiene menos de 3 palabras, la elección de idioma conserva la de la frase anterior y el tramo se pierde. Reiniciar los modelos lo evita.
- Con ruido de fondo continuo los modelos no se pausan (el ruido supera el umbral para reanudar): mismo resultado y ningún ahorro.

Tiempo real (`GATE=on node realtime.mjs pausas-r1.wav 0 400`, 311 s, 55 % en silencio), núcleos ocupados de media por todo el proceso:

| | Segundos con voz | Segundos en silencio | Total | Texto en vivo (mediana / p90) | Frase definitiva (mediana / p90) |
| --- | --- | --- | --- | --- | --- |
| Sin pausa | 0,31 | 0,30 | 0,31 | 1,12 / 1,60 s | 1,39 / 1,81 s |
| Con pausa | 0,32 | 0,03 | 0,14 | 1,13 / 1,60 s | 1,44 / 1,92 s |

- En silencio la CPU baja un 92 %; con voz continua no cambia (como se esperaba). Al reanudar, los modelos procesan de golpe el audio guardado (1,5–2,8 s): la frase definitiva se retrasa unos 0,1 s en el p90; el texto en vivo no cambia. En un equipo lento ese retraso será mayor: hay que medirlo en la Zenbook.

Reproducir: `python3 gate-cases.py casos`, `GATE=off|on|reset KROKO=... ORT_PATH=... node gate-sim.mjs salida casos/*.wav llamada.wav ...`, `python3 gate-score.py carpeta-de-referencias casos salida-off salida-reset`.

## Corrección por tramos y final de turno (v1.4.1)

Dos cambios para los cambios de idioma sin pausa de una consulta con intérprete:

- **Final de turno** (`SPLIT_TAIL` en `js/kroko.js`): si al final de la frase el modelo de inglés calla al menos 0,4 s mientras el de español escribe una palabra o más, ese final forma su propio tramo en español (antes, con menos de 3 palabras, se quedaba con el idioma anterior y se perdía). En los dos sentidos mejoraba más la consulta (17,6 %) pero empeoraba la llamada en español (18,6 → 19,0 %).
- **Corrección por tramos** (`partPieces` en `js/kroko.js`, `chooseParts` en `js/main.js`): en las frases que Kroko parte por idiomas, el audio se corta donde Kroko vio el cambio, adelantado `SPLIT_SHIFT` (0,25 s: en la prueba exigente los cortes de Kroko llegan una mediana de 0,24 s después del cambio real), y Whisper transcribe cada tramo con su idioma. Cada tramo de Whisper sustituye al de Kroko solo si coincide con él y no es más corto.

| Error por palabra (global / inglés / español) | Kroko | Kroko + Whisper (frase entera) | Kroko + Whisper por tramos |
| --- | --- | --- | --- |
| Prueba exigente, v1.3.3 | 11,6 % | 8,7 % (8,0 / 9,5) | — |
| Prueba exigente, v1.4.1 (con final de turno) | 11,5 % | 8,5 % (8,0 / 9,2) | **8,0 %** (7,1 / 9,2) |
| Consulta médica, v1.3.3 | 17,8 % | 15,6 % (13,8 / 17,9) | — |
| Consulta médica, v1.4.1 (con final de turno) | 17,8 % | 15,5 % (13,8 / 17,7) | **14,1 %** (11,3 / 17,7) |
| Llamada 70 s / español 13 min / inglés 3 min / inglés con acento (solo Kroko) | 11,2 / 18,6 / 14,0 / 30,9 % → 11,2 / 18,6 / 14,0 / 30,7 % | — | — |

- Corte sin adelantar: consulta 14,5 %, exigente 8,0 %; adelantado 0,15 s: 14,3 %; 0,25 s: 14,0 % (medido con el final de turno en los dos sentidos). Cortar en el punto de menos energía cercano no mejoró (exigente 8,5 %).
- Elegir la versión de Whisper por tramos sin la regla «no más corto» empeora (Whisper omite a veces el final de la frase anterior que cae en el mismo tramo).
- Whisper aquí es la exportación int8 de sherpa-onnx en la CPU (la aplicación usa fp16/q4 en WebGPU); las diferencias entre versiones son comparables, las cifras absolutas no son las del navegador.

Reproducir: `TOKENS=1 KROKO=... node kroko-phrases.mjs salida llamada.wav`, `python3 turbo-phrases.py salida/llamada.json`, `node split-pieces.mjs salida/llamada.json`, `python3 turbo-pieces.py salida/llamada.json` y `node split-whisper.mjs salida/llamada.json referencia.txt`.

## Motor v1.5.0: el texto final es el de Whisper (21-12-2026)

`final-whisper.mjs` compara la versión final del perfil con tarjeta gráfica con la regla anterior (Whisper solo si coincidía al menos en un 25 % con Kroko) y la nueva (Whisper salvo que no aporte nada válido: vacío, ruido, más corto en conversación bilingüe, escrito en el otro idioma o sin casi ninguna palabra en común con Kroko). Mismo evaluador (`score.py`), Whisper large-v3-turbo int8 de sherpa-onnx en CPU.

| Versión final | Llamada 70 s | Español 13 min | Inglés 3 min | Inglés con acento | Consulta con intérprete | Total |
| --- | --- | --- | --- | --- | --- | --- |
| Solo Kroko | 11,2 % | 18,6 % | 14,0 % | 30,7 % | 17,8 % | 19,3 % |
| Solo Whisper (por tramos en frases bilingües) | 7,9 % | 15,4 % | 14,0 % | 25,1 % | 20,4 % | 18,4 % |
| Regla anterior (si no se desactivaba) | 7,9 % | 14,2 % | 11,3 % | 25,8 % | 14,2 % | 15,4 % |
| **Regla nueva (v1.5.0)** | 6,7 % | 14,7 % | 10,9 % | 23,9 % | 14,3 % | **15,2 %** |

- El filtro de «sin palabras en común» entre 0,05 y 0,2 da lo mismo (15,5 % sin la comprobación de idioma); sin ningún filtro, 16,3 %. La comprobación de idioma (Whisper escribió la frase en el idioma que no eligió Kroko) aporta 0,3 puntos.
- Repetir Whisper con el idioma final de Kroko en esas frases (13 de 485) da 15,1 %: no compensa una segunda pasada.

Reproducir: `TOKENS=1 KROKO=... node kroko-phrases.mjs salida llamada.wav`, `turbo-phrases.py`, `split-pieces.mjs`, `turbo-pieces.py` y `node final-whisper.mjs salida carpeta-de-referencias` (`MIS=archivo.json` para la variante que repite Whisper).
