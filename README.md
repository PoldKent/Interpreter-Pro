<div align="center">

# Interpreter Pro

### Subtítulos en vivo en inglés y español, directamente en el navegador.

Sin costo, sin anuncios, sin registro y sin conexión a internet después de la primera visita.

[**▶ Abrir Interpreter Pro**](https://poldkent.github.io/Interpreter-Pro/) · [**♥ Apoyar el proyecto**](SUPPORT.md) · [Reportar un problema](https://github.com/PoldKent/Interpreter-Pro/issues)

![Portada de Interpreter Pro](docs/portada.png)

</div>

## Descripción

Interpreter Pro transcribe en tiempo real el micrófono, el audio del sistema o ambos, y muestra el texto **en inglés y en español en una misma ventana flotante**, visible sobre las demás aplicaciones, de forma similar a los subtítulos en directo de Windows.

El texto puede seleccionarse y copiarse como cualquier otro texto, sin botones adicionales, para pegarlo en DeepL, Google Translate u otra aplicación.

| | |
| --- | --- |
| ⚡ **Rápido en cualquier equipo** | Dos motores Moonshine (inglés y español) en tiempo real, incluso en portátiles de 2012 sin tarjeta gráfica compatible y con 4 GB de memoria. |
| 🌎 **Inglés y español** | El idioma de cada frase se detecta automáticamente. |
| 🪟 **Ventana flotante** | Siempre visible y discreta, con el tamaño de letra y los colores que se elijan. |
| 📋 **Texto seleccionable** | Se copia con Ctrl+C. El texto nuevo no desplaza la vista mientras hay una selección activa. |
| 💾 **Historial permanente** | Todo el texto se guarda en el navegador y puede descargarse en formato .txt. |
| 🔒 **Privacidad** | El audio no sale del equipo. Los modelos se descargan una sola vez y funcionan sin conexión. |
| 💻 **Equipos modestos** | Sin tarjeta gráfica se utiliza solo Moonshine, que funciona correctamente en la CPU. |
| 🔇 **Reducción de ruido** | RNNoise (la misma tecnología de NoiseClear) limpia el micrófono dentro de la aplicación, sin instalar nada. |
| 📱 **Teléfonos y tabletas** | Subtítulos a pantalla completa con el micrófono en Chrome para Android y Safari para iPhone y iPad. |

## Uso

1. Abra **[poldkent.github.io/Interpreter-Pro](https://poldkent.github.io/Interpreter-Pro/)** en Chrome o Edge.
2. En **Ajustes**, seleccione la fuente de audio: micrófono, audio del sistema o ambos.
3. Pulse **Empezar**. La primera vez se descargan los modelos; las siguientes veces el inicio es inmediato.

> **Dispositivos predeterminados:** el micrófono que se utiliza es el configurado en Windows como *predeterminado para comunicaciones*. Puede cambiarse directamente en Ajustes, en la sección «Fuente de audio».
>
> **Audio del sistema sin compartir la pantalla:** la aplicación detecta automáticamente un cable virtual (VB-Cable, VoiceMeeter) o la *Mezcla estéreo* de Windows. Configuración recomendada con [VB-Cable](https://vb-audio.com/Cable/):
>
> 1. En `mmsys.cpl` → **Reproducción**, establezca **CABLE Input** como dispositivo predeterminado.
> 2. En **Grabar** → propiedades de **CABLE Output** → **Escuchar**, active *Escuchar este dispositivo* y seleccione sus auriculares o altavoces.
> 3. Verifique que su micrófono real sea el dispositivo de comunicaciones predeterminado.
>
> Compartir la pantalla («Toda la pantalla» con «Compartir también el audio del sistema») se reserva como último recurso.

### Teléfonos y tabletas

En Chrome para Android y Safari para iPhone y iPad, los subtítulos se muestran a pantalla completa y la pantalla permanece encendida mientras se transcribe. Los navegadores móviles solo permiten capturar el micrófono: el audio de otras aplicaciones y de las llamadas no está disponible. 

### Precisión medida

En pruebas con frases de atención telefónica en inglés y español ([bench/](bench/README.md)), el modo *Máxima velocidad* (dos motores Moonshine base) obtuvo un 0,6 % de error en audio de llamada y es la única opción que funciona en tiempo real en equipos antiguos sin tarjeta gráfica. Las frases con baja confianza reciben una segunda pasada más cuidadosa (búsqueda en haz). Con voces de fondo casi tan fuertes como la voz principal, el error sigue siendo alto en cualquier modelo que funcione en tiempo real. Cuando una frase contiene los dos idiomas, la aplicación la divide y transcribe cada parte con su motor.

### Historial: Automático o Manual con grabación

- **Automático** (predeterminado): todo el texto se agrega a un único historial continuo.
- **Manual con grabación** (Ajustes → Más opciones → Historial y grabaciones): el botón principal pasa a ser *Grabar*. Cada grabación, por ejemplo cada llamada, se guarda por separado con su texto y una copia del audio en Opus (unos 11 MB por hora con una fuente y 14 MB por hora con dos; con micrófono y sistema, estéreo con el micrófono a la izquierda y el sistema a la derecha). En Historial → Grabaciones puede escucharla, hacer clic en la hora de una frase para oír ese momento, cambiarle el nombre, descargar el texto y el audio o borrarla. También puede borrar automáticamente las grabaciones antiguas.
- Todo se guarda solo en este equipo (IndexedDB) y nada se envía a ningún servidor. Antes de grabar una llamada, informe a los participantes y obtenga su consentimiento cuando la ley lo exija.

### Recomendaciones

- **Reducción de ruido externa (opcional):** además de la reducción integrada, puede utilizar **[NoiseClear v0.2.1](https://getnoiseclear.com/NoiseClear-Setup-0.2.1.exe)** (se recomienda esta versión, no la más reciente) junto con **VB-Cable**, y configurar «CABLE Output» como micrófono predeterminado para comunicaciones. En ese caso, desactive la reducción integrada para no procesar la voz dos veces. Mientras VB-Cable esté ocupado por NoiseClear, la aplicación no lo usa como audio del sistema; para los altavoces utilice Mezcla estéreo, otro cable virtual o «Compartir audio del sistema».
- **Configuración calibrada:** dos motores Moonshine base y *Respuesta inmediata*, en todos los equipos. Los modelos no se eligen en la interfaz.
- **Llamadas con mucho contexto:** en Ajustes → Más opciones, *Frases completas* agrupa el habla en frases de al menos 4 segundos, lo que puede mejorar la precisión a cambio de mostrar el texto final más tarde.

## ♥ Apoyar Interpreter Pro

Interpreter Pro es y seguirá siendo gratuito. Si le resulta útil en su trabajo de interpretación, en clases o en reuniones, puede apoyar voluntariamente al desarrollador para continuar con las mejoras previstas: traducción integrada, cancelación de ruido y una versión para equipos con Windows 7.

**[Ver cómo apoyar →](SUPPORT.md)**

Los aportes no desbloquean funciones ni otorgan prioridad. También es de gran ayuda [reportar problemas](https://github.com/PoldKent/Interpreter-Pro/issues) y recomendar la aplicación.

---

<details>
<summary><strong>Para desarrolladores</strong></summary>

### Probar en local

La página debe servirse por HTTP; al abrirla directamente desde el disco no funciona, porque utiliza Web Workers.

```
python -m http.server 8000
```

A continuación, abra http://localhost:8000. GitHub Pages publica la rama `main`.

### Motores

La configuración está calibrada y no se elige en la interfaz: Moonshine base en inglés y Moonshine base en español ([izaaku16/moonshine-base-es-ONNX](https://huggingface.co/izaaku16/moonshine-base-es-ONNX)), en WebAssembly (CPU), sin usar la tarjeta gráfica.

**Modo de pruebas:** al abrir la página con `?pruebas` (por ejemplo, `https://poldkent.github.io/Interpreter-Pro/?pruebas`) vuelven a aparecer los selectores de motor y de modelo: *Rápido y preciso* (Moonshine más Whisper, large-v3-turbo con WebGPU), *Máxima velocidad* (solo Moonshine, tiny o base) y *Solo Whisper*. Con 4 GB de memoria o menos, o sin un adaptador WebGPU real, nunca se usa la tarjeta gráfica ni el modelo de 1 GB.

### Inglés y español en paralelo

Cada frase se transcribe con dos motores a la vez: uno forzado a inglés y otro forzado a español (dos modelos Moonshine, o Whisper con el mismo codificador y dos decodificaciones). Para cada versión se calcula la log-probabilidad media de sus tokens según el propio modelo, y se conserva la más probable. Un motor obligado a transcribir un idioma que no se está hablando produce texto poco probable. Si se elige un solo idioma, las frases en el otro idioma se omiten, como en los subtítulos en directo de Windows. El texto provisional usa solo el motor del idioma ya decidido para esa frase, así que el coste doble se paga una vez por frase.

### Segmentación de frases

Detector de voz por energía con un nivel de ruido de fondo que se recalcula de forma continua. Una pausa corta solo cierra la frase cuando esta ya dura el mínimo establecido; una pausa larga la cierra siempre. Modos en Ajustes → Más opciones (sensibilidad / pausa / mínimo / pausa larga / máximo):

- Frases completas: 5 / 700 ms / 4 s / 1,4 s / 15 s
- Llamadas y ruido: 3 / 700 ms / 4 s / 1,4 s / 12 s
- Respuesta inmediata: 6 / 400 ms / 1,5 s / 0,9 s / 6 s (predeterminado)

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, Ajustes, Historial, vista a pantalla completa para móviles y plantilla de la ventana flotante |
| `js/main.js` | Ajustes, dispositivos, inicio y detención, motores y ventana flotante |
| `js/audio.js` | Captura de audio a 16 kHz, medidores por fuente y segmentación de frases |
| `js/moonshine-worker.js` | Moonshine con Transformers.js en un Web Worker |
| `js/asr-worker.js` | Whisper con Transformers.js en un Web Worker; detecta inglés o español |
| `js/captions-view.js` | Representa los subtítulos sin interrumpir la selección |
| `js/transcript.js` | Historial guardado en el navegador y exportación |
| `vendor/noise-suppressor/` | RNNoise en WebAssembly para la reducción de ruido del micrófono (licencias en su README) |
| `css/` | Estilos de la portada, los ajustes y la ventana flotante |

### Hoja de ruta

1. Traducción inglés ↔ español sin conexión (Opus-MT).
3. Aplicación instalable (PWA) sin conexión, con los modelos en caché.
4. Medición y ajuste en equipos con Windows 7, Chrome 109 y 4 GB de RAM.
5. Servidor local opcional para equipos de alto rendimiento.

</details>

<div align="center">

Hecho con ♥ para intérpretes · [Apoyar el proyecto](SUPPORT.md)

</div>
