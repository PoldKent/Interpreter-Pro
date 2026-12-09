# Reducción de ruido (RNNoise en WebAssembly)

Archivos copiados sin cambios (salvo la línea del mapa de código) del paquete
[@sapphi-red/web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor) 0.4.2:

| Archivo | Origen | Licencia |
| --- | --- | --- |
| `rnnoise-worklet.js` | `dist/rnnoise/workletProcessor.js` (incluye [shiguredo/rnnoise-wasm](https://github.com/shiguredo/rnnoise-wasm)) | MIT (web-noise-suppressor), Apache-2.0 (rnnoise-wasm) |
| `rnnoise.wasm`, `rnnoise_simd.wasm` | `dist/` | BSD-3-Clause ([xiph/rnnoise](https://github.com/xiph/rnnoise)), Apache-2.0 (compilación de Shiguredo) |

RNNoise es la misma tecnología de reducción de ruido en la que se basa NoiseClear.
El texto de la licencia MIT está en `LICENSE-web-noise-suppressor`.
