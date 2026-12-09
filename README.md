<div align="center">

# Interpreter Pro

### Subtítulos en vivo en inglés y español, en tu navegador.

Gratis, sin anuncios, sin cuentas y sin conexión después de la primera visita.

[**▶ Abrir Interpreter Pro**](https://poldkent.github.io/Interpreter-Pro/) · [**♥ Apoyar el proyecto**](SUPPORT.md) · [Reportar un problema](https://github.com/PoldKent/Interpreter-Pro/issues)

![Portada de Interpreter Pro](docs/portada.png)

</div>

## ¿Qué hace?

Escucha tu micrófono, el sonido de la computadora o los dos, y escribe lo que se dice **en inglés y en español en la misma ventana flotante**, siempre encima de tus otras apps, como los subtítulos en directo de Windows.

El texto se selecciona y se copia como cualquier texto (sin botones especiales), así que puedes pegarlo en DeepL, Google Translate o donde quieras.

| | |
| --- | --- |
| ⚡ **Rápido y preciso** | Moonshine escribe mientras hablan y Whisper large-v3-turbo corrige cada frase al terminarla, en tu tarjeta gráfica. |
| 🌎 **Inglés y español juntos** | Detecta el idioma de cada frase. No hay que cambiar nada a mano. |
| 🪟 **Ventana flotante** | Siempre visible, con tamaño de letra y transparencia ajustables. |
| 📋 **Texto que se copia** | Selecciónalo y pulsa Ctrl+C. Lo nuevo no mueve la vista mientras seleccionas. |
| 💾 **Historial que no se pierde** | Todo queda guardado en tu navegador y se descarga en .txt o .srt. |
| 🔒 **Privado** | El audio no sale de tu computadora. Los modelos se descargan una vez y funcionan sin internet. |
| 💻 **Equipos modestos** | Sin tarjeta gráfica usa solo Moonshine, que va bien con la CPU. |

## Cómo se usa

1. Abre **[poldkent.github.io/Interpreter-Pro](https://poldkent.github.io/Interpreter-Pro/)** en Chrome o Edge.
2. En **Ajustes**, elige qué quieres escuchar: tu micrófono, el sonido de la computadora o los dos.
3. Pulsa **Abrir subtítulos**. La primera vez descarga los modelos; después todo es inmediato.

> **Sonido de la computadora sin compartir pantalla:** la app busca sola la *Mezcla estéreo* de Windows o un cable virtual (VB-Cable A/B, VoiceMeeter) y lo usa para escuchar los altavoces. Si no hay ninguno, Ajustes te explica cómo activar la Mezcla estéreo en tres pasos. Compartir pantalla queda como último recurso.

### Consejos

- **Menos ruido, mejor texto:** usa **[NoiseClear v0.2.1](https://getnoiseclear.com/NoiseClear-Setup-0.2.1.exe)** (esa versión, no la última) con **VB-Cable**, y elige "CABLE Output" como micrófono.
- **Transparencia real:** Chrome no deja que una página se vuelva transparente; eso lo hace Windows. Instala [AutoHotkey v2](https://www.autohotkey.com/) y abre una vez [el ayudante](tools/transparencia.ahk). A partir de ahí, el control de transparencia de Ajustes funciona al instante y el ayudante se abre solo al encender la computadora.
- **Computadora lenta:** en Ajustes → Modo, elige *Lo más rápido*.

## ♥ Apoya Interpreter Pro

Interpreter Pro es gratis y lo seguirá siendo. Si te ayuda en tu trabajo como intérprete, en tus clases o en tus reuniones, puedes apoyar al desarrollador de forma voluntaria para que siga mejorando: traducción integrada, cancelación de ruido y una versión para el Zenbook con Windows 7.

**[Ver cómo apoyar →](SUPPORT.md)**

Los aportes no desbloquean funciones ni dan prioridad. También ayuda mucho [reportar problemas](https://github.com/PoldKent/Interpreter-Pro/issues) y compartir la app.

---

<details>
<summary><strong>Para desarrolladores</strong></summary>

### Probar en local

Hay que servir la página por HTTP; con doble clic no funciona porque usa Web Workers.

```
python -m http.server 8000
```

Después abre http://localhost:8000. GitHub Pages publica la rama `main`.

### Motores

- **Rápido y preciso** (predeterminado con tarjeta gráfica): Moonshine escribe el texto provisional al instante. Cuando la frase termina, Whisper (large-v3-turbo en la GPU) la vuelve a transcribir y la corrige en su sitio.
- **Lo más rápido** (predeterminado sin GPU): solo Moonshine. Inglés con tiny o base, español con base es ([izaaku16/moonshine-base-es-ONNX](https://huggingface.co/izaaku16/moonshine-base-es-ONNX)) y Whisper tiny para detectar el idioma.
- **Solo Whisper** (en Avanzado): más lento, por frases.

### Corte de frases

Detector de voz por energía con un nivel de ruido de fondo que se mide también mientras se habla. Modos en Ajustes → Avanzado: Conversación (5 / 600 ms / 8 s), Video o fondo (3 / 500 ms / 6 s), Lo más rápido (6 / 400 ms / 5 s) o Personalizado.

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, menús de Ajustes e Historial y plantilla de la ventana flotante |
| `js/main.js` | Ajustes, arranque y parada, motores y ventana flotante |
| `js/audio.js` | Captura de audio a 16 kHz, medidores por fuente y corte en frases |
| `js/moonshine-worker.js` | Moonshine con Transformers.js en un Web Worker |
| `js/asr-worker.js` | Whisper con Transformers.js en un Web Worker; detecta inglés o español |
| `js/captions-view.js` | Dibuja los subtítulos sin romper la selección |
| `js/transcript.js` | Historial guardado en el navegador y exportación |
| `css/` | Estilos de la portada y de la ventana flotante |
| `tools/transparencia.ahk` | Ayudante de AutoHotkey v2 para la transparencia de la ventana |

### Hoja de ruta

1. Traducción inglés ↔ español sin conexión (Opus-MT).
2. Cancelación de ruido integrada.
3. Modo PWA sin conexión con los modelos en caché.
4. Medir y ajustar en el Zenbook (Windows 7, Chrome 109, 4 GB).
5. Servidor local opcional para PCs potentes.

</details>

<div align="center">

Hecho con ♥ para intérpretes · [Apoyar el proyecto](SUPPORT.md)

</div>
