# Reducción de ruido del sonido del equipo

RNNoise (`vendor/noise-suppressor/`) en el sonido del equipo, opción «Reducir el ruido y la música de fondo del
sonido del equipo» (`denoiseSys` en `js/main.js`, `AudioCapture.start` en `js/audio.js`).

| Prueba | Qué mide |
| --- | --- |
| `node bench/ruido/musica.mjs <carpeta> [segundos]` | Crea `musica.wav` (instrumental sintética: arpegio, acordes, bajo y batería) y `ruido-rosa.wav`, a 16 kHz. |
| `MODELS=… ORT=… FONDO=<carpeta> node bench/ruido/navegador.mjs [variantes]` | En Chromium: captura en directo con el filtro en el micrófono y en el sonido del equipo a la vez; la casilla de la portada; y la prueba estándar de `prueba.html` con música o ruido de fondo, con y sin «Reducir el ruido y la música de fondo antes de transcribir». Variantes: `limpio`, `media`, `fuerte`, `rosa-media`, cada una con `+rnn` para usar el filtro. Modelos y onnxruntime-web como en `bench/lc-hybrid/`. |

## Resultados (15-12-2026, GitHub Actions, ubuntu-latest, Chromium, Kroko en la CPU)

Prueba estándar (89 s, bilingüe). Volumen del fondo respecto del nivel medio de la voz.

| Fondo | Sin filtro | Con RNNoise |
| --- | --- | --- |
| Ninguno | 3,3 % | 3,3 % |
| Música instrumental, 8 dB bajo la voz | 4,6 % | 4,0 % |
| Música instrumental, 3 dB bajo la voz | 55,8 % | 5,9 % |
| Ruido rosa, 8 dB bajo la voz | 5,6 % | 6,3 % |

Medidas de la señal (Node, el mismo WebAssembly): cada filtro usa ~2 % de un núcleo y retrasa el audio 21 ms. En las
pausas, RNNoise baja la música unos 5-7 dB y el ruido rosa unos 27-29 dB; la voz baja 0,6-3 dB según el volumen del
fondo. La música cantada no se probó: RNNoise trata el canto como voz.
