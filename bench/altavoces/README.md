# Altavoces de Windows a través del programa (sin compartir la pantalla)

Prueba de `js/native-audio.js`: el programa para Windows (`windows/InterpreterPro/SpeakerCapture.cs`) envía el sonido
de los altavoces a la página en trozos de 20 ms de PCM de 16 bits a 16 kHz.

| Prueba | Qué mide | Resultado (15-12-2026) |
| --- | --- | --- |
| `MODELS=… ORT=… node bench/altavoces/navegador.mjs [estandar\|exigente]` | La aplicación real (Chromium) con un sustituto del programa 0.3 en Windows 10 (sin Live Captions) que envía el audio de la prueba al ritmo real, frente a la misma prueba por un micrófono falso. Comprueba también Ajustes, el aviso de versión nueva y la reproducción del Historial. | Estándar: error final 4,0 % frente a 4,3 % por micrófono; palabra visible a los 1,73 s (p90 2,33) frente a 1,69 s (p90 2,26). Sin errores de JavaScript. |

Los modelos y onnxruntime-web se preparan como en `bench/lc-hybrid/README.md`. La captura real de WASAPI solo se
puede comprobar en Windows.
