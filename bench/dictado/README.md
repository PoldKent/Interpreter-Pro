# Correos, teléfonos y direcciones dictados

| Archivo | Uso |
| --- | --- |
| `reglas.mjs` | Reglas de escritura (`js/dictation.js`) sin audio: lo que cambia y lo que no debe tocarse. `node reglas.mjs` |
| `gen.py` | Audio sintético (voces Piper, banda telefónica) con datos inventados al azar. Necesita `sherpa-onnx==1.12.30` y las voces de sus releases (`en_US-libritts_r-medium` y cuatro en español) |
| `puntuar.mjs` | Cuántos datos quedan bien escritos, con las frases de `../streaming/kroko-phrases.mjs` |
| `navegador.mjs` | La aplicación real en Chromium con un audio por el micrófono |

Resultados de la v1.14.0, solo con el procesador (Kroko), 72 casos por grupo. La semilla 1 sirvió para ajustar la búsqueda; la 2 se usó para comprobarla y para corregir algunas reglas de escritura, así que no es del todo independiente.

| | Semilla 1 | Semilla 2 |
| --- | --- | --- |
| v1.13.0, como salía en pantalla | 0 | 0 |
| v1.13.0 con las reglas de escritura nuevas | 35 | 33 |
| v1.14.0 | 46 | 38 |

Parámetros de la búsqueda (`DICT_BEAM` en `js/kroko.js`): ventaja de 0,5 por letra. Con 0,8 aparecen cifras que nadie dijo; con 0,25 se pierden más. Un freno al silencio recuperaba alguna cifra más, pero también inventaba otras: se quitó.
