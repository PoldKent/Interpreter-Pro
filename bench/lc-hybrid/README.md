# Modo híbrido de Windows 11 (Live Captions en vivo + frase definitiva propia)

Pruebas de `js/lc-hybrid.js`, que reparte el texto de las dos Live Captions entre las frases del detector de voz.

| Prueba | Qué mide | Resultado (15-12-2026) |
| --- | --- | --- |
| `node bench/lc-hybrid/sim.mjs` | Simulación sin navegador: palabras de Live Captions asignadas a otra frase, palabras que faltan al llegar la final, repeticiones tras la final, instancia del idioma correcto en vivo y palabras mostradas con la instancia de su idioma (v1.4.2: tramos por idioma de Kroko; `--sin-tramos` como antes). `--propias`: la instancia del otro idioma escribe palabras de su idioma (caso difícil). | Estándar: 1,0 % asignadas a otra frase, 1,7 % faltan, 0 repetidas, idioma correcto 95 % del tiempo (64 % en el primer 1,3 s de cada frase); palabras con su instancia 99 %. Exigente: 1,4 % / 2,6 % / 0 / 88 % (64 %); palabras con su instancia: en vivo 72,9 → 98,9 %, en la línea provisional 69,7 → 99,3 % (16-12-2026). |
| `MODELS=… ORT=… node bench/lc-hybrid/navegador.mjs [estandar\|exigente]` | La aplicación real (Chromium, micrófono falso) sin programa y con un sustituto del programa que envía Live Captions simuladas (retraso 0,45-1,1 s, mediana 0,7 s). | Estándar: palabra visible a los 0,79 s (p90 1,06) frente a 1,72 s (p90 2,29); error final 5,3 % frente a 5,9 %. Exigente: 0,79 s (p90 1,12) frente a 1,61 s (p90 2,12); error final 12,0 % frente a 11,6 %. Sin errores de JavaScript. |

| `MODELS=… ORT=… node bench/lc-hybrid/prueba-lc.mjs [estandar\|exigente]` | La página `prueba.html` dentro del programa (simulado): audio propio + texto correcto pegado, Live Captions a la vez. Live Captions simuladas: 0,7 s de retraso, 5 % de palabras mal y 10 % de palabras del otro idioma. | Informe: Interpreter Pro 3,3 %, en pantalla 1,34 s; Live Captions 14,9 % (lo esperado: 5 % + 10 %), 0,51 s con el mismo reloj; sin errores de JavaScript. |

El retraso real de Live Captions y lo que escribe la instancia del otro idioma solo se conocerán con el programa en
Windows 11: ejecútelo con `--registro` para guardar cada lectura con su momento y ajustar `LC_LATENCY_MS` y la
elección de instancia.
