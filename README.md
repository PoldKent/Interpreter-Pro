# Interpreter Pro

Subtítulos e interpretación en vivo **inglés ↔ español** en el navegador, gratis y sin conexión.
La idea es que vaya tan rápido como los subtítulos en directo de Windows (Live Captions) y que el texto se pueda seleccionar, copiar y pegar como cualquier texto.

## Objetivos

- **App web (PWA):** funciona sin conexión después de la primera visita y no hay que instalar nada.
- **Equipo mínimo:** Windows 7 con Chrome 109 y 4 GB de RAM (Asus Zenbook UX32). Funciona solo con la CPU, sin GPU.
- **Multiplataforma:** Windows, Linux, macOS y Android. En Android solo se puede usar el micrófono.
- **Fuentes de audio:** micrófono, y audio del sistema o de una pestaña compartiendo la pantalla (solo en escritorio).
- **Texto seleccionable:** sin botón de copiar. El texto se selecciona con el ratón o el dedo y se copia con Ctrl+C o manteniendo pulsado. Las frases confirmadas no cambian, solo la línea en vivo se actualiza, y el desplazamiento automático se pausa mientras haya una selección. También se puede descargar en .txt o .srt.

## Prototipo

![Ventana flotante de subtítulos](docs/ventana-flotante.png)

La página de ajustes ([captura](docs/pagina-ajustes.png)) permite:

- **Escuchar:** el micrófono, el audio del sistema o de una pestaña, o los dos a la vez. Unos indicadores con el nivel de sonido muestran qué se está escuchando.
- **Elegir la entrada de micrófono**, por ejemplo la salida de VB-Cable.
- **Idioma:** inglés y español en la misma ventana (se detecta en cada frase), solo inglés o solo español.
- **Modelo:** Whisper tiny o base para equipos modestos (CPU) y small o large-v3-turbo para PCs con GPU (WebGPU).
- **Ventana flotante:** siempre visible en Chrome y Edge 116 o superior; en Chrome 109 se abre como ventana normal. Se ajustan el ancho, el alto, la letra, los colores y la opacidad.
- **Historial:** se guarda en el navegador y no se pierde al recargar. Se puede descargar en .txt o .srt.

### Cómo probarlo

La página necesita servirse por HTTP; abrir el archivo con doble clic no funciona porque usa un Web Worker.

```
python -m http.server 8000
```

Después abre http://localhost:8000 en Chrome o Edge. La primera vez se descarga el modelo elegido (de ~40 MB a ~1 GB); después funciona sin conexión.

También se puede publicar con GitHub Pages (Settings → Pages → rama `main`, carpeta raíz).

### Recomendación para el ruido

Usa **NoiseClear v0.2.1** (esa versión, no la última) con **VB-Cable**: NoiseClear limpia el micrófono y envía el audio a VB-Cable. En la página elige "CABLE Output (VB-Audio Virtual Cable)" como entrada de micrófono. La cancelación de ruido integrada llegará más adelante.

### Cortar las frases

En *Motor → Cómo cortar las frases* elige un modo en vez de mover los ajustes a mano:

| Modo | Para qué | Sensibilidad / pausa / máximo |
| --- | --- | --- |
| Conversación (recomendado) | Una persona al micrófono | 5 / 600 ms / 8 s |
| Video, reunión o música de fondo | Audio del sistema o VB-Cable con fondo | 3 / 500 ms / 6 s |
| Lo más rápido | Frases cortas casi al instante | 6 / 400 ms / 5 s |
| Personalizado | Tus valores, con explicación de cada uno | |

### Transparencia de la ventana flotante

Un navegador no puede hacer transparente su propia ventana. Instala [AutoHotkey v2](https://www.autohotkey.com/) y deja abierto `tools/transparencia.ahk`: el control *Ajustes → Transparencia de la ventana* se aplica al momento. La primera vez, el ayudante se añade al inicio de Windows (la página anuncia la opacidad en su título y el ayudante la aplica a la ventana de subtítulos). También tiene atajos: <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>↓</kbd>/<kbd>↑</kbd> y <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>0</kbd>.

### Motores

- **Rápido y preciso (predeterminado con tarjeta gráfica):** Moonshine escribe el texto provisional al instante. Cuando la frase termina, Whisper (large-v3-turbo en la GPU) la vuelve a transcribir y la corrige en su sitio. Mientras tanto, la frase se ve más tenue.
- **Lo más rápido (predeterminado sin GPU):** solo Moonshine. Inglés con tiny o base, español con base es ([izaaku16/moonshine-base-es-ONNX](https://huggingface.co/izaaku16/moonshine-base-es-ONNX)) y Whisper tiny para detectar el idioma.
- **Solo Whisper** (en Avanzado): más lento, por frases.

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, menús de Ajustes e Historial y plantilla de la ventana flotante |
| `js/main.js` | Ajustes, arranque y parada, cola del motor y ventana flotante |
| `js/audio.js` | Captura de audio a 16 kHz, medidores por fuente y corte en frases |
| `js/moonshine-worker.js` | Moonshine con Transformers.js en un Web Worker (motor principal) |
| `js/asr-worker.js` | Whisper con Transformers.js en un Web Worker; detecta inglés o español |
| `js/captions-view.js` | Dibuja los subtítulos sin romper la selección |
| `js/transcript.js` | Historial guardado en el navegador y exportación |
| `css/` | Estilos de la página y de la ventana flotante |
| `tools/transparencia.ahk` | Script de AutoHotkey v2 para hacer transparente la ventana de subtítulos |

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
