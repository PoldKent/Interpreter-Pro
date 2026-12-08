# Interpreter Pro

Subtítulos e interpretación en vivo **inglés ↔ español** en el navegador, gratis y sin conexión.
La idea es que vaya tan rápido como los subtítulos en directo de Windows (Live Captions) y que el texto se pueda seleccionar, copiar y pegar como cualquier texto.

## Objetivos

- **App web (PWA):** funciona sin conexión después de la primera visita y no hay que instalar nada.
- **Equipo mínimo:** Windows 7 con Chrome 109 y 4 GB de RAM (Asus Zenbook UX32). Funciona solo con la CPU, sin GPU.
- **Multiplataforma:** Windows, Linux, macOS y Android. En Android solo se puede usar el micrófono.
- **Fuentes de audio:** micrófono, y audio del sistema o de una pestaña compartiendo la pantalla (solo en escritorio).
- **Texto seleccionable:** sin botón de copiar. El texto se selecciona con el ratón o el dedo y se copia con Ctrl+C o manteniendo pulsado. Las frases confirmadas no cambian, solo la línea en vivo se actualiza, y el desplazamiento automático se pausa mientras haya una selección. También se puede descargar en .txt o .srt.

## Tecnología prevista

| Pieza | Elección |
| --- | --- |
| Reconocimiento de voz | sherpa-onnx en WebAssembly o Transformers.js, con modelos Moonshine (Streaming para inglés y Base para español) |
| Traducción | Opus-MT en-es y es-en (ONNX) en un Web Worker |
| Detección de voz | Silero VAD |
| Interfaz | HTML y JavaScript, sin frameworks pesados, para que funcione en Chrome 109 |
| Motor opcional | Servidor local por WebSocket en `localhost` para PCs potentes |

## Hoja de ruta

1. Probar las demos de sherpa-onnx y Transformers.js en el Zenbook (Windows 7, Chrome 109, 4 GB) y medir el retraso, la CPU y la RAM.
2. Hacer el prototipo: micrófono y audio del sistema, y subtítulos en vivo con texto que se pueda seleccionar y copiar.
3. Añadir la traducción inglés ↔ español sin conexión.
4. Añadir el modo PWA sin conexión, con los modelos guardados en caché.
5. Añadir extras para navegadores modernos: ventana flotante (Document Picture-in-Picture) y WebGPU.
6. Añadir el servidor local opcional.

Plan completo: https://claude.ai/artifact/9ezDQRALRX8xZQGwXzHjxT
